/** [LAYER: UI] */
import { StringRequest } from "@shared/proto/dietcode/common"
import { Check, Copy, Maximize2, Minimize2, SquareArrowOutUpRightIcon } from "lucide-react"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { FileServiceClient } from "@/services/grpc-client"
import {
	compressDiffPreview,
	nextTokenBoundary,
	type ParsedUnifiedDiffLine,
	parseDiffSummary,
	parseUnifiedDiffLines,
	streamingDiffRevealTracker,
} from "@/utils/streamingDiff"

interface StreamingDiffCardProps {
	rowId: string
	diffText: string
	filePath?: string
	isLive?: boolean
	isDraftStream?: boolean
	previewKind?: "diff" | "code" | "draft" | "output" | "command"
	linesAdded?: number
	linesRemoved?: number
	limited?: boolean
	defaultExpanded?: boolean
	reduceMotion?: boolean
	onInspect?: () => void
}

function prefersReducedMotion(): boolean {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
		return false
	}
	return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)")?.matches)
}

const HighlightedDiffText = memo<{ line: ParsedUnifiedDiffLine; isWriteHead: boolean }>(({ line, isWriteHead }) => {
	const text = line.text
	const range = line.highlight
	const hasHighlight = range && range.length > 0 && range.start >= 0 && range.start + range.length <= text.length

	if (!hasHighlight) {
		return (
			<>
				{text}
				{isWriteHead && (
					<span aria-hidden className="inline-block font-bold text-teal-400 animate-pulse" data-testid="streaming-caret">
						▌
					</span>
				)}
			</>
		)
	}

	const before = text.slice(0, range.start)
	const changed = text.slice(range.start, range.start + range.length)
	const after = text.slice(range.start + range.length)
	const highlightClass =
		line.kind === "del"
			? "bg-red-500/35 font-semibold rounded-[2px]"
			: "bg-emerald-500/35 font-semibold rounded-[2px]"

	return (
		<>
			{before}
			<span className={highlightClass} data-testid={`intraline-${line.kind}`}>
				{changed}
			</span>
			{after}
			{isWriteHead && (
				<span aria-hidden className="inline-block font-bold text-teal-400 animate-pulse" data-testid="streaming-caret">
					▌
				</span>
			)}
		</>
	)
})

