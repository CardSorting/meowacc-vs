/** [LAYER: UI] */
import { StringRequest } from "@shared/proto/dietcode/common"
import {
	Check,
	ChevronDown,
	ChevronUp,
	Copy,
	Filter,
	Maximize2,
	MessageSquarePlus,
	Minimize2,
	SquareArrowOutUpRightIcon,
	WrapText,
} from "lucide-react"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { FileServiceClient } from "@/services/grpc-client"
import type { IntraLineRange } from "@/utils/intraLineDiff"
import { prefersReducedMotion } from "@/utils/motion"
import {
	compressParsedDiffLines,
	nextTokenBoundary,
	type ParsedUnifiedDiffLine,
	parseDiffSummary,
	parseUnifiedDiffLines,
	sliceParsedDiffLines,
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
	onQuoteLine?: (snippet: string) => void
}

const BRIEF_MAX_CHANGED_LINES = 8
const REVEAL_STEP_INTERVAL_MS = 20

function formatHunkRange(line: ParsedUnifiedDiffLine): { rangeLabel: string; symbol?: string } {
	const info = line.hunkInfo
	if (!info) {
		const cleaned = line.text.replace(/^@@\s*/, "").replace(/\s*@@$/, "").trim()
		return { rangeLabel: cleaned || "Changes" }
	}
	const endLine = info.newCount > 0 ? info.newStart + info.newCount - 1 : info.newStart
	const rangeLabel = endLine > info.newStart ? `L${info.newStart}–${endLine}` : `L${info.newStart}`
	return { rangeLabel, symbol: info.symbol }
}

const HighlightedDiffText = memo<{ line: ParsedUnifiedDiffLine; isWriteHead: boolean }>(({ line, isWriteHead }) => {
	const text = line.text
	const ranges: IntraLineRange[] = useMemo(() => {
		const raw = line.highlights && line.highlights.length > 0 ? line.highlights : line.highlight ? [line.highlight] : []
		return raw.filter((r) => r.length > 0 && r.start >= 0 && r.start + r.length <= text.length)
	}, [line.highlight, line.highlights, text.length])

	const caret = isWriteHead ? (
		<span
			aria-hidden
			className="inline-block font-bold text-lumi dark:text-lumi-cyan animate-pulse motion-reduce:animate-none"
			data-testid="streaming-caret">
			▌
		</span>
	) : null

	if (ranges.length === 0) {
		return (
			<>
				{text}
				{caret}
			</>
		)
	}

	const highlightClass =
		line.kind === "del"
			? "bg-red-500/25 text-red-950 dark:text-red-100 font-semibold rounded-[2px] px-[1px]"
			: "bg-emerald-500/25 text-emerald-950 dark:text-emerald-100 font-semibold rounded-[2px] px-[1px]"

	const segments: React.ReactNode[] = []
	let cursor = 0
	for (let idx = 0; idx < ranges.length; idx++) {
		const range = ranges[idx]!
		if (range.start > cursor) {
			segments.push(<span key={`t-${idx}`}>{text.slice(cursor, range.start)}</span>)
		}
		segments.push(
			<span className={highlightClass} data-testid={`intraline-${line.kind}`} key={`h-${idx}`}>
				{text.slice(range.start, range.start + range.length)}
			</span>,
		)
		cursor = range.start + range.length
	}
	if (cursor < text.length) {
		segments.push(<span key="tail">{text.slice(cursor)}</span>)
	}

	return (
		<>
			{segments}
			{caret}
		</>
	)
})

HighlightedDiffText.displayName = "HighlightedDiffText"

const ChangeProportionBar = memo<{ added: number; removed: number }>(({ added, removed }) => {
	const total = added + removed
	if (total <= 0) return null
	const addPct = Math.round((added / total) * 100)
	const delPct = 100 - addPct
	return (
		<span
			aria-hidden
			className="inline-flex h-1.5 w-7 overflow-hidden rounded-full bg-foreground/10 shrink-0"
			data-testid="streaming-diff-ratio">
			{addPct > 0 && <span className="h-full bg-emerald-400/85" style={{ width: `${addPct}%` }} />}
			{delPct > 0 && <span className="h-full bg-red-400/85" style={{ width: `${delPct}%` }} />}
		</span>
	)
})

