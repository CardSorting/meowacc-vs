/** [LAYER: UI] */
import { canSendSteeringMessage } from "@shared/agentActivity"
import type { DietCodeAsk, DietCodeMessage, DietCodeSayTool } from "@shared/ExtensionMessage"
import { StringRequest } from "@shared/proto/dietcode/common"
import {
	Brain,
	Check,
	CornerDownLeft,
	FastForward,
	FileDiff,
	MessageSquare,
	OctagonX,
	Pencil,
	PenLine,
	Search,
	Terminal,
} from "lucide-react"
import { memo, useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { cleanPathPrefix } from "@/components/common/CodeAccordian"
import { cn } from "@/lib/utils"
import { FileServiceClient } from "@/services/grpc-client"
import { diffPlaybackQueue } from "@/utils/diffPlaybackQueue"
import { safeJsonParse } from "@/utils/safeJson"
import { parseDiffSummary } from "@/utils/streamingDiff"

type LiveLoopPhase = "idle" | "thinking" | "reading" | "editing" | "running" | "responding" | "awaiting_user"

interface ChangedFileEntry {
	path: string
	added: number
	removed: number
}

interface TurnMomentumTrail {
	filesRead: number
	filesEdited: number
	commandsRun: number
	totalAdded: number
	totalRemoved: number
	changedFiles: ChangedFileEntry[]
}

interface LiveLoopState {
	phase: LiveLoopPhase
	isActive: boolean
	canSteer: boolean
	label: string
	detail?: string
	linesAdded?: number
	linesRemoved?: number
	startedAt?: number
	trail?: TurnMomentumTrail
}

const IDLE_STATE: LiveLoopState = {
	phase: "idle",
	isActive: false,
	canSteer: false,
	label: "",
}

const TERMINAL_ASKS = new Set<DietCodeAsk>(["completion_result", "resume_task", "resume_completed_task"])

function extractLastLineSnippet(text: string | undefined, maxLen = 56): string | undefined {
	if (!text) return undefined
	const lines = text
		.split("\n")
		.map((l) => l.replace(/^[#>*\-\s]+/, "").trim())
		.filter(Boolean)
	if (lines.length === 0) return undefined
	const last = lines[lines.length - 1]!
	return last.length > maxLen ? `${last.slice(0, maxLen)}…` : last
}

function findLatestTurnStartTs(messages: DietCodeMessage[]): number | undefined {
	for (let i = messages.length - 1; i >= 0; i--) {
		const msg = messages[i]!
		if (msg.say === "api_req_started" || msg.say === "user_feedback" || msg.say === "task") {
			return msg.ts
		}
	}
	return messages.at(-1)?.ts
}

function computeTurnMomentumTrail(messages: DietCodeMessage[]): TurnMomentumTrail | undefined {
	let startIdx = 0
	for (let i = messages.length - 1; i >= 0; i--) {
		const msg = messages[i]!
		if (msg.say === "user_feedback" || msg.say === "task") {
			startIdx = i + 1
			break
		}
	}

	const readPaths = new Set<string>()
	const editMap = new Map<string, ChangedFileEntry>()
	let commandsRun = 0
	let totalAdded = 0
	let totalRemoved = 0

	for (let i = startIdx; i < messages.length; i++) {
		const msg = messages[i]!
		if (msg.say === "command") {
			commandsRun += 1
			continue
		}
		if (msg.say !== "tool" && msg.ask !== "tool") continue
		const tool = safeJsonParse<
			Partial<DietCodeSayTool> & {
				diff?: string
				linesAdded?: number
				linesRemoved?: number
			}
		>(msg.text, {})
		const pathKey = tool.path ? cleanPathPrefix(tool.path) : `tool-${i}`
		if (tool.tool === "editedExistingFile" || tool.tool === "newFileCreated" || tool.tool === "fileDeleted") {
			const summary = tool.diff ? parseDiffSummary(tool.diff) : undefined
			const added = tool.linesAdded ?? summary?.added ?? 0
			const removed = tool.linesRemoved ?? summary?.removed ?? 0
			totalAdded += added
			totalRemoved += removed
			const resolvedPath = tool.path ? cleanPathPrefix(tool.path) : summary?.files[0]
			if (resolvedPath) {
				const existing = editMap.get(resolvedPath)
				if (existing) {
					existing.added += added
					existing.removed += removed
				} else {
					editMap.set(resolvedPath, { path: resolvedPath, added, removed })
				}
			} else {
				editMap.set(pathKey, { path: pathKey, added, removed })
			}
		} else if (
			tool.tool === "readFile" ||
			tool.tool === "searchFiles" ||
			tool.tool === "listFilesTopLevel" ||
			tool.tool === "listFilesRecursive" ||
			tool.tool === "listCodeDefinitionNames"
		) {
			readPaths.add(pathKey)
		}
	}

	const filesRead = readPaths.size
	const filesEdited = editMap.size
	if (filesRead === 0 && filesEdited === 0 && commandsRun === 0) {
		return undefined
	}
	const changedFiles = Array.from(editMap.values()).filter((entry) => !entry.path.startsWith("tool-"))
	return { filesRead, filesEdited, commandsRun, totalAdded, totalRemoved, changedFiles }
}

/**
 * Deterministically derives the current human-in-the-loop stream state from chat messages.
 */
export function deriveLiveLoopState(messages: DietCodeMessage[], dietcodeAsk?: DietCodeAsk | null): LiveLoopState {
	if (messages.length === 0) {
		return IDLE_STATE
	}

	const lastMsg = messages[messages.length - 1]!
	const canSteer = canSendSteeringMessage(messages, dietcodeAsk)
	const startedAt = findLatestTurnStartTs(messages)
	const trail = computeTurnMomentumTrail(messages)

	if (dietcodeAsk) {
		if (TERMINAL_ASKS.has(dietcodeAsk)) {
			return IDLE_STATE
		}
		return {
			phase: "awaiting_user",
			isActive: true,
			canSteer: false,
			label: "Your turn",
			detail: dietcodeAsk === "followup" ? "Reply or pick an option below" : "Review and approve or steer below",
			startedAt,
			trail,
		}
	}

	if (lastMsg.say === "completion_result" || lastMsg.say === "error") {
		return IDLE_STATE
	}

	if (lastMsg.type === "say" && lastMsg.say === "api_req_started") {
		const info = safeJsonParse<{ cost?: number; cancelReason?: string }>(lastMsg.text, {})
		if (info.cancelReason === "user_cancelled" || info.cost != null) {
			return IDLE_STATE
		}
		return {
			phase: "thinking",
			isActive: true,
			canSteer,
			label: "Thinking",
			detail: "Planning next step",
			startedAt,
			trail,
		}
	}

	if (lastMsg.partial === true) {
		if (lastMsg.say === "reasoning") {
			return {
				phase: "thinking",
				isActive: true,
				canSteer,
				label: "Thinking",
				detail: extractLastLineSnippet(lastMsg.text),
				startedAt,
				trail,
			}
		}

		if (lastMsg.say === "text") {
			return {
				phase: "responding",
				isActive: true,
				canSteer,
				label: "Writing response",
				detail: extractLastLineSnippet(lastMsg.text),
				startedAt,
				trail,
			}
		}

		if (lastMsg.say === "command") {
			const cmdSnippet = extractLastLineSnippet(lastMsg.text, 44)
			return {
				phase: "running",
				isActive: true,
				canSteer,
				label: "Running command",
				detail: cmdSnippet,
				startedAt,
				trail,
			}
		}

		if (lastMsg.say === "tool") {
			const tool = safeJsonParse<
				Partial<DietCodeSayTool> & {
					diff?: string
					linesAdded?: number
					linesRemoved?: number
				}
			>(lastMsg.text, {})
			const cleanPath = tool.path ? cleanPathPrefix(tool.path) : undefined
			if (tool.tool === "editedExistingFile" || tool.tool === "newFileCreated") {
				const summary = tool.diff ? parseDiffSummary(tool.diff) : undefined
				const linesAdded = tool.linesAdded ?? summary?.added
				const linesRemoved = tool.linesRemoved ?? summary?.removed
				return {
					phase: "editing",
					isActive: true,
					canSteer,
					label: tool.tool === "newFileCreated" ? "Creating" : "Editing",
					detail: cleanPath || summary?.files[0] || "workspace file",
					...(linesAdded ? { linesAdded } : {}),
					...(linesRemoved ? { linesRemoved } : {}),
					startedAt,
					trail,
				}
			}
			if (
				tool.tool === "readFile" ||
				tool.tool === "searchFiles" ||
				tool.tool === "listFilesTopLevel" ||
				tool.tool === "listFilesRecursive" ||
				tool.tool === "listCodeDefinitionNames"
			) {
				return {
					phase: "reading",
					isActive: true,
					canSteer,
					label: tool.tool === "searchFiles" ? "Searching" : "Reading",
					detail: tool.tool === "searchFiles" && tool.regex ? `"${tool.regex}"` : cleanPath,
					startedAt,
					trail,
				}
			}
			return {
				phase: "thinking",
				isActive: true,
				canSteer,
				label: "Working",
				detail: cleanPath,
				startedAt,
				trail,
			}
		}
	}

	return IDLE_STATE
}

function formatTurnTrail(trail?: TurnMomentumTrail): string | null {
	if (!trail) return null
	const parts: string[] = []
	if (trail.filesRead > 0) parts.push(`${trail.filesRead} read`)
	if (trail.filesEdited > 0) parts.push(`${trail.filesEdited} edited`)
	if (trail.commandsRun > 0) parts.push(`${trail.commandsRun} cmd`)
	return parts.length > 0 ? parts.join(" · ") : null
}

function formatDuration(ms: number): string {
	const sec = Math.max(0, Math.floor(ms / 1000))
	if (sec < 60) return `${sec}s`
	const mins = Math.floor(sec / 60)
	return `${mins}m ${sec % 60}s`
}

interface LiveLoopBannerProps {
	state: LiveLoopState
	onFocusSteer: () => void
	onStop: () => void
	recentSteerNote?: string | null
}

const PHASE_ICONS = {
	idle: Brain,
	thinking: Brain,
	reading: Search,
	editing: Pencil,
	running: Terminal,
	responding: PenLine,
	awaiting_user: MessageSquare,
} as const

/**
 * Compact, human-in-the-loop live status bar anchored right above the composer.
 * Keeps the user informed of what LUMI is doing and signals instant steering / stop control.
 */
export const LiveLoopBanner = memo(({ state, onFocusSteer, onStop, recentSteerNote }: LiveLoopBannerProps) => {
	const [elapsedMs, setElapsedMs] = useState(0)

	const handleOpenChangedFile = useCallback((filePath: string) => {
		FileServiceClient.openFileRelativePath(StringRequest.create({ value: filePath })).catch(() => undefined)
	}, [])

	useEffect(() => {
		if (!state.isActive || state.phase === "awaiting_user" || !state.startedAt) {
			setElapsedMs(0)
			return
		}
		const base = state.startedAt
		const update = () => setElapsedMs(Math.max(0, Date.now() - base))
		update()
		const timer = setInterval(update, 500)
		return () => clearInterval(timer)
	}, [state.isActive, state.phase, state.startedAt])

	const queueSnap = useSyncExternalStore(
		diffPlaybackQueue.subscribe,
		diffPlaybackQueue.getSnapshot,
		diffPlaybackQueue.getSnapshot,
	)
	const hasBufferedQueue = queueSnap.totalCount > 0 && queueSnap.activeItem !== null

	if (!state.isActive) {
		if (!hasBufferedQueue || !queueSnap.activeItem) {
			return null
		}
		const activeItem = queueSnap.activeItem
		const currentNum = queueSnap.completedInBatch + 1
		const totalNum = Math.max(currentNum, queueSnap.batchTotal)
		const shortActiveFile = activeItem.label.split("/").pop() || activeItem.label
		return (
			<div
				aria-live="polite"
				className="flex flex-col border-b border-border/20 bg-lumi/[0.05] text-[11px] select-none transition-colors duration-200 overflow-hidden"
				data-testid="live-loop-playback-director"
				role="status">
				<div aria-hidden className="lumi-stream-bar" />
				<div className="flex items-center justify-between gap-2 px-3 py-1.5 min-w-0">
					<div className="flex items-center gap-1.5 min-w-0 flex-1">
						<span aria-hidden className="lumi-cadence-bars shrink-0">
							<span className="lumi-cadence-bar bg-emerald-500 dark:bg-emerald-400" />
							<span className="lumi-cadence-bar bg-emerald-500 dark:bg-emerald-400" />
							<span className="lumi-cadence-bar bg-emerald-500 dark:bg-emerald-400" />
						</span>
						<FileDiff aria-hidden className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
						<span className="font-medium text-foreground/90 shrink-0" data-testid="live-loop-playback-label">
							{totalNum > 1 ? `Streaming change ${currentNum} of ${totalNum}` : "Streaming change"}
						</span>
						<span className="truncate font-mono text-[10px] text-muted-foreground min-w-0" title={activeItem.label}>
							{shortActiveFile}
						</span>
						{(activeItem.added > 0 || activeItem.removed > 0) && (
							<span className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums shrink-0">
								{activeItem.added > 0 && (
									<span className="text-emerald-700 dark:text-emerald-400">+{activeItem.added}</span>
								)}
								{activeItem.removed > 0 && (
									<span className="text-red-700 dark:text-red-400">-{activeItem.removed}</span>
								)}
							</span>
						)}
						{queueSnap.queuedCount > 0 && (
							<span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">
								· {queueSnap.queuedCount} queued
							</span>
						)}
					</div>
					<div className="flex items-center gap-1 shrink-0">
						<button
							className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-lumi/12 dark:bg-lumi-cyan/12 border border-lumi/35 dark:border-lumi-cyan/35 text-[10px] text-lumi dark:text-lumi-cyan hover:bg-lumi/20 dark:hover:bg-lumi-cyan/22 cursor-pointer transition-colors"
							data-testid="live-loop-skip-btn"
							onClick={() => diffPlaybackQueue.skipActive()}
							title="Skip current diff animation"
							type="button">
							<FastForward aria-hidden className="size-2.5" />
							<span>{queueSnap.queuedCount > 0 ? "Next" : "Skip"}</span>
						</button>
						{queueSnap.totalCount > 1 && (
							<button
								className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-transparent border border-border/35 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
								data-testid="live-loop-skip-all-btn"
								onClick={() => diffPlaybackQueue.skipAll()}
								title="Reveal all buffered diffs immediately"
								type="button">
								<span>Skip all</span>
							</button>
						)}
					</div>
				</div>
			</div>
		)
	}

	const isAwaiting = state.phase === "awaiting_user"
	const trailSummary = formatTurnTrail(state.trail)
	const PhaseIcon = PHASE_ICONS[state.phase]
	const cadenceBarClass = state.phase === "editing" ? "bg-emerald-500 dark:bg-emerald-400" : "bg-lumi dark:bg-lumi-cyan"
	const changedFiles = state.trail?.changedFiles ?? []
	const visibleChangedFiles = changedFiles.slice(0, 3)
	const extraChangedCount = Math.max(0, changedFiles.length - visibleChangedFiles.length)

	return (
		<div
			aria-live="polite"
			className={cn(
				"flex flex-col border-b border-border/20 text-[11px] select-none transition-colors duration-200 overflow-hidden",
				isAwaiting ? "bg-amber-500/[0.06]" : "bg-lumi/[0.06]",
			)}
			data-testid="live-loop-banner"
			role="status">
			{isAwaiting ? (
				<div aria-hidden className="h-[1.5px] w-full bg-amber-400/55" />
			) : (
				<div aria-hidden className="lumi-stream-bar" data-testid="live-loop-stream-bar" />
			)}
			<div className="flex flex-col gap-1 px-3 py-1.5">
			<div className="flex items-center justify-between gap-2 min-w-0">
				<div className="flex items-center gap-1.5 min-w-0 flex-1 lumi-phase-enter" key={state.phase}>
					{isAwaiting ? (
						<span aria-hidden className="inline-block size-1.5 rounded-full bg-amber-400 shrink-0" />
					) : (
						<span aria-hidden className="lumi-cadence-bars shrink-0" data-testid="live-loop-cadence">
							<span className={cn("lumi-cadence-bar", cadenceBarClass)} />
							<span className={cn("lumi-cadence-bar", cadenceBarClass)} />
							<span className={cn("lumi-cadence-bar", cadenceBarClass)} />
						</span>
					)}
					<PhaseIcon
						aria-hidden
						className={cn(
							"size-3 shrink-0",
							isAwaiting
								? "text-amber-600 dark:text-amber-300"
								: state.phase === "editing"
									? "text-emerald-600 dark:text-emerald-400"
									: "text-lumi dark:text-lumi-cyan",
						)}
					/>
					<span
						className={cn("font-medium shrink-0", isAwaiting ? "text-amber-700 dark:text-amber-300" : "text-foreground/90")}
						data-testid="live-loop-phase">
						{state.label}
					</span>
					{state.detail && (
						<span className="truncate text-muted-foreground min-w-0" data-testid="live-loop-detail" title={state.detail}>
							{state.detail}
						</span>
					)}
					{((state.linesAdded ?? 0) > 0 || (state.linesRemoved ?? 0) > 0) && (
						<span className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums shrink-0">
							{(state.linesAdded ?? 0) > 0 && (
								<span className="text-emerald-700 dark:text-emerald-400">+{state.linesAdded}</span>
							)}
							{(state.linesRemoved ?? 0) > 0 && (
								<span className="text-red-700 dark:text-red-400">-{state.linesRemoved}</span>
							)}
						</span>
					)}
					{!isAwaiting && elapsedMs >= 1000 && (
						<span className="text-[10px] font-mono tabular-nums text-muted-foreground/75 shrink-0">
							{formatDuration(elapsedMs)}
						</span>
					)}
				</div>

				<div className="flex items-center gap-1.5 shrink-0">
					{recentSteerNote && (
						<span
							className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-emerald-500/12 border border-emerald-500/35 text-[10px] text-emerald-700 dark:text-emerald-300 max-w-[140px]"
							data-testid="live-loop-steer-ack"
							title={`Sent to LUMI: ${recentSteerNote}`}>
							<Check aria-hidden className="size-2.5 shrink-0" />
							<span className="truncate">Steered</span>
						</span>
					)}
					{hasBufferedQueue && queueSnap.totalCount > 1 && (
						<button
							className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-transparent border border-border/35 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
							data-testid="live-loop-skip-all-btn"
							onClick={() => diffPlaybackQueue.skipAll()}
							title="Reveal all queued diffs immediately"
							type="button">
							<FastForward aria-hidden className="size-2.5" />
							<span>Skip {queueSnap.totalCount} diffs</span>
						</button>
					)}
					{state.canSteer && (
						<button
							className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-lumi/12 dark:bg-lumi-cyan/12 border border-lumi/35 dark:border-lumi-cyan/35 text-[10px] text-lumi dark:text-lumi-cyan hover:bg-lumi/20 dark:hover:bg-lumi-cyan/22 cursor-pointer transition-colors"
							data-testid="live-loop-steer-btn"
							onClick={onFocusSteer}
							title="Type anytime to guide LUMI mid-turn"
							type="button">
							<CornerDownLeft aria-hidden className="size-2.5" />
							<span>Steer</span>
						</button>
					)}
					{!isAwaiting && (
						<button
							className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-transparent border border-border/35 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
							data-testid="live-loop-stop-btn"
							onClick={onStop}
							title="Stop current run (Esc)"
							type="button">
							<OctagonX aria-hidden className="size-2.5" />
							<span>Stop</span>
						</button>
					)}
				</div>
			</div>
			{trailSummary && (
				<div
					className="flex items-center flex-wrap gap-1.5 pl-3 text-[10px] text-muted-foreground/80 tabular-nums"
					data-testid="live-loop-trail">
					<span>This turn: {trailSummary}</span>
					{state.trail && (state.trail.totalAdded > 0 || state.trail.totalRemoved > 0) && (
						<span className="inline-flex items-center gap-1 font-mono">
							{state.trail.totalAdded > 0 && (
								<span className="text-emerald-700 dark:text-emerald-400">+{state.trail.totalAdded}</span>
							)}
							{state.trail.totalRemoved > 0 && (
								<span className="text-red-700 dark:text-red-400">-{state.trail.totalRemoved}</span>
							)}
						</span>
					)}
					{visibleChangedFiles.length > 0 && (
						<span className="inline-flex items-center gap-1 flex-wrap" data-testid="live-loop-changed-files">
							{visibleChangedFiles.map((file) => {
								const shortName = file.path.split("/").pop() || file.path
								return (
									<button
										className="inline-flex items-center gap-1 rounded border border-border/35 bg-background/50 hover:border-lumi/45 dark:hover:border-lumi-cyan/45 px-1.5 py-0 text-[9px] font-mono text-foreground/85 hover:text-foreground cursor-pointer transition-colors"
										data-testid="live-loop-changed-file-chip"
										key={file.path}
										onClick={() => handleOpenChangedFile(file.path)}
										title={`Open changed file ${file.path}`}
										type="button">
										<FileDiff aria-hidden className="size-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
										<span>{shortName}</span>
										{(file.added > 0 || file.removed > 0) && (
											<span className="inline-flex items-center gap-0.5">
												{file.added > 0 && (
													<span className="text-emerald-700 dark:text-emerald-400">+{file.added}</span>
												)}
												{file.removed > 0 && (
													<span className="text-red-700 dark:text-red-400">-{file.removed}</span>
												)}
											</span>
										)}
									</button>
								)
							})}
							{extraChangedCount > 0 && (
								<span className="text-[9px] text-muted-foreground">+{extraChangedCount} more</span>
							)}
						</span>
					)}
				</div>
			)}
			</div>
		</div>
	)
})

LiveLoopBanner.displayName = "LiveLoopBanner"
