/** [LAYER: UI] */
import { Check, Loader2, Mic, RotateCcw, Square, Undo2, X } from "lucide-react"
import { memo } from "react"
import { cn } from "@/lib/utils"
import { formatRecordingDuration } from "@/utils/speechToText"
import type { VoiceCaptureMode, VoiceInputStatus } from "./useSpeechToText"

const LEVEL_WEIGHTS = [0.45, 0.78, 1, 0.72, 0.42] as const

interface VoiceInputBarProps {
	status: VoiceInputStatus
	captureMode?: VoiceCaptureMode
	hostBackend?: string | null
	audioLevel: number
	elapsedMs: number
	interimText: string
	error: string | null
	canRetry?: boolean
	justTranscribed: boolean
	canUndo?: boolean
	onStop: () => void
	onCancel: () => void
	onRetry?: () => void
	onUndo?: () => void
	onDismissError: () => void
}

export const VoiceInputBar = memo<VoiceInputBarProps>(
	({
		status,
		captureMode = "browser",
		hostBackend = null,
		audioLevel,
		elapsedMs,
		interimText,
		error,
		canRetry = false,
		justTranscribed,
		canUndo = false,
		onStop,
		onCancel,
		onRetry,
		onUndo,
		onDismissError,
	}) => {
		if (status === "idle" && !error && !justTranscribed) {
			return null
		}

		if (status === "recording") {
			return (
				<div
					aria-live="polite"
					className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-border/20 bg-red-500/[0.06] text-[11px] rounded-t-xl"
					data-testid="voice-input-recording-bar"
					role="status">
					<div className="flex items-center gap-2 min-w-0 flex-1">
						{captureMode === "host" ? (
							<span aria-hidden className="lumi-cadence-bars shrink-0" data-testid="voice-host-cadence">
								<span className="lumi-cadence-bar bg-red-500 dark:bg-red-400" />
								<span className="lumi-cadence-bar bg-red-500 dark:bg-red-400" />
								<span className="lumi-cadence-bar bg-red-500 dark:bg-red-400" />
							</span>
						) : (
							<span
								aria-hidden
								className="inline-flex items-center gap-[2px] h-3.5 shrink-0"
								data-testid="voice-level-meter">
								{LEVEL_WEIGHTS.map((weight, idx) => {
									const scale = Math.max(0.22, Math.min(1, 0.22 + audioLevel * weight * 0.95))
									return (
										<span
											className="w-[2.5px] h-full rounded-full bg-red-500 dark:bg-red-400 origin-center transition-transform duration-75 motion-reduce:transition-none"
											key={idx}
											style={{ transform: `scaleY(${scale})` }}
										/>
									)
								})}
							</span>
						)}
						<span className="font-medium text-red-700 dark:text-red-300 shrink-0">Listening</span>
						{captureMode === "host" && (
							<span
								className="rounded border border-red-500/35 bg-red-500/10 px-1 py-0 text-[9px] font-mono text-red-700 dark:text-red-300 shrink-0"
								data-testid="voice-host-mic-badge"
								title={hostBackend ? `Capturing via host ${hostBackend}` : "Capturing via host microphone"}>
								Host Mic
							</span>
						)}
						<span
							className="font-mono text-[10px] tabular-nums text-muted-foreground shrink-0"
							data-testid="voice-duration">
							{formatRecordingDuration(elapsedMs)}
						</span>
						{interimText && (
							<span
								className="truncate text-foreground/85 italic min-w-0"
								data-testid="voice-interim-text"
								title={interimText}>
								“{interimText}”
							</span>
						)}
					</div>
					<div className="flex items-center gap-1 shrink-0">
						<button
							className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-transparent border border-border/40 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
							data-testid="voice-cancel-btn"
							onClick={onCancel}
							title="Cancel recording (Esc)"
							type="button">
							<X aria-hidden className="size-2.5" />
							<span>Cancel</span>
						</button>
						<button
							className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-red-500/15 border border-red-500/40 text-[10px] font-medium text-red-700 dark:text-red-300 hover:bg-red-500/25 cursor-pointer transition-colors"
							data-testid="voice-stop-btn"
							onClick={onStop}
							title="Finish recording and transcribe (Alt+Shift+V)"
							type="button">
							<Square aria-hidden className="size-2 fill-current" />
							<span>Done</span>
						</button>
					</div>
				</div>
			)
		}

		if (status === "transcribing") {
			return (
				<div
					aria-live="polite"
					className="flex flex-col border-b border-border/20 bg-lumi/[0.06] text-[11px] rounded-t-xl overflow-hidden"
					data-testid="voice-input-transcribing-bar"
					role="status">
					<div aria-hidden className="lumi-stream-bar" />
					<div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
						<div className="flex items-center gap-1.5 text-lumi dark:text-lumi-cyan">
							<Loader2 aria-hidden className="size-3 animate-spin motion-reduce:animate-none shrink-0" />
							<span className="font-medium">Transcribing speech…</span>
						</div>
						<button
							className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-transparent border border-border/40 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
							data-testid="voice-cancel-btn"
							onClick={onCancel}
							type="button">
							<X aria-hidden className="size-2.5" />
							<span>Cancel</span>
						</button>
					</div>
				</div>
			)
		}

		if (error) {
			return (
				<div
					className="flex items-start justify-between gap-2 px-2.5 py-1.5 border-b border-error/30 bg-error/[0.07] text-[11px] text-error rounded-t-xl"
					data-testid="voice-input-error"
					role="alert">
					<span className="leading-snug break-words flex-1 min-w-0">{error}</span>
					<div className="flex items-center gap-1 shrink-0">
						{canRetry && onRetry && (
							<button
								className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 border border-error/40 bg-error/10 text-[10px] font-medium text-error hover:bg-error/20 cursor-pointer transition-colors"
								data-testid="voice-retry-btn"
								onClick={onRetry}
								title="Retry transcribing your last recording"
								type="button">
								<RotateCcw aria-hidden className="size-2.5" />
								<span>Retry</span>
							</button>
						)}
						<button
							aria-label="Dismiss voice input error"
							className="p-0.5 bg-transparent border-0 text-error/80 hover:text-error cursor-pointer shrink-0"
							onClick={onDismissError}
							type="button">
							<X aria-hidden className="size-3" />
						</button>
					</div>
				</div>
			)
		}

		return (
			<div
				aria-live="polite"
				className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-emerald-500/25 bg-emerald-500/[0.07] text-[10px] text-emerald-700 dark:text-emerald-300 rounded-t-xl lumi-phase-enter"
				data-testid="voice-input-done"
				role="status">
				<span className="inline-flex items-center gap-1.5 min-w-0">
					<Check aria-hidden className="size-3 shrink-0" />
					<span className="truncate">Inserted voice transcript at cursor</span>
				</span>
				{canUndo && onUndo && (
					<button
						className="inline-flex items-center gap-0.5 rounded px-1.5 py-0 border border-emerald-500/35 bg-emerald-500/10 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer shrink-0 transition-colors"
						data-testid="voice-undo-btn"
						onClick={onUndo}
						title="Undo voice transcript insertion"
						type="button">
						<Undo2 aria-hidden className="size-2.5" />
						<span>Undo</span>
					</button>
				)}
			</div>
		)
	},
)

