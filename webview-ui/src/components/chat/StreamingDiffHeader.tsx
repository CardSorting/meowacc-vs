/** [LAYER: UI] */
import {
	Check,
	ChevronDown,
	ChevronUp,
	Copy,
	FastForward,
	Filter,
	Maximize2,
	Minimize2,
	RotateCcw,
	SquareArrowOutUpRightIcon,
	WrapText,
} from "lucide-react"
import { memo } from "react"
import { cn } from "@/lib/utils"
import { ChangeProportionBar } from "./StreamingDiffRows"

export interface StreamingDiffHeaderProps {
	isLive: boolean
	isActiveStream: boolean
	isAnimating: boolean
	isBufferedReplay: boolean
	isQueued: boolean
	justSettled: boolean
	statusBadge: string
	progressPct: number
	queueTotal: number
	displayPath: string
	isMultiFile: boolean
	extraFileCount: number
	previewKind: "diff" | "code" | "draft" | "output" | "command"
	totalAddedCount: number
	totalRemovedCount: number
	visibleAdded: number
	visibleRemoved: number
	limited: boolean
	isDraftStream: boolean
	showFollowBtn: boolean
	effectiveReduceMotion: boolean
	totalRevealChars: number
	totalHunkCount: number
	safeActiveHunk: number
	expanded: boolean
	hasContextLines: boolean
	changesOnly: boolean
	wrapLines: boolean
	omittedLines: number
	copied: boolean
	holdingSelection: boolean
	onOpenFile: (target?: string) => void
	onFollowResume: () => void
	onSkip: () => void
	onSkipAll: () => void
	onReplay: () => void
	onJumpHunk: (delta: -1 | 1) => void
	onToggleChangesOnly: () => void
	onToggleWrap: () => void
	onToggleExpanded: () => void
	onCopy: () => void
}

