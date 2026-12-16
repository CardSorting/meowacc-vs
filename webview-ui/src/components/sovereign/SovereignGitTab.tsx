/** [LAYER: UI] */
import { EmptyRequest, StringArrayRequest, StringRequest } from "@shared/proto/dietcode/common"
import { RawJsonRequest, RawRpcRequest } from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface ChangedFile {
	path: string
	status?: string
}

interface GitHubStatusInfo {
	ghInstalled?: boolean
	ghAuthenticated?: boolean
	ghUser?: string
	hasRemote?: boolean
	remoteName?: string
	webUrl?: string
	suggestedName?: string
}

interface CommitEntry {
	hash?: string
	shortHash?: string
	subject?: string
	author?: string
	date?: string
}

export const SovereignGitTab = () => {
	const mountedRef = useMountedRef()
	const [branch, setBranch] = useState("HEAD")
	const [branches, setBranches] = useState<string[]>([])
	const [selectedBranch, setSelectedBranch] = useState("")
	const [newBranchName, setNewBranchName] = useState("")
	const [files, setFiles] = useState<ChangedFile[]>([])
	const [commits, setCommits] = useState<CommitEntry[]>([])
	const [github, setGithub] = useState<GitHubStatusInfo>({})
	const [remoteInput, setRemoteInput] = useState("")
	const [selectedDiff, setSelectedDiff] = useState<string | null>(null)
	const [commitMsg, setCommitMsg] = useState("")
	const [statusMsg, setStatusMsg] = useState<string | null>(null)

	const load = useCallback(async () => {
		const [bRes, cRes, ghRes, logRes] = await Promise.allSettled([
			RuntimeServiceClient.getGitBranches(EmptyRequest.create({})),
			RuntimeServiceClient.invokeRawRpc(RawRpcRequest.create({ method: "changes.list", paramsJson: "{}" })),
			RuntimeServiceClient.getGitHubStatus(EmptyRequest.create({})),
			RuntimeServiceClient.runGitRemoteAction(
				RawJsonRequest.create({ paramsJson: JSON.stringify({ method: "git.log" }) }),
			),
		])
		if (!mountedRef.current) return
		if (bRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{
				current?: string
				branch?: string
				branches?: Array<string | { name?: string; current?: boolean }>
			}>(bRes.value, {})
			const names = (Array.isArray(data.branches) ? data.branches : [])
				.map((b) => (typeof b === "string" ? b : b.name ?? ""))
				.filter(Boolean)
			const current = data.current ?? data.branch ?? names[0] ?? "HEAD"
			setBranch(current)
			setBranches(names)
			setSelectedBranch(current)
		}
		if (cRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ entries?: ChangedFile[]; files?: ChangedFile[] }>(cRes.value, {})
			const items = data.entries ?? data.files ?? []
			setFiles(Array.isArray(items) ? items : [])
		}
		if (ghRes.status === "fulfilled") {
			setGithub(safeParseRuntimeJson<GitHubStatusInfo>(ghRes.value, {}))
		}
		if (logRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ commits?: CommitEntry[] }>(logRes.value, {})
			setCommits(Array.isArray(data.commits) ? data.commits.slice(0, 8) : [])
		}
	}, [mountedRef])

	useEffect(() => {
		void load()
	}, [load])

	const runGitRaw = async (method: string, params: Record<string, unknown>, label: string) => {
		const res = await RuntimeServiceClient.invokeRawRpc(
			RawRpcRequest.create({ method, paramsJson: JSON.stringify(params) }),
		)
		if (mountedRef.current) {
			setStatusMsg(res.ok ? label : res.error || `${method} failed`)
			await load()
		}
	}

	const runRemoteAction = async (method: string, params: Record<string, unknown>, fallbackLabel: string) => {
		const res = await RuntimeServiceClient.runGitRemoteAction(
			RawJsonRequest.create({ paramsJson: JSON.stringify({ method, ...params }) }),
		)
		if (!mountedRef.current) return
		const parsed = safeParseRuntimeJson<{ summary?: string; error?: string; ok?: boolean }>(res, {})
		setStatusMsg(res.ok ? (parsed.summary ?? parsed.error ?? fallbackLabel) : res.error || `${method} failed`)
		await load()
	}

	const handleStageAll = async () => {
		await RuntimeServiceClient.stageGitFiles(StringArrayRequest.create({ value: [] }))
		if (mountedRef.current) {
			setStatusMsg(`Staged ${files.length} file(s)`)
			await load()
		}
	}

	const handleGenerateMessage = async () => {
		const res = await RuntimeServiceClient.generateCommitMessage(EmptyRequest.create({}))
		const data = safeParseRuntimeJson<{ message?: string }>(res, {})
		if (mountedRef.current) {
			setCommitMsg(data.message ?? "")
			setStatusMsg(res.ok ? "Generated commit message" : res.error || "Failed to generate")
		}
	}

	const handleCommit = async () => {
		const msg = commitMsg.trim()
		if (!msg) return
		const res = await RuntimeServiceClient.commitGitChanges(StringRequest.create({ value: msg }))
		if (mountedRef.current) {
			setStatusMsg(res.ok ? "Committed changes" : res.error || "Commit failed")
			if (res.ok) setCommitMsg("")
			await load()
		}
	}

	const handleCreateBranch = async () => {
		const name = newBranchName.trim()
		if (!name) return
		await runGitRaw("git.checkout", { target: name, create: true }, `Created & switched to ${name}`)
		if (mountedRef.current) {
			setNewBranchName("")
		}
	}

	const handleInspectFile = async (filePath: string) => {
		const res = await RuntimeServiceClient.invokeRawRpc(
			RawRpcRequest.create({ method: "changes.read", paramsJson: JSON.stringify({ path: filePath }) }),
		)
		const data = safeParseRuntimeJson<{ diff?: string; content?: string }>(res, {})
		if (mountedRef.current) {
			setSelectedDiff(data.diff ?? data.content ?? "(no diff output)")
		}
	}

	const handleInspectCommit = async (hash: string) => {
		const res = await RuntimeServiceClient.runGitRemoteAction(
			RawJsonRequest.create({ paramsJson: JSON.stringify({ method: "git.show", commit: hash }) }),
		)
		const data = safeParseRuntimeJson<{ diff?: string; content?: string; output?: string }>(res, {})
		if (mountedRef.current) {
			setSelectedDiff(data.diff ?? data.content ?? data.output ?? "(no commit diff)")
		}
	}

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-git-tab">
			<div className="flex items-center justify-between gap-2">
				<span className="font-medium text-foreground truncate">Source Control ({branch})</span>
				<div className="flex flex-wrap gap-1 shrink-0">
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-fetch-btn"
						onClick={() => void runGitRaw("git.fetch", {}, "Fetched remotes")}
						type="button">
						Fetch
					</button>
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-pull-btn"
						onClick={() => void runGitRaw("git.pull", {}, "Pulled remote changes")}
						type="button">
						Pull
					</button>
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-push-btn"
						onClick={() => void runGitRaw("git.push", {}, "Pushed changes")}
						type="button">
						Push
					</button>
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-sync-btn"
						onClick={() => void runGitRaw("git.sync", {}, "Synced branch")}
						type="button">
						Sync
					</button>
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-stash-btn"
						onClick={() => void runGitRaw("git.stash", {}, "Stashed working changes")}
						type="button">
						Stash
					</button>
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						onClick={() => void runGitRaw("git.stashPop", {}, "Popped stash")}
						type="button">
						Pop
					</button>
				</div>
			</div>

			{branches.length > 0 && (
				<div className="flex flex-col gap-1.5">
					<div className="flex items-center gap-1.5">
						<select
							className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
							data-testid="git-branch-select"
							onChange={(e) => setSelectedBranch(e.target.value)}
							value={selectedBranch}>
							{branches.map((b) => (
								<option key={b} value={b}>
									{b}
								</option>
							))}
						</select>
						<button
							className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
							data-testid="git-checkout-btn"
							onClick={() => void runGitRaw("git.checkout", { target: selectedBranch }, `Checked out ${selectedBranch}`)}
							type="button">
							Checkout
						</button>
					</div>
					<div className="flex items-center gap-1.5">
						<input
							className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
							data-testid="git-new-branch-input"
							onChange={(e) => setNewBranchName(e.target.value)}
							placeholder="New branch name (e.g. feat/parity)"
							value={newBranchName}
						/>
						<button
							className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
							data-testid="git-create-branch-btn"
							onClick={() => void handleCreateBranch()}
							type="button">
							New Branch
						</button>
					</div>
				</div>
			)}

			<section className="flex flex-col gap-1.5 rounded border border-border/40 p-2" data-testid="git-github-section">
				<div className="flex items-center justify-between gap-2 text-[11px]">
					<span className="font-medium text-foreground">
						GitHub Remote {github.remoteName ? `(${github.remoteName})` : "(Not connected)"}
					</span>
					<span className="text-[10px] text-muted-foreground">
						{github.ghAuthenticated ? `@${github.ghUser ?? "signed-in"}` : "gh not signed in"}
					</span>
				</div>
				<div className="flex gap-1.5">
					<input
						className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="git-remote-input"
						onChange={(e) => setRemoteInput(e.target.value)}
						placeholder={github.suggestedName ? `owner/${github.suggestedName} or repo URL` : "owner/repo or URL"}
						value={remoteInput}
					/>
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-connect-repo-btn"
						onClick={() => {
							if (!remoteInput.trim()) return
							void runRemoteAction("git.connectRepo", { url: remoteInput.trim() }, "Connected repository")
						}}
						type="button">
						Connect
					</button>
				</div>
				<div className="flex flex-wrap gap-1">
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-github-signin-btn"
						onClick={() => void runRemoteAction("git.githubSignIn", {}, "Opened GitHub sign-in")}
						type="button">
						GitHub Sign-In
					</button>
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-publish-github-btn"
						onClick={() =>
							void runRemoteAction(
								"git.publishGitHub",
								{ name: remoteInput.trim() || github.suggestedName || "", visibility: "private" },
								"Published to GitHub",
							)
						}
						type="button">
						Publish Private
					</button>
					<button
						className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-init-btn"
						onClick={() => void runRemoteAction("git.init", {}, "Initialized Git repository")}
						type="button">
						Git Init
					</button>
				</div>
			</section>

			{statusMsg && (
				<div className="rounded bg-accent/20 px-2 py-1 text-[11px]" data-testid="git-status-msg">
					{statusMsg}
				</div>
			)}

			<div className="flex flex-col gap-1.5 rounded border border-border/40 p-2">
				<textarea
					className="min-h-16 rounded border border-border/50 bg-background px-2 py-1 text-xs"
					data-testid="git-commit-input"
					onChange={(e) => setCommitMsg(e.target.value)}
					placeholder="Commit message..."
					value={commitMsg}
				/>
				<div className="flex flex-wrap gap-1.5">
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-stage-all-btn"
						onClick={() => void handleStageAll()}
						type="button">
						Stage All ({files.length})
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-unstage-all-btn"
						onClick={() => void runGitRaw("git.unstage", { all: true }, "Unstaged all files")}
						type="button">
						Unstage All
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-generate-msg-btn"
						onClick={() => void handleGenerateMessage()}
						type="button">
						Generate AI Message
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="git-commit-btn"
						onClick={() => void handleCommit()}
						type="button">
						Commit
					</button>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				{files.length === 0 ? (
					<div className="text-[11px] text-muted-foreground">Working tree clean.</div>
				) : (
					files.map((f) => (
						<div className="flex items-center gap-1" key={f.path}>
							<button
								className="flex-1 flex items-center justify-between rounded border border-border/40 bg-transparent px-2 py-1 text-left text-[11px] hover:bg-accent/20 cursor-pointer min-w-0"
								data-testid={`git-file-${f.path}`}
								onClick={() => void handleInspectFile(f.path)}
								type="button">
								<span className="truncate">{f.path}</span>
								<span className="text-muted-foreground shrink-0 ml-1">{f.status ?? "M"}</span>
							</button>
							<button
								className="rounded border border-border/50 px-1.5 py-1 text-[10px] hover:bg-accent/20 cursor-pointer shrink-0"
								data-testid={`git-discard-${f.path}`}
								onClick={() => void runRemoteAction("git.discard", { path: f.path }, `Discarded ${f.path}`)}
								type="button">
								Discard
							</button>
						</div>
					))
				)}
			</div>

			{commits.length > 0 && (
				<section className="flex flex-col gap-1" data-testid="git-commit-log">
					<div className="font-medium text-foreground text-[11px]">Recent Commits</div>
					{commits.map((c, idx) => {
						const hash = c.hash ?? c.shortHash ?? `c-${idx}`
						return (
							<button
								className="flex items-center justify-between gap-2 rounded border border-border/40 bg-transparent px-2 py-1 text-left text-[10px] hover:bg-accent/20 cursor-pointer"
								data-testid={`git-commit-${c.shortHash ?? hash.slice(0, 7)}`}
								key={hash}
								onClick={() => void handleInspectCommit(hash)}
								type="button">
								<span className="truncate">{c.subject ?? hash}</span>
								<span className="font-mono text-muted-foreground shrink-0">{c.shortHash ?? hash.slice(0, 7)}</span>
							</button>
						)
					})}
				</section>
			)}

			{selectedDiff !== null && (
				<pre
					className="max-h-40 overflow-auto rounded border border-border/40 bg-background/60 p-2 text-[10px] font-mono whitespace-pre-wrap"
					data-testid="git-file-diff">
					{selectedDiff}
				</pre>
			)}
		</div>
	)
}