VoiceInputBar.displayName = "VoiceInputBar"

interface VoiceToggleButtonProps {
	status: VoiceInputStatus
	disabled?: boolean
	onToggle: () => void
}

export const VoiceToggleButton = memo<VoiceToggleButtonProps>(({ status, disabled = false, onToggle }) => {
	const isRecording = status === "recording"
	const isTranscribing = status === "transcribing"

	return (
		<button
			aria-label={isRecording ? "Stop voice input and transcribe" : isTranscribing ? "Transcribing speech" : "Start voice input"}
			aria-pressed={isRecording}
			className={cn(
				"flex items-center justify-center size-8 shrink-0 rounded-full transition-colors mb-0.5 border-0",
				disabled || isTranscribing
					? "opacity-45 cursor-not-allowed text-muted-foreground bg-transparent"
					: isRecording
						? "bg-red-500/20 text-red-600 dark:text-red-400 ring-1 ring-red-500/50 hover:bg-red-500/30 cursor-pointer animate-pulse motion-reduce:animate-none"
						: "bg-transparent text-muted-foreground hover:text-foreground hover:bg-accent/25 cursor-pointer",
			)}
			data-testid="voice-input-button"
			disabled={disabled || isTranscribing}
			onClick={onToggle}
			title={
				isRecording
					? "Stop & transcribe (Alt+Shift+V · Esc to cancel)"
					: isTranscribing
						? "Transcribing speech…"
						: "Voice input (Alt+Shift+V)"
			}
			type="button">
			{isTranscribing ? (
				<Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
			) : isRecording ? (
				<Square aria-hidden className="size-3 fill-current" />
			) : (
				<Mic aria-hidden className="size-4" />
			)}
		</button>
	)
})

VoiceToggleButton.displayName = "VoiceToggleButton"