ChangeProportionBar.displayName = "ChangeProportionBar"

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
		onQuoteLine,
	}) => {
		const [expanded, setExpanded] = useState(defaultExpanded)
		const [changesOnly, setChangesOnly] = useState(false)
		const [wrapLines, setWrapLines] = useState(false)
		const [copied, setCopied] = useState(false)
		const [holdingSelection, setHoldingSelection] = useState(false)
		const [followingOutput, setFollowingOutput] = useState(true)
		const [activeHunkIdx, setActiveHunkIdx] = useState(0)
		const scrollRef = useRef<HTMLDivElement>(null)
		const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

		const summary = useMemo(() => parseDiffSummary(diffText), [diffText])
		const addedCount = linesAdded ?? summary.added
		const removedCount = linesRemoved ?? summary.removed
		const displayPath = filePath || summary.files[0] || "Workspace edit"
		const isMultiFile = summary.files.length > 1
		const shouldAnimate = isLive && !(reduceMotion ?? prefersReducedMotion())

		// Parse full diff ONCE per diffText update — zero re-parsing or LCS recomputation on animation frames
		const fullParsedLines = useMemo<ParsedUnifiedDiffLine[]>(
			() =>
				previewKind === "diff"
					? parseUnifiedDiffLines(diffText)
					: diffText.split("\n").map((raw, idx) => ({
							kind: "context" as const,
							raw,
							text: raw,
							newLine: idx + 1,
						})),
			[diffText, previewKind],
		)

		const compressedFull = useMemo(
			() =>
				previewKind === "diff"
					? compressParsedDiffLines(fullParsedLines, BRIEF_MAX_CHANGED_LINES, 1)
					: { lines: fullParsedLines, omittedLines: 0, totalChangedLines: 0 },
			[fullParsedLines, previewKind],
		)

		const hasContextLines = useMemo(
			() => previewKind === "diff" && fullParsedLines.some((line) => line.kind === "context"),
			[fullParsedLines, previewKind],
		)

		const targetLines = useMemo(() => {
			const base = previewKind === "diff" && !expanded ? compressedFull.lines : fullParsedLines
			if (previewKind !== "diff") return base
			return base.filter((line) => {
				if (expanded && changesOnly && line.kind === "context") return false
				if (line.kind !== "meta") return true
				return isMultiFile && Boolean(line.fileHeaderPath) && line.raw.startsWith("+++ ")
			})
		}, [changesOnly, compressedFull.lines, expanded, fullParsedLines, isMultiFile, previewKind])

		const targetRevealText = useMemo(
			() =>
				targetLines
					.filter((l) => l.kind === "add" || l.kind === "del" || l.kind === "context")
					.map((l) => l.text)
					.join("\n"),
			[targetLines],
		)
		const totalRevealChars = targetRevealText.length

		const [revealedLen, setRevealedLen] = useState<number>(() => {
			if (!shouldAnimate) return totalRevealChars
			const prev = streamingDiffRevealTracker.get(rowId) ?? 0
			return Math.max(0, Math.min(prev, totalRevealChars))
		})

		// Frame-paced token-boundary progressive reveal on pre-parsed lines (zero re-parsing per frame)
		useEffect(() => {
			if (!shouldAnimate) {
				setRevealedLen(totalRevealChars)
				streamingDiffRevealTracker.record(rowId, totalRevealChars)
				return
			}
			if (holdingSelection || !followingOutput) {
				return
			}
			const prev = streamingDiffRevealTracker.get(rowId) ?? 0
			let current = Math.max(0, Math.min(prev, totalRevealChars))
			if (current >= totalRevealChars) {
				setRevealedLen(totalRevealChars)
				return
			}

			const stepOnce = () => {
				current = nextTokenBoundary(targetRevealText, current, totalRevealChars - current)
				streamingDiffRevealTracker.record(rowId, current)
				setRevealedLen(current)
				return current < totalRevealChars
			}

			if (!stepOnce()) return

			if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
				const timer = setInterval(() => {
					if (!stepOnce()) clearInterval(timer)
				}, REVEAL_STEP_INTERVAL_MS)
				return () => clearInterval(timer)
			}

			let rafId = 0
			let lastTick = performance.now()
			const tick = (now: number) => {
				const elapsed = now - lastTick
				if (elapsed >= REVEAL_STEP_INTERVAL_MS) {
					const steps = Math.min(4, Math.max(1, Math.floor(elapsed / REVEAL_STEP_INTERVAL_MS)))
					lastTick = now
					for (let s = 0; s < steps; s++) {
						if (!stepOnce()) return
					}
				}
				rafId = window.requestAnimationFrame(tick)
			}
			rafId = window.requestAnimationFrame(tick)
			return () => window.cancelAnimationFrame(rafId)
		}, [followingOutput, holdingSelection, rowId, shouldAnimate, targetRevealText, totalRevealChars])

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

		const hasMoreToReveal = shouldAnimate && revealedLen < totalRevealChars
		const displayedLines = useMemo(
			() => (hasMoreToReveal ? sliceParsedDiffLines(targetLines, revealedLen) : targetLines),
			[hasMoreToReveal, revealedLen, targetLines],
		)

		const hasLineNumbers = useMemo(
			() => displayedLines.some((line) => line.oldLine !== undefined || line.newLine !== undefined),
			[displayedLines],
		)

		const hunkPositions = useMemo(() => {
			const positions: number[] = []
			for (let idx = 0; idx < displayedLines.length; idx++) {
				if (displayedLines[idx]!.kind === "hunk") positions.push(idx)
			}
			return positions
		}, [displayedLines])

		const totalHunkCount = useMemo(
			() => fullParsedLines.filter((l) => l.kind === "hunk").length,
			[fullParsedLines],
		)

		const lastCodeLineIndex = useMemo(() => {
			for (let idx = displayedLines.length - 1; idx >= 0; idx--) {
				const kind = displayedLines[idx]!.kind
				if (kind === "add" || kind === "del" || kind === "context") {
					return idx
				}
			}
			return -1
		}, [displayedLines])

		const handleJumpHunk = useCallback(
			(delta: -1 | 1) => {
				if (totalHunkCount < 2) return
				if (!expanded) {
					setExpanded(true)
				}
				setActiveHunkIdx((prev) => {
					const next = (prev + delta + totalHunkCount) % totalHunkCount
					requestAnimationFrame(() => {
						const container = scrollRef.current
						const targetEl = container?.querySelector(`[data-hunk-idx="${next}"]`) as HTMLElement | null
						if (targetEl && typeof targetEl.scrollIntoView === "function") {
							targetEl.scrollIntoView({ block: "nearest", behavior: "smooth" })
						}
					})
					return next
				})
				if (isLive) {
					setFollowingOutput(false)
					onInspect?.()
				}
			},
			[expanded, isLive, onInspect, totalHunkCount],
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
			const textToCopy = holdingSelection ? targetRevealText.slice(0, revealedLen) : diffText
			if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
				void navigator.clipboard.writeText(textToCopy).catch(() => undefined)
			}
			setCopied(true)
			if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
			copyTimerRef.current = setTimeout(() => setCopied(false), 1500)
		}, [diffText, holdingSelection, onInspect, revealedLen, targetRevealText])

		const handleOpenFile = useCallback(
			(target?: string, lineNumber?: number) => {
				const pathToOpen = target || displayPath
				if (!pathToOpen || pathToOpen === "Workspace edit") return
				const value = lineNumber && lineNumber > 0 ? `${pathToOpen}:${lineNumber}` : pathToOpen
				FileServiceClient.openFileRelativePath(StringRequest.create({ value })).catch(() => undefined)
			},
			[displayPath],
		)

		const handleQuoteDiffLine = useCallback(
			(line: ParsedUnifiedDiffLine) => {
				if (!onQuoteLine) return
				const targetPath = line.filePath || displayPath
				const lineNum = line.newLine ?? line.oldLine
				const loc = lineNum !== undefined ? `${targetPath}:${lineNum}` : targetPath
				const prefix = line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "
				onQuoteLine(`${loc} | ${prefix}${line.text}`)
				onInspect?.()
			},
			[displayPath, onInspect, onQuoteLine],
		)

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
		const safeActiveHunk = totalHunkCount > 0 ? (activeHunkIdx % totalHunkCount) + 1 : 0

		let renderedHunkCounter = 0

		return (
			<div
				className={cn(
					"rounded-md border overflow-hidden bg-code/95 text-xs transition-colors duration-200",
					isLive ? "border-lumi-cyan/50 shadow-[0_0_0_1px_rgba(107,181,201,0.12)]" : "border-editor-group-border",
				)}
				data-testid="streaming-diff-card">
				<div
					className={cn(
						"flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-border/25",
						isLive ? "bg-lumi-cyan/[0.06]" : "bg-background/45",
					)}>
					<div className="flex items-center gap-1.5 min-w-0">
						{isLive && (
							<span
								aria-label="Live streaming"
								className="inline-block size-2 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none shrink-0"
								data-testid="streaming-diff-live-dot"
							/>
						)}
						<span
							className={cn(
								"text-[10px] font-semibold tracking-wide shrink-0",
								isLive ? "text-lumi dark:text-lumi-cyan" : "text-muted-foreground",
							)}
							data-testid="streaming-diff-badge">
							{statusBadge}
						</span>
						{displayPath && (
							<button
								className="truncate bg-transparent border-0 p-0 text-[11px] font-medium text-foreground/90 hover:underline cursor-pointer"
								data-testid="streaming-diff-filepath"
								onClick={() => handleOpenFile(displayPath)}
								title={`Open ${displayPath}`}
								type="button">
								{displayPath}
							</button>
						)}
						{isMultiFile && (
							<span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">
								+{summary.files.length - 1} files
							</span>
						)}
						{previewKind === "diff" && (addedCount > 0 || removedCount > 0) && (
							<span
								className="inline-flex items-center gap-1.5 font-mono text-[10px] tabular-nums shrink-0"
								data-testid="streaming-diff-stats">
								{addedCount > 0 && (
									<span className="text-emerald-700 dark:text-emerald-400 font-semibold">+{addedCount}</span>
								)}
								{removedCount > 0 && (
									<span className="text-red-700 dark:text-red-400 font-semibold">-{removedCount}</span>
								)}
								<ChangeProportionBar added={addedCount} removed={removedCount} />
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
								onClick={handleFollowResume}
								type="button">
								Follow output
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
									onClick={() => handleJumpHunk(-1)}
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
									onClick={() => handleJumpHunk(1)}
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
								onClick={() => setChangesOnly((prev) => !prev)}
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
							onClick={() => setWrapLines((prev) => !prev)}
							title={wrapLines ? "Disable line wrap" : "Wrap long lines"}
							type="button">
							<WrapText className="size-2.5" />
						</button>
						{previewKind === "diff" && compressedFull.omittedLines > 0 && (
							<button
								className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
								data-testid="streaming-diff-toggle-btn"
								onClick={() => setExpanded((prev) => !prev)}
								type="button">
								{expanded ? <Minimize2 className="size-2.5" /> : <Maximize2 className="size-2.5" />}
								<span>{expanded ? "Brief" : `Full (+${compressedFull.omittedLines})`}</span>
							</button>
						)}
						<button
							className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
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
								className="rounded p-0.5 bg-transparent border-0 text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
								onClick={() => handleOpenFile(displayPath)}
								title="Open file in editor"
								type="button">
								<SquareArrowOutUpRightIcon className="size-3" />
							</button>
						)}
					</div>
				</div>

				{hasMoreToReveal && totalRevealChars > 0 && (
					<div aria-hidden className="h-[1.5px] w-full bg-border/20 overflow-hidden motion-reduce:hidden">
						<div
							className="h-full w-full bg-lumi dark:bg-lumi-cyan origin-left transition-transform duration-75"
							data-testid="streaming-diff-progress"
							style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, revealedLen / totalRevealChars))})` }}
						/>
					</div>
				)}

				<div
					className="max-h-72 overflow-y-auto overflow-x-auto font-mono text-[11px] leading-relaxed py-1"
					data-testid="streaming-diff-body"
					onMouseUp={handleSelectionChange}
					onScroll={handleScroll}
					ref={scrollRef}>
					{displayedLines.map((line, index) => {
						const isWriteHead = Boolean(
							isLive && index === lastCodeLineIndex && (hasMoreToReveal || totalRevealChars > 0),
						)

						if (line.kind === "meta" && line.fileHeaderPath) {
							return (
								<div
									className="flex items-center justify-between gap-2 px-2.5 py-1 mt-1 first:mt-0 bg-foreground/[0.04] border-y border-border/20 text-[10px] font-sans"
									data-testid="streaming-diff-file-divider"
									key={`file-${index}-${line.fileHeaderPath}`}>
									<button
										className="truncate bg-transparent border-0 p-0 font-medium text-foreground/85 hover:underline cursor-pointer"
										onClick={() => handleOpenFile(line.fileHeaderPath)}
										title={`Open ${line.fileHeaderPath}`}
										type="button">
										{line.fileHeaderPath}
									</button>
								</div>
							)
						}

						if (line.kind === "hunk") {
							const hunkOrder = line.hunkInfo?.hunkIndex ?? renderedHunkCounter
							renderedHunkCounter += 1
							const { rangeLabel, symbol } = formatHunkRange(line)
							const isCurrentHunk = hunkPositions.length >= 2 && hunkOrder === activeHunkIdx % totalHunkCount
							const hunkAdded = line.hunkInfo?.added ?? 0
							const hunkRemoved = line.hunkInfo?.removed ?? 0
							return (
								<div
									className={cn(
										"flex items-center justify-between gap-2 px-2.5 py-0.5 mt-0.5 first:mt-0 text-foreground/85 dark:text-lumi-lavender/95 text-[10px] border-y border-border/15 select-none transition-colors",
										isCurrentHunk ? "bg-lumi/[0.16] dark:bg-lumi-cyan/[0.14]" : "bg-lumi/[0.08]",
									)}
									data-hunk-idx={hunkOrder}
									data-testid="streaming-diff-hunk"
									key={`hunk-${index}`}>
									<div className="flex items-center gap-2 min-w-0">
										<span className="font-mono font-semibold tabular-nums text-lumi dark:text-lumi-cyan shrink-0">
											{rangeLabel}
										</span>
										{symbol && <span className="truncate font-mono opacity-85">{symbol}</span>}
									</div>
									{(hunkAdded > 0 || hunkRemoved > 0) && (
										<span
											className="inline-flex items-center gap-1 font-mono text-[9px] tabular-nums shrink-0"
											data-testid="streaming-diff-hunk-stats">
											{hunkAdded > 0 && (
												<span className="text-emerald-700 dark:text-emerald-400">+{hunkAdded}</span>
											)}
											{hunkRemoved > 0 && (
												<span className="text-red-700 dark:text-red-400">-{hunkRemoved}</span>
											)}
										</span>
									)}
								</div>
							)
						}

						if (line.kind === "omitted") {
							return (
								<button
									className="w-full text-left flex items-center gap-2 px-2.5 py-1 bg-foreground/[0.04] hover:bg-foreground/[0.08] text-muted-foreground hover:text-foreground italic text-[10px] font-sans border-0 border-t border-border/15 cursor-pointer transition-colors"
									data-testid="streaming-diff-omitted"
									key={`omitted-${index}`}
									onClick={() => setExpanded(true)}
									type="button">
									<span>{line.text}</span>
								</button>
							)
						}

						const lineNumDisplay = line.kind === "del" ? line.oldLine : (line.newLine ?? line.oldLine)
						const canQuote = Boolean(onQuoteLine && (line.kind === "add" || line.kind === "del" || line.kind === "context"))

						return (
							<div
								className={cn(
									"group/line flex items-stretch px-1.5 py-0.5 transition-colors duration-150",
									wrapLines ? "whitespace-pre-wrap break-words" : "whitespace-pre",
									line.kind === "add" && "bg-emerald-500/[0.11] text-emerald-900 dark:text-emerald-200",
									line.kind === "del" && "bg-red-500/[0.11] text-red-900 dark:text-red-200",
									line.kind === "context" && "text-foreground/80",
									isWriteHead && "bg-lumi-cyan/[0.14]",
								)}
								key={`${index}-${line.kind}`}>
								{hasLineNumbers &&
									(lineNumDisplay !== undefined && (line.filePath || displayPath) !== "Workspace edit" ? (
										<button
											className={cn(
												"w-8 pr-2 text-right select-none shrink-0 tabular-nums text-[10px] bg-transparent border-0 p-0 hover:underline cursor-pointer",
												line.kind === "add" && "text-emerald-700/75 dark:text-emerald-400/70 hover:text-emerald-600 dark:hover:text-emerald-300",
												line.kind === "del" && "text-red-700/75 dark:text-red-400/70 hover:text-red-600 dark:hover:text-red-300",
												line.kind === "context" && "text-muted-foreground/55 hover:text-foreground",
											)}
											data-testid="streaming-diff-linenum"
											onClick={() => handleOpenFile(line.filePath || displayPath, lineNumDisplay)}
											title={`Jump to ${line.filePath || displayPath}:${lineNumDisplay}`}
											type="button">
											{lineNumDisplay}
										</button>
									) : (
										<span
											aria-hidden
											className={cn(
												"w-8 pr-2 text-right select-none shrink-0 tabular-nums text-[10px]",
												line.kind === "add" && "text-emerald-700/70 dark:text-emerald-400/65",
												line.kind === "del" && "text-red-700/70 dark:text-red-400/65",
												line.kind === "context" && "text-muted-foreground/55",
											)}
											data-testid="streaming-diff-linenum">
											{lineNumDisplay ?? ""}
										</span>
									))}
								{previewKind === "diff" && (line.kind === "add" || line.kind === "del" || line.kind === "context") && (
									<span
										aria-hidden
										className={cn(
											"w-4 shrink-0 select-none text-center font-bold",
											line.kind === "add" && "text-emerald-700 dark:text-emerald-400",
											line.kind === "del" && "text-red-700 dark:text-red-400",
											line.kind === "context" && "text-muted-foreground/45",
										)}>
										{line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}
									</span>
								)}
								<span className="flex-1 min-w-0 pr-2">
									<HighlightedDiffText isWriteHead={isWriteHead} line={line} />
								</span>
								{canQuote && (
									<button
										aria-label={`Comment on line ${lineNumDisplay ?? index + 1}`}
										className="opacity-0 group-hover/line:opacity-100 focus-visible:opacity-100 shrink-0 inline-flex items-center gap-0.5 rounded px-1 py-0 bg-background/85 border border-border/40 text-[9px] font-sans text-muted-foreground hover:text-foreground cursor-pointer transition-opacity"
										data-testid="streaming-diff-quote-line-btn"
										onClick={() => handleQuoteDiffLine(line)}
										title="Reference this line in your message to steer LUMI"
										type="button">
										<MessageSquarePlus aria-hidden className="size-2.5" />
										<span>Steer</span>
									</button>
								)}
							</div>
						)
					})}
				</div>
			</div>
		)
	},
)

StreamingDiffCard.displayName = "StreamingDiffCard"