export const StreamingDiffHeader = memo<StreamingDiffHeaderProps>(
	({
		isLive,
		isActiveStream,
		isAnimating,
		isBufferedReplay,
		isQueued,
		justSettled,
		statusBadge,
		progressPct,
		queueTotal,
		displayPath,
		isMultiFile,
		extraFileCount,
		previewKind,
		totalAddedCount,
		totalRemovedCount,
		visibleAdded,
		visibleRemoved,
		limited,
		isDraftStream,
		showFollowBtn,
		effectiveReduceMotion,
		totalRevealChars,
		totalHunkCount,
		safeActiveHunk,
		expanded,
		hasContextLines,
		changesOnly,
		wrapLines,
		omittedLines,
		copied,
		holdingSelection,
		onOpenFile,
		onFollowResume,
		onSkip,
		onSkipAll,
		onReplay,
		onJumpHunk,
		onToggleChangesOnly,
		onToggleWrap,
		onToggleExpanded,
		onCopy,
	}) => (
		<div
			className={cn(
				"flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-border/25",
				isActiveStream ? "bg-lumi-cyan/[0.06]" : "bg-background/45",
			)}>
			<div className="flex items-center gap-1.5 min-w-0">
				{isLive && !isQueued && (
					<span
						aria-label="Live streaming"
						className="inline-block size-2 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none shrink-0"
						data-testid="streaming-diff-live-dot"
					/>
				)}
				{isBufferedReplay && (
					<span aria-hidden className="lumi-cadence-bars shrink-0" data-testid="streaming-diff-cadence">
						<span className="lumi-cadence-bar bg-lumi dark:bg-lumi-cyan" />
						<span className="lumi-cadence-bar bg-lumi dark:bg-lumi-cyan" />
						<span className="lumi-cadence-bar bg-lumi dark:bg-lumi-cyan" />
					</span>
				)}
				<span
					className={cn(
						"text-[10px] font-semibold tracking-wide shrink-0",
						isActiveStream ? "text-lumi dark:text-lumi-cyan" : "text-muted-foreground",
					)}
					data-testid="streaming-diff-badge">
					{statusBadge}
				</span>
				{isBufferedReplay && (
					<span
						className="font-mono text-[9px] tabular-nums text-lumi/80 dark:text-lumi-cyan/80 shrink-0"
						data-testid="streaming-diff-pct">
						{progressPct}%
					</span>
				)}
				{justSettled && !isActiveStream && !isQueued && (
					<span
						className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-1.5 py-0 text-[9px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0 lumi-phase-enter"
						data-testid="streaming-diff-applied-badge">
						<Check aria-hidden className="size-2.5" />
						<span>Applied</span>
					</span>
				)}
				{displayPath && (
					<button
						className="truncate bg-transparent border-0 p-0 text-[11px] font-medium text-foreground/90 hover:underline cursor-pointer"
						data-testid="streaming-diff-filepath"
						onClick={() => onOpenFile(displayPath)}
						title={`Open ${displayPath}`}
						type="button">
						{displayPath}
					</button>
				)}
				{isMultiFile && (
					<span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">+{extraFileCount} files</span>
				)}
				{previewKind === "diff" && (totalAddedCount > 0 || totalRemovedCount > 0) && (
					<span
						className="inline-flex items-center gap-1.5 font-mono text-[10px] tabular-nums shrink-0"
						data-testid="streaming-diff-stats">
						{(isAnimating ? visibleAdded : totalAddedCount) > 0 && (
							<span className="text-emerald-700 dark:text-emerald-400 font-semibold">
								+{isAnimating ? visibleAdded : totalAddedCount}
							</span>
						)}
						{(isAnimating ? visibleRemoved : totalRemovedCount) > 0 && (
							<span className="text-red-700 dark:text-red-400 font-semibold">
								-{isAnimating ? visibleRemoved : totalRemovedCount}
							</span>
						)}
						<ChangeProportionBar
							added={isAnimating ? visibleAdded : totalAddedCount}
							removed={isAnimating ? visibleRemoved : totalRemovedCount}
						/>
					</span>
				)}
				{(limited || isDraftStream) && (
					<span className="text-[10px] text-muted-foreground shrink-0">
						{isDraftStream ? "· Draft stream" : "· Excerpt"}
					</span>
				)}
			</div>
			<div className="flex items-center gap-1 shrink-0">
				{showFollowBtn && (
					<button
						className="rounded border border-lumi/45 dark:border-lumi-cyan/45 bg-lumi/15 dark:bg-lumi-cyan/15 px-1.5 py-0.5 text-[10px] text-lumi dark:text-lumi-cyan hover:bg-lumi/25 dark:hover:bg-lumi-cyan/25 cursor-pointer transition-colors"
						data-testid="streaming-diff-follow-btn"
						onClick={onFollowResume}
						type="button">
						Follow output
					</button>
				)}
				{isAnimating && (
					<button
						aria-label="Skip diff animation"
						className="inline-flex items-center gap-0.5 rounded border border-lumi/40 dark:border-lumi-cyan/40 bg-lumi/10 dark:bg-lumi-cyan/10 px-1.5 py-0.5 text-[10px] text-lumi dark:text-lumi-cyan hover:bg-lumi/20 dark:hover:bg-lumi-cyan/20 cursor-pointer transition-colors"
						data-testid="streaming-diff-skip-btn"
						onClick={onSkip}
						title="Reveal full diff immediately"
						type="button">
						<FastForward className="size-2.5" />
						<span>Skip</span>
					</button>
				)}
				{isAnimating && queueTotal > 1 && (
					<button
						aria-label="Skip all buffered diff animations"
						className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
						data-testid="streaming-diff-skip-all-btn"
						onClick={onSkipAll}
						title="Reveal all queued diffs immediately"
						type="button">
						<span>Skip all ({queueTotal})</span>
					</button>
				)}
				{!isActiveStream && !isQueued && !effectiveReduceMotion && totalRevealChars > 0 && (
					<button
						aria-label="Replay diff stream animation"
						className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
						data-testid="streaming-diff-replay-btn"
						onClick={onReplay}
						title="Replay simulated diff stream"
						type="button">
						<RotateCcw className="size-2.5" />
						<span>Replay</span>
					</button>
				)}
				{previewKind === "diff" && totalHunkCount >= 2 && (
					<span
						className="inline-flex items-center rounded border border-border/40 text-[10px] text-muted-foreground tabular-nums"
						data-testid="streaming-diff-hunk-nav">
						<button
							aria-label="Previous hunk"
							className="p-0.5 bg-transparent border-0 text-muted-foreground hover:text-foreground cursor-pointer"
							data-testid="streaming-diff-hunk-prev"
							onClick={() => onJumpHunk(-1)}
							title="Previous hunk"
							type="button">
							<ChevronUp className="size-2.5" />
						</button>
						<span className="px-0.5 font-mono text-[9px]">
							{safeActiveHunk}/{totalHunkCount}
						</span>
						<button
							aria-label="Next hunk"
							className="p-0.5 bg-transparent border-0 text-muted-foreground hover:text-foreground cursor-pointer"
							data-testid="streaming-diff-hunk-next"
							onClick={() => onJumpHunk(1)}
							title="Next hunk"
							type="button">
							<ChevronDown className="size-2.5" />
						</button>
					</span>
				)}
				{previewKind === "diff" && expanded && hasContextLines && (
					<button
						aria-label={changesOnly ? "Show unchanged context lines" : "Show changed lines only"}
						aria-pressed={changesOnly}
						className={cn(
							"inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] cursor-pointer transition-colors",
							changesOnly
								? "border-lumi/45 dark:border-lumi-cyan/45 bg-lumi/10 dark:bg-lumi-cyan/10 text-lumi dark:text-lumi-cyan"
								: "border-border/40 bg-transparent text-muted-foreground hover:text-foreground hover:bg-accent/20",
						)}
						data-testid="streaming-diff-changes-only-btn"
						onClick={onToggleChangesOnly}
						title={changesOnly ? "Show unchanged context lines" : "Hide unchanged context lines"}
						type="button">
						<Filter className="size-2.5" />
						<span>Changes</span>
					</button>
				)}
				<button
					aria-label={wrapLines ? "Disable line wrap" : "Wrap long lines"}
					aria-pressed={wrapLines}
					className={cn(
						"inline-flex items-center rounded border px-1 py-0.5 text-[10px] cursor-pointer transition-colors",
						wrapLines
							? "border-lumi/45 dark:border-lumi-cyan/45 bg-lumi/10 dark:bg-lumi-cyan/10 text-lumi dark:text-lumi-cyan"
							: "border-border/40 bg-transparent text-muted-foreground hover:text-foreground hover:bg-accent/20",
					)}
					data-testid="streaming-diff-wrap-btn"
					onClick={onToggleWrap}
					title={wrapLines ? "Disable line wrap" : "Wrap long lines"}
					type="button">
					<WrapText className="size-2.5" />
				</button>
				{previewKind === "diff" && omittedLines > 0 && (
					<button
						className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
						data-testid="streaming-diff-toggle-btn"
						onClick={onToggleExpanded}
						type="button">
						{expanded ? <Minimize2 className="size-2.5" /> : <Maximize2 className="size-2.5" />}
						<span>{expanded ? "Brief" : `Full (+${omittedLines})`}</span>
					</button>
				)}
				<button
					className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
					data-testid="streaming-diff-copy-btn"
					onClick={onCopy}
					title={holdingSelection || limited ? "Copy displayed excerpt" : "Copy full diff"}
					type="button">
					{copied ? <Check className="size-2.5 text-emerald-400" /> : <Copy className="size-2.5" />}
					<span>{copied ? "Copied" : holdingSelection || limited ? "Copy excerpt" : "Copy"}</span>
				</button>
				{displayPath && displayPath !== "Workspace edit" && (
					<button
						aria-label={`Open ${displayPath}`}
						className="rounded p-0.5 bg-transparent border-0 text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
						onClick={() => onOpenFile(displayPath)}
						title="Open file in editor"
						type="button">
						<SquareArrowOutUpRightIcon className="size-3" />
					</button>
				)}
			</div>
		</div>
	),
)

StreamingDiffHeader.displayName = "StreamingDiffHeader"
