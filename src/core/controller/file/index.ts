/** [LAYER: CORE] */
import { getHostProvider, getSecurityGuard } from "@domain/interfaces/index"
import { execFile } from "node:child_process"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import { promisify } from "node:util"
import { runEnvStringAction } from "@core/controller/rpcHelpers"
import type { IController } from "@core/controller/types"
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import { parseFilePathWithLine } from "@plumbing/pathLine"
import { buildGitExecOptions } from "@plumbing/shell"
import { BooleanResponse, Empty, type BooleanRequest, type StringRequest, StringArrays } from "@shared/proto/dietcode/common"
import {
	type FileSearchRequest,
	FileSearchResults,
	FileInfo,
	GitCommit,
	GitCommits,
	RelativePaths,
	type RelativePathsRequest,
} from "@shared/proto/dietcode/file"

const execFileAsync = promisify(execFile)

async function getPrimaryWorkspaceRoot(): Promise<string> {
	try {
		const ws = await getHostProvider().hostBridge.workspaceClient.getWorkspacePaths({})
		return ws.paths?.[0] || process.cwd()
	} catch {
		return process.cwd()
	}
}

export async function copyToClipboard(_controller: IController, request: StringRequest): Promise<Empty> {
	return runEnvStringAction("clipboardWriteText", request)
}

export async function openFile(_controller: IController, request: StringRequest): Promise<Empty> {
	await getHostProvider().hostBridge.windowClient.openFile({ filePath: request.value })
	return Empty.create({})
}

export async function openImage(_controller: IController, request: StringRequest): Promise<Empty> {
	if (/^https?:/i.test(request.value)) {
		await getHostProvider().hostBridge.envClient.openExternal(request)
	} else {
		await getHostProvider().hostBridge.windowClient.openFile({ filePath: request.value })
	}
	return Empty.create({})
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".svg": "image/svg+xml",
}
const MAX_IMAGE_DATA_URL_BYTES = 10 * 1024 * 1024

export async function openMention(controller: IController, request: StringRequest): Promise<Empty> {
	const value = request.value.trim()
	if (!value) {
		return Empty.create({})
	}
	if (/^https?:/i.test(value)) {
		await getHostProvider().hostBridge.envClient.openExternal({ value })
		return Empty.create({})
	}
	if (value === "git-changes") {
		const rt = await controller.ensureRuntime()
		if (rt) {
			const changes = await rt
				.request<{ entries?: Array<{ path: string; status?: string }>; files?: Array<{ path: string; status?: string }> }>(
					"changes.list",
					{},
				)
				.catch(() => undefined)
			const files = changes?.entries ?? changes?.files ?? []
			const diffs: string[] = []
			for (const f of files.slice(0, 12)) {
				const d = await rt.request<{ diff?: string; content?: string }>("changes.read", { path: f.path }).catch(() => undefined)
				diffs.push(`=== ${f.path} (${f.status ?? "modified"}) ===\n${d?.diff ?? d?.content ?? ""}`)
			}
			await getHostProvider().hostBridge.windowClient.openDiff({
				title: "Git Working Changes",
				content: diffs.length > 0 ? diffs.join("\n\n") : "No uncommitted changes.",
				language: "diff",
			})
		}
		return Empty.create({})
	}
	if (/^[0-9a-f]{7,40}$/i.test(value)) {
		const rt = await controller.ensureRuntime()
		if (rt) {
			const res = await rt.request<{ diff?: string; content?: string }>("git.show", { commit: value }).catch(() => undefined)
			await getHostProvider().hostBridge.windowClient.openDiff({
				title: `Commit ${value.slice(0, 8)}`,
				content: res?.diff ?? res?.content ?? `Commit ${value}`,
				language: "diff",
			})
			return Empty.create({})
		}
	}
	return openFileRelativePath(controller, request)
}

export async function searchCommits(controller: IController, request: StringRequest): Promise<GitCommits> {
	const root = await getPrimaryWorkspaceRoot()
	const query = request.value.trim().toLowerCase()

	if (controller.runtime?.isRunning()) {
		try {
			const res = await controller.runtime.request<{
				commits?: Array<{ hash?: string; shortHash?: string; subject?: string; author?: string; date?: string }>
			}>("git.log", {})
			const commits = (res?.commits ?? [])
				.filter((c) => !query || (c.subject ?? "").toLowerCase().includes(query) || (c.hash ?? "").includes(query))
				.slice(0, 30)
				.map((c) =>
					GitCommit.create({
						hash: c.hash ?? "",
						shortHash: c.shortHash ?? (c.hash ?? "").slice(0, 7),
						subject: c.subject ?? "",
						author: c.author ?? "",
						date: c.date ?? "",
					}),
				)
			return GitCommits.create({ commits })
		} catch {
			// fall through to git CLI
		}
	}

	try {
		const { stdout } = await execFileAsync(
			"git",
			["log", "-n", "30", "--format=%H%x09%h%x09%s%x09%an%x09%ad", "--date=short"],
			buildGitExecOptions(root, process.env, { timeoutMs: 5000 }),
		)
		const commits = stdout
			.split(/\r?\n/)
			.filter(Boolean)
			.map((line) => {
				const [hash = "", shortHash = "", subject = "", author = "", date = ""] = line.split("\t")
				return GitCommit.create({ hash, shortHash, subject, author, date })
			})
			.filter((c) => !query || c.subject.toLowerCase().includes(query) || c.hash.toLowerCase().includes(query))
		return GitCommits.create({ commits })
	} catch {
		return GitCommits.create({ commits: [] })
	}
}

