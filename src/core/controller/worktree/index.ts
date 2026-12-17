/** [LAYER: CORE] */
import { getHostProvider, getSecurityGuard } from "@domain/interfaces/index"
import { execFile } from "node:child_process"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { promisify } from "node:util"
import type { IController } from "@core/controller/types"
import { arePathsEqualCrossPlatform, buildGitExecOptions } from "@plumbing/shell"
import type { EmptyRequest } from "@shared/proto/dietcode/common"
import {
	type CreateWorktreeIncludeRequest,
	type CreateWorktreeRequest,
	type DeleteWorktreeRequest,
	type MergeWorktreeRequest,
	MergeWorktreeResult,
	type SwitchWorktreeRequest,
	Worktree,
	WorktreeDefaults,
	WorktreeIncludeStatus,
	WorktreeList,
	WorktreeResult,
} from "@shared/proto/dietcode/worktree"

const execFileAsync = promisify(execFile)

async function getWorkspacePaths(): Promise<string[]> {
	try {
		const ws = await getHostProvider().hostBridge.workspaceClient.getWorkspacePaths({})
		return ws.paths ?? []
	} catch {
		return []
	}
}

function parsePorcelainWorktrees(stdout: string, currentRoot: string): Worktree[] {
	const blocks = stdout.trim().split(/\r?\n\r?\n/).filter(Boolean)
	return blocks.map((block) => {
		let wtPath = ""
		let commitHash = ""
		let branch = ""
		let isBare = false
		let isDetached = false
		let isLocked = false
		let lockReason: string | undefined

		for (const line of block.split(/\r?\n/)) {
			if (line.startsWith("worktree ")) wtPath = line.slice("worktree ".length).trim()
			else if (line.startsWith("HEAD ")) commitHash = line.slice("HEAD ".length).trim()
			else if (line.startsWith("branch ")) branch = line.slice("branch ".length).replace("refs/heads/", "").trim()
			else if (line === "bare") isBare = true
			else if (line === "detached") isDetached = true
			else if (line.startsWith("locked")) {
				isLocked = true
				const reason = line.slice("locked".length).trim()
				if (reason) lockReason = reason
			}
		}

		return Worktree.create({
			path: wtPath,
			branch,
			commitHash,
			isCurrent: arePathsEqualCrossPlatform(path.resolve(wtPath), path.resolve(currentRoot)),
			isBare,
			isDetached,
			isLocked,
			lockReason,
		})
	})
}

export async function listWorktrees(_controller: IController, _request: EmptyRequest): Promise<WorktreeList> {
	const paths = await getWorkspacePaths()
	if (paths.length === 0) {
		return WorktreeList.create({
			worktrees: [],
			isGitRepo: false,
			error: "No workspace folder open.",
			isMultiRoot: false,
			isSubfolder: false,
			gitRootPath: "",
		})
	}
	if (paths.length > 1) {
		return WorktreeList.create({
			worktrees: [],
			isGitRepo: true,
			error: "Worktrees are not supported in multi-root workspaces.",
			isMultiRoot: true,
			isSubfolder: false,
			gitRootPath: paths[0] ?? "",
		})
	}

	const root = paths[0]!
	try {
		const { stdout: topLevelOut } = await execFileAsync("git", ["rev-parse", "--show-toplevel"], buildGitExecOptions(root))
		const gitRoot = topLevelOut.trim()
		const { stdout: wtOut } = await execFileAsync("git", ["worktree", "list", "--porcelain"], buildGitExecOptions(gitRoot))
		const worktrees = parsePorcelainWorktrees(wtOut, gitRoot)
		return WorktreeList.create({
			worktrees,
			isGitRepo: true,
			error: "",
			isMultiRoot: false,
			isSubfolder: !arePathsEqualCrossPlatform(path.resolve(gitRoot), path.resolve(root)),
			gitRootPath: gitRoot,
		})
	} catch (error) {
		return WorktreeList.create({
			worktrees: [],
			isGitRepo: false,
			error: error instanceof Error ? error.message : String(error),
			isMultiRoot: false,
			isSubfolder: false,
			gitRootPath: "",
		})
	}
}

