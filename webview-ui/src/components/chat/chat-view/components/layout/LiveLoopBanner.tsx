/** [LAYER: UI] */
import { canSendSteeringMessage } from "@shared/agentActivity"
import type { DietCodeAsk, DietCodeMessage, DietCodeSayTool } from "@shared/ExtensionMessage"
import { Check, CornerDownLeft, OctagonX } from "lucide-react"
import { memo, useEffect, useState } from "react"
import { cleanPathPrefix } from "@/components/common/CodeAccordian"
import { cn } from "@/lib/utils"
import { safeJsonParse } from "@/utils/safeJson"
import { parseDiffSummary } from "@/utils/streamingDiff"

type LiveLoopPhase = "idle" | "thinking" | "reading" | "editing" | "running" | "responding" | "awaiting_user"

interface LiveLoopState {
	phase: LiveLoopPhase
	isActive: boolean
	canSteer: boolean
	label: string
	detail?: string
	linesAdded?: number
	linesRemoved?: number
	startedAt?: number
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
				}
			}
			return {
				phase: "thinking",
				isActive: true,
				canSteer,
				label: "Working",
				detail: cleanPath,
				startedAt,
			}
		}
	}

	return IDLE_STATE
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

/**
 * Compact, human-in-the-loop live status bar anchored right above the composer.
 * Keeps the user informed of what LUMI is doing and signals instant steering / stop control.
 */
export const LiveLoopBanner = memo(({ state, onFocusSteer, onStop, recentSteerNote }: LiveLoopBannerProps) => {
	const [elapsedMs, setElapsedMs] = useState(0)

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

	if (!state.isActive) {
		return null
	}

	const isAwaiting = state.phase === "awaiting_user"
	const dotClass = isAwaiting
		? "bg-amber-400"
		: state.phase === "editing"
			? "bg-emerald-400 animate-pulse motion-reduce:animate-none"
			: "bg-lumi-cyan animate-pulse motion-reduce:animate-none"

	return (
		<div
			aria-live="polite"
			className={cn(
				"flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border/20 text-[11px] select-none transition-colors duration-200",
				isAwaiting ? "bg-amber-500/[0.06]" : "bg-lumi/[0.06]",
			)}
			data-testid="live-loop-banner"
			role="status">
			<div className="flex items-center gap-1.5 min-w-0 flex-1">
				<span aria-hidden className={cn("inline-block size-1.5 rounded-full shrink-0", dotClass)} />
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
	)
})

LiveLoopBanner.displayName = "LiveLoopBanner"