export const StreamingDiffCard = memo<StreamingDiffCardProps>(
	({
		rowId,
		diffText,
		filePath,
		isLive = false,
		isDraftStream = false,
		previewKind = "diff",
		linesAdded,
		linesRemoved,
		limited = false,
		defaultExpanded = false,
		reduceMotion,
		onInspect,
	}) => {
		const [expanded, setExpanded] = useState(defaultExpanded)
		const [copied, setCopied] = useState(false)
		const [holdingSelection, setHoldingSelection] = useState(false)
		const [followingOutput, setFollowingOutput] = useState(true)
		const scrollRef = useRef<HTMLDivElement>(null)
		const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

		const summary = useMemo(() => parseDiffSummary(diffText), [diffText])
		const addedCount = linesAdded ?? summary.added
		const removedCount = linesRemoved ?? summary.removed
		const displayPath = filePath || summary.files[0] || "Workspace edit"

		const compressed = useMemo(
			() => (previewKind === "diff" ? compressDiffPreview(diffText, 8) : { preview: diffText, omittedLines: 0, totalChangedLines: 0 }),
			[diffText, previewKind],
		)
		const targetText = previewKind === "diff" ? (expanded ? diffText : compressed.preview) : diffText
		const shouldAnimate = isLive && !(reduceMotion ?? prefersReducedMotion())

		const [revealedLen, setRevealedLen] = useState<number>(() => {
			if (!shouldAnimate) return targetText.length
			const prev = streamingDiffRevealTracker.get(rowId) ?? 0
			return Math.max(0, Math.min(prev, targetText.length))
		})

		// Progressive token-boundary reveal while live (paused when user holds selection or reads earlier output)
		useEffect(() => {
			if (!shouldAnimate) {
				setRevealedLen(targetText.length)
				streamingDiffRevealTracker.record(rowId, targetText.length)
				return
			}
			if (holdingSelection || !followingOutput) {
				return
			}
			const total = targetText.length
			const prev = streamingDiffRevealTracker.get(rowId) ?? 0
			let current = Math.max(0, Math.min(prev, total))
			if (current >= total) {
				setRevealedLen(total)
				return
			}

			const stepOnce = () => {
				current = nextTokenBoundary(targetText, current, total - current)
				streamingDiffRevealTracker.record(rowId, current)
				setRevealedLen(current)
				return current < total
			}

			if (!stepOnce()) return
			const timer = setInterval(() => {
				if (!stepOnce()) {
					clearInterval(timer)
				}
			}, 20)
			return () => clearInterval(timer)
		}, [followingOutput, holdingSelection, rowId, shouldAnimate, targetText])

		// Auto-follow scroll while live and not paused
		useEffect(() => {
			const el = scrollRef.current
			if (!el || !isLive || !followingOutput || holdingSelection) return
			el.scrollTop = el.scrollHeight
		}, [followingOutput, holdingSelection, isLive, revealedLen])

		useEffect(() => {
			return () => {
				if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
			}
		}, [])

		const visibleText = shouldAnimate ? targetText.slice(0, revealedLen) : targetText
		const hasMoreToReveal = shouldAnimate && revealedLen < targetText.length
		const parsedLines = useMemo(
			() =>
				previewKind === "diff"
					? parseUnifiedDiffLines(visibleText)
					: visibleText.split("\n").map((raw) => ({ kind: "context" as const, raw, text: raw })),
			[previewKind, visibleText],
		)

		const handleScroll = useCallback(() => {
			const el = scrollRef.current
			if (!el || !isLive) return
			const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 10
			if (!atEnd && followingOutput) {
				setFollowingOutput(false)
				onInspect?.()
			} else if (atEnd && !followingOutput && !holdingSelection) {
				setFollowingOutput(true)
			}
		}, [followingOutput, holdingSelection, isLive, onInspect])

		const handleSelectionChange = useCallback(() => {
			if (typeof window === "undefined") return
			const sel = window.getSelection?.()?.toString() ?? ""
			if (sel.length > 0) {
				setHoldingSelection(true)
				onInspect?.()
			} else if (holdingSelection) {
				setHoldingSelection(false)
			}
		}, [holdingSelection, onInspect])

		const handleFollowResume = useCallback(() => {
			setHoldingSelection(false)
			setFollowingOutput(true)
			const el = scrollRef.current
			if (el) el.scrollTop = el.scrollHeight
		}, [])

		const handleCopy = useCallback(() => {
			onInspect?.()
			const textToCopy = holdingSelection ? visibleText : diffText
			if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
				void navigator.clipboard.writeText(textToCopy).catch(() => undefined)
			}
			setCopied(true)
			if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
			copyTimerRef.current = setTimeout(() => setCopied(false), 1500)
		}, [diffText, holdingSelection, onInspect, visibleText])

		const handleOpenFile = useCallback(() => {
			if (!displayPath || displayPath === "Workspace edit") return
			FileServiceClient.openFileRelativePath(StringRequest.create({ value: displayPath })).catch(() => undefined)
		}, [displayPath])

		const statusBadge = holdingSelection
			? "SELECTION HELD"
			: !followingOutput && isLive
				? "READING EARLIER OUTPUT"
				: isLive
					? previewKind === "diff"
						? "LIVE STREAMING DIFF"
						: previewKind === "draft"
							? "LIVE PROVIDER DRAFT"
							: "LIVE STREAMING CODE"
					: previewKind === "diff"
						? expanded
							? "FULL DIFF"
							: "BRIEF DIFF"
						: previewKind === "draft"
							? "PROVIDER DRAFT"
							: "CODE PREVIEW"

		const showFollowBtn = isLive && (holdingSelection || !followingOutput)

		return (
			<div
				className={cn(
					"rounded-md border overflow-hidden bg-code/90 text-xs transition-colors",
					isLive
						? "border-teal-500/55 border-l-[3px] border-l-teal-400"
						: "border-editor-group-border border-l-[3px] border-l-blue-500/55",
				)}
				data-testid="streaming-diff-card">
				<div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-border/30 bg-background/40">
					<div className="flex items-center gap-1.5 min-w-0">
						{isLive && (
							<span
								aria-label="Live streaming"
								className="inline-block size-2 rounded-full bg-emerald-400 animate-pulse shrink-0"
								data-testid="streaming-diff-live-dot"
							/>
						)}
						<span
							className={cn(
								"text-[10px] font-semibold tracking-wide shrink-0",
								isLive ? "text-teal-400" : "text-muted-foreground",
							)}
							data-testid="streaming-diff-badge">
							{statusBadge}
						</span>
						{displayPath && (
							<button
								className="truncate bg-transparent border-0 p-0 text-[11px] font-medium text-foreground/90 hover:underline cursor-pointer"
								data-testid="streaming-diff-filepath"
								onClick={handleOpenFile}
								title={`Open ${displayPath}`}
								type="button">
								{displayPath}
							</button>
						)}
						{previewKind === "diff" && (addedCount > 0 || removedCount > 0) && (
							<span className="inline-flex items-center gap-1 font-mono text-[10px] shrink-0" data-testid="streaming-diff-stats">
								{addedCount > 0 && <span className="text-emerald-400 font-semibold">+{addedCount}</span>}
								{removedCount > 0 && <span className="text-red-400 font-semibold">-{removedCount}</span>}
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
								className="rounded border border-teal-500/50 bg-teal-500/15 px-1.5 py-0.5 text-[10px] text-teal-300 hover:bg-teal-500/25 cursor-pointer"
								data-testid="streaming-diff-follow-btn"
								onClick={handleFollowResume}
								type="button">
								Follow output
							</button>
						)}
						{previewKind === "diff" && compressed.omittedLines > 0 && (
							<button
								className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer"
								data-testid="streaming-diff-toggle-btn"
								onClick={() => setExpanded((prev) => !prev)}
								type="button">
								{expanded ? <Minimize2 className="size-2.5" /> : <Maximize2 className="size-2.5" />}
								<span>{expanded ? "Brief" : `Full (+${compressed.omittedLines})`}</span>
							</button>
						)}
						<button
							className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer"
							data-testid="streaming-diff-copy-btn"
							onClick={handleCopy}
							title={holdingSelection || limited ? "Copy displayed excerpt" : "Copy full diff"}
							type="button">
							{copied ? <Check className="size-2.5 text-emerald-400" /> : <Copy className="size-2.5" />}
							<span>{copied ? "Copied" : holdingSelection || limited ? "Copy excerpt" : "Copy"}</span>
						</button>
						{displayPath && displayPath !== "Workspace edit" && (
							<button
								aria-label={`Open ${displayPath}`}
								className="rounded p-0.5 bg-transparent border-0 text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer"
								onClick={handleOpenFile}
								title="Open file in editor"
								type="button">
								<SquareArrowOutUpRightIcon className="size-3" />
							</button>
						)}
					</div>
				</div>

				<div
					className="max-h-72 overflow-y-auto overflow-x-auto font-mono text-[11px] leading-relaxed py-1"
					data-testid="streaming-diff-body"
					onMouseUp={handleSelectionChange}
					onScroll={handleScroll}
					ref={scrollRef}>
					{parsedLines.map((line, index) => {
						const isLastLine = index === parsedLines.length - 1
						const isWriteHead = Boolean(isLive && isLastLine && (hasMoreToReveal || visibleText.length > 0))
						return (
							<div
								className={cn(
									"flex px-2 py-0.5 whitespace-pre",
									line.kind === "add" && "bg-emerald-500/10 text-emerald-300 border-l-2 border-l-emerald-500",
									line.kind === "del" && "bg-red-500/10 text-red-300 border-l-2 border-l-red-500",
									line.kind === "hunk" && "bg-blue-500/10 text-blue-300 font-semibold border-l-2 border-l-blue-400",
									line.kind === "meta" && "bg-foreground/5 text-muted-foreground font-semibold border-l-2 border-l-transparent",
									line.kind === "omitted" && "bg-foreground/5 text-muted-foreground italic border-l-2 border-l-transparent cursor-pointer",
									line.kind === "context" && "text-foreground/85 border-l-2 border-l-transparent",
									isWriteHead && "bg-teal-500/15",
								)}
								key={`${index}-${line.kind}`}
								onClick={line.kind === "omitted" ? () => setExpanded(true) : undefined}>
								{previewKind === "diff" && (line.kind === "add" || line.kind === "del" || line.kind === "context") && (
									<span className="w-4 shrink-0 select-none font-bold opacity-80">
										{line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}
									</span>
								)}
								<span className="flex-1">
									<HighlightedDiffText isWriteHead={isWriteHead} line={line} />
								</span>
							</div>
						)
					})}
				</div>
			</div>
		)
	},
)