export async function createWorktree(_controller: IController, request: CreateWorktreeRequest): Promise<WorktreeResult> {
	const paths = await getWorkspacePaths()
	const root = paths[0] ?? process.cwd()
	let safePath: string
	let safeBranch: string | undefined
	let safeBaseBranch: string | undefined
	try {
		safePath = getSecurityGuard().assertSafeGitPath(request.path, "worktree path")
		safeBranch = request.branch ? getSecurityGuard().assertSafeGitRef(request.branch, "branch") : undefined
		safeBaseBranch = request.baseBranch ? getSecurityGuard().assertSafeGitRef(request.baseBranch, "baseBranch") : undefined
	} catch (error) {
		return WorktreeResult.create({
			success: false,
			message: error instanceof Error ? error.message : String(error),
		})
	}

	const args = ["worktree", "add"]
	if (request.createNewBranch && safeBranch) {
		args.push("-b", safeBranch)
	}
	args.push(safePath)
	if (!request.createNewBranch && safeBranch) {
		args.push(safeBranch)
	} else if (request.createNewBranch && safeBaseBranch) {
		args.push(safeBaseBranch)
	}

	try {
		await execFileAsync("git", args, buildGitExecOptions(root))
		return WorktreeResult.create({
			success: true,
			message: `Created worktree at ${safePath}`,
		})
	} catch (error) {
		return WorktreeResult.create({
			success: false,
			message: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function deleteWorktree(_controller: IController, request: DeleteWorktreeRequest): Promise<WorktreeResult> {
	const paths = await getWorkspacePaths()
	const root = paths[0] ?? process.cwd()
	let safePath: string
	let safeBranchName: string | undefined
	try {
		safePath = getSecurityGuard().assertSafeGitPath(request.path, "worktree path")
		safeBranchName = request.branchName ? getSecurityGuard().assertSafeGitRef(request.branchName, "branchName") : undefined
	} catch (error) {
		return WorktreeResult.create({
			success: false,
			message: error instanceof Error ? error.message : String(error),
		})
	}

	const args = ["worktree", "remove"]
	if (request.force) {
		args.push("--force")
	}
	args.push(safePath)

	try {
		await execFileAsync("git", args, buildGitExecOptions(root))
		if (request.deleteBranch && safeBranchName) {
			await execFileAsync(
				"git",
				["branch", request.force ? "-D" : "-d", safeBranchName],
				buildGitExecOptions(root),
			).catch(() => undefined)
		}
		return WorktreeResult.create({
			success: true,
			message: `Deleted worktree ${safePath}`,
		})
	} catch (error) {
		return WorktreeResult.create({
			success: false,
			message: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function switchWorktree(_controller: IController, request: SwitchWorktreeRequest): Promise<WorktreeResult> {
	const res = await getHostProvider().hostBridge.workspaceClient.openFolder({
		path: request.path,
		newWindow: request.newWindow,
	})
	return WorktreeResult.create({
		success: res.success,
		message: res.success ? `Switched to ${request.path}` : `Failed to open ${request.path}`,
	})
}

export async function getWorktreeDefaults(_controller: IController, _request: EmptyRequest): Promise<WorktreeDefaults> {
	const paths = await getWorkspacePaths()
	const root = paths[0] ?? process.cwd()
	const projectName = path.basename(root) || "workspace"
	const suffix = Math.random().toString(36).slice(2, 7)
	return WorktreeDefaults.create({
		suggestedBranch: `worktree/meowacc-${suffix}`,
		suggestedPath: path.join(os.homedir(), "Documents", "MEOWACC", "Worktrees", `${projectName}-${suffix}`),
	})
}

export async function getWorktreeIncludeStatus(
	_controller: IController,
	_request: EmptyRequest,
): Promise<WorktreeIncludeStatus> {
	const paths = await getWorkspacePaths()
	const root = paths[0] ?? process.cwd()
	let exists = false
	let hasGitignore = false
	let gitignoreContent = ""

	try {
		await fs.access(path.join(root, ".worktreeinclude"))
		exists = true
	} catch {
		exists = false
	}

	try {
		gitignoreContent = await fs.readFile(path.join(root, ".gitignore"), "utf8")
		hasGitignore = true
	} catch {
		hasGitignore = false
	}

	return WorktreeIncludeStatus.create({
		exists,
		hasGitignore,
		gitignoreContent,
	})
}

export async function createWorktreeInclude(
	_controller: IController,
	request: CreateWorktreeIncludeRequest,
): Promise<WorktreeResult> {
	const paths = await getWorkspacePaths()
	const root = paths[0] ?? process.cwd()
	try {
		await fs.writeFile(path.join(root, ".worktreeinclude"), request.content, "utf8")
		return WorktreeResult.create({ success: true, message: "Created .worktreeinclude" })
	} catch (error) {
		return WorktreeResult.create({
			success: false,
			message: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function mergeWorktree(_controller: IController, request: MergeWorktreeRequest): Promise<MergeWorktreeResult> {
	try {
		const safeWorktreePath = getSecurityGuard().assertSafeGitPath(request.worktreePath, "worktreePath")
		const safeTargetBranch = getSecurityGuard().assertSafeGitRef(request.targetBranch, "targetBranch")
		const { stdout: branchOut } = await execFileAsync(
			"git",
			["rev-parse", "--abbrev-ref", "HEAD"],
			buildGitExecOptions(safeWorktreePath),
		)
		const sourceBranch = getSecurityGuard().assertSafeGitRef(branchOut, "sourceBranch")
		const paths = await getWorkspacePaths()
		const root = paths[0] ?? process.cwd()
		await execFileAsync("git", ["checkout", safeTargetBranch], buildGitExecOptions(root))
		await execFileAsync("git", ["merge", sourceBranch], buildGitExecOptions(root))
		if (request.deleteAfterMerge) {
			await execFileAsync("git", ["worktree", "remove", safeWorktreePath], buildGitExecOptions(root)).catch(() => undefined)
		}
		return MergeWorktreeResult.create({
			success: true,
			message: `Merged ${sourceBranch} into ${safeTargetBranch}`,
			hasConflicts: false,
			conflictingFiles: [],
			sourceBranch,
			targetBranch: safeTargetBranch,
		})
	} catch (error) {
		return MergeWorktreeResult.create({
			success: false,
			message: error instanceof Error ? error.message : String(error),
			hasConflicts: false,
			conflictingFiles: [],
			sourceBranch: "",
			targetBranch: request.targetBranch,
		})
	}
}