export async function selectFiles(_controller: IController, request: BooleanRequest): Promise<StringArrays> {
	const res = await getHostProvider().hostBridge.windowClient.showOpenDialog({
		canSelectMany: true,
		fileExtensions: request.value ? ["png", "jpg", "jpeg", "webp", "gif", "svg"] : [],
	})
	const images: string[] = []
	const files: string[] = []

	for (const filePath of res.paths ?? []) {
		const ext = path.extname(filePath).toLowerCase()
		const mime = IMAGE_MIME_BY_EXT[ext]
		if (mime) {
			try {
				const stat = await fs.stat(filePath)
				if (stat.size <= MAX_IMAGE_DATA_URL_BYTES) {
					const buf = await fs.readFile(filePath)
					images.push(`data:${mime};base64,${buf.toString("base64")}`)
					continue
				}
			} catch {
				// Fall through to file path if unreadable
			}
		}
		files.push(filePath)
	}

	return StringArrays.create({
		values1: images,
		values2: files,
	})
}

export async function getRelativePaths(_controller: IController, request: RelativePathsRequest): Promise<RelativePaths> {
	const root = await getPrimaryWorkspaceRoot()
	const paths = (request.uris ?? []).map((uri) => {
		const clean = uri.startsWith("file://") ? decodeURIComponent(uri.replace(/^file:\/\//, "")) : uri
		const rel = path.relative(root, clean)
		return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? rel : clean
	})
	return RelativePaths.create({ paths })
}

async function walkWorkspaceFiles(root: string, query: string, limit: number): Promise<FileInfo[]> {
	const results: FileInfo[] = []
	const lowerQ = query.toLowerCase()
	const queue: string[] = [root]

	while (queue.length > 0 && results.length < limit) {
		const dir = queue.shift()!
		let entries
		try {
			entries = await fs.readdir(dir, { withFileTypes: true })
		} catch {
			continue
		}
		for (const entry of entries) {
			if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "target" || entry.name === "dist") {
				continue
			}
			const full = path.join(dir, entry.name)
			const rel = path.relative(root, full)
			if (!lowerQ || rel.toLowerCase().includes(lowerQ)) {
				results.push(
					FileInfo.create({
						path: rel,
						type: entry.isDirectory() ? "folder" : "file",
						label: entry.name,
					}),
				)
				if (results.length >= limit) break
			}
			if (entry.isDirectory() && queue.length < 200) {
				queue.push(full)
			}
		}
	}
	return results
}

export async function searchFiles(controller: IController, request: FileSearchRequest): Promise<FileSearchResults> {
	const limit = request.limit ?? 20
	if (controller.runtime?.isRunning()) {
		try {
			const res = await controller.runtime.request<{ results?: Array<{ path: string; type?: string; label?: string }> }>(
				"files.search",
				{ query: request.query, limit },
			)
			if (Array.isArray(res?.results)) {
				return FileSearchResults.create({
					mentionsRequestId: request.mentionsRequestId,
					results: res.results.slice(0, limit).map((r) =>
						FileInfo.create({
							path: r.path,
							type: r.type ?? "file",
							label: r.label ?? path.basename(r.path),
						}),
					),
				})
			}
		} catch {
			// fall through to fs walk
		}
	}

	const root = await getPrimaryWorkspaceRoot()
	const results = await walkWorkspaceFiles(root, request.query, limit)
	return FileSearchResults.create({
		mentionsRequestId: request.mentionsRequestId,
		results,
	})
}

export async function openDiskConversationHistory(controller: IController, request: StringRequest): Promise<Empty> {
	await controller.selectTask(request.value)
	return Empty.create({})
}

export async function ifFileExistsRelativePath(_controller: IController, request: StringRequest): Promise<BooleanResponse> {
	const root = await getPrimaryWorkspaceRoot()
	const safeTarget = await getSecurityGuard().resolveSafeWorkspacePath(root, request.value)
	if (!safeTarget) {
		return BooleanResponse.create({ value: false })
	}
	try {
		await fs.access(safeTarget)
		return BooleanResponse.create({ value: true })
	} catch {
		return BooleanResponse.create({ value: false })
	}
}

export async function openFileRelativePath(_controller: IController, request: StringRequest): Promise<Empty> {
	const root = await getPrimaryWorkspaceRoot()
	const { filePath: basePath, line } = parseFilePathWithLine(request.value)
	let target = basePath
	if (!path.isAbsolute(basePath)) {
		const safeTarget = await getSecurityGuard().resolveSafeWorkspacePath(root, basePath)
		if (!safeTarget) {
			throw new RpcError(RpcErrorCode.PERMISSION_DENIED, "Path escapes workspace boundary")
		}
		target = safeTarget
	}
	const targetWithLine = line !== undefined ? `${target}:${line}` : target
	await getHostProvider().hostBridge.windowClient.openFile({ filePath: targetWithLine })
	return Empty.create({})
}

export async function openFocusChainFile(_controller: IController, request: StringRequest): Promise<Empty> {
	return openFileRelativePath(_controller, request)
}
