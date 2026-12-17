/** [LAYER: UI] */
import { StringRequest } from "@shared/proto/dietcode/common"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { FileServiceClient } from "@/services/grpc-client"
import { summarizeDiffIntent } from "@/utils/diffIntentSummary"
import { prefersReducedMotion } from "@/utils/motion"
import {
	compressParsedDiffLines,
	type ParsedUnifiedDiffLine,
	parseDiffSummary,
	parseUnifiedDiffLines,
	sliceParsedDiffLines,
} from "@/utils/streamingDiff"
import { StreamingDiffHeader } from "./StreamingDiffHeader"
import {
	DiffNarrativeBanner,
	extractConciseSymbolName,
	type FileDiffPillStat,
	MultiFileJumpBar,
	QueuedDiffPreview,
	StreamingDiffHunkRow,
	StreamingDiffLineRow,
	type TouchedSymbolItem,
	TouchedSymbolsBar,
} from "./StreamingDiffRows"
import { useBufferedDiffPlayback } from "./useBufferedDiffPlayback"

interface StreamingDiffCardProps {
	rowId: string
	diffText: string
	filePath?: string
	activityMessage?: string
	isNewFile?: boolean
	isLive?: boolean
	isFreshArrival?: boolean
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

export const StreamingDiffCard = memo<StreamingDiffCardProps>(
	({
		rowId,
		diffText,
		filePath,
		activityMessage,
		isNewFile = false,
		isLive = false,
		isFreshArrival = false,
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
		const [collapsedHunks, setCollapsedHunks] = useState<Record<number, boolean>>({})
		const scrollRef = useRef<HTMLDivElement>(null)
		const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

		const summary = useMemo(() => parseDiffSummary(diffText), [diffText])
		const totalAddedCount = linesAdded ?? summary.added
		const totalRemovedCount = linesRemoved ?? summary.removed
		const displayPath = filePath || summary.files[0] || "Workspace edit"
		const isMultiFile = summary.files.length > 1
		const effectiveReduceMotion = reduceMotion ?? prefersReducedMotion()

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

		const filePillStats = useMemo<FileDiffPillStat[]>(() => {
			if (!isMultiFile || previewKind !== "diff") return []
			const statsByFile = new Map<string, FileDiffPillStat>()
			for (const f of summary.files) {
				statsByFile.set(f, { filePath: f, added: 0, removed: 0 })
			}
			for (const line of fullParsedLines) {
				if (!line.filePath) continue
				const bucket = statsByFile.get(line.filePath)
				if (!bucket) continue
				if (line.kind === "add") bucket.added += 1
				else if (line.kind === "del") bucket.removed += 1
			}
			return Array.from(statsByFile.values())
		}, [fullParsedLines, isMultiFile, previewKind, summary.files])

		const touchedSymbols = useMemo<TouchedSymbolItem[]>(() => {
			if (previewKind !== "diff") return []
			const seen = new Set<string>()
			const out: TouchedSymbolItem[] = []
			for (const line of fullParsedLines) {
				if (line.kind !== "hunk" || !line.hunkInfo?.symbol) continue
				const label = extractConciseSymbolName(line.hunkInfo.symbol)
				if (!label || seen.has(`${label}:${line.hunkInfo.hunkIndex}`)) continue
				seen.add(`${label}:${line.hunkInfo.hunkIndex}`)
				out.push({
					label,
					hunkIndex: line.hunkInfo.hunkIndex,
					added: line.hunkInfo.added,
					removed: line.hunkInfo.removed,
				})
				if (out.length >= 6) break
			}
			return out
		}, [fullParsedLines, previewKind])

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

		const intentSummary = useMemo(
			() =>
				previewKind === "diff"
					? summarizeDiffIntent(fullParsedLines, {
							filePath: displayPath,
							files: summary.files,
							isNewFile,
							totalAdded: totalAddedCount,
							totalRemoved: totalRemovedCount,
						})
					: null,
			[displayPath, fullParsedLines, isNewFile, previewKind, summary.files, totalAddedCount, totalRemovedCount],
		)

		const {
			revealedLen,
			isAnimating,
			isBufferedReplay,
			isQueued,
			queueTotal,
			batchPosition,
			batchTotal,
			justSettled,
			progressPct,
			skipPlayback,
			skipAllPlayback,
			playNow,
			replayPlayback,
		} = useBufferedDiffPlayback({
			rowId,
			targetRevealText,
			isLive,
			isFreshArrival,
			reduceMotion: effectiveReduceMotion,
			paused: holdingSelection || !followingOutput,
			label: displayPath,
			addedCount: totalAddedCount,
			removedCount: totalRemovedCount,
		})

		const isActiveStream = (isLive || isAnimating) && !isQueued

		useEffect(() => {
			const el = scrollRef.current
			if (!el || !isActiveStream || !followingOutput || holdingSelection) return
			el.scrollTop = el.scrollHeight
		}, [followingOutput, holdingSelection, isActiveStream, revealedLen])

		useEffect(() => {
			return () => {
				if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
			}
		}, [])

		const displayedLines = useMemo(
			() => (isAnimating ? sliceParsedDiffLines(targetLines, revealedLen) : targetLines),
			[isAnimating, revealedLen, targetLines],
		)

		// Live ticking +/- counters while buffered playback streams lines in
		const { visibleAdded, visibleRemoved } = useMemo(() => {
			if (!isAnimating || previewKind !== "diff") {
				return { visibleAdded: totalAddedCount, visibleRemoved: totalRemovedCount }
			}
			let added = 0
			let removed = 0
			for (const line of displayedLines) {
				if (line.kind === "add") added += 1
				else if (line.kind === "del") removed += 1
			}
			return { visibleAdded: added, visibleRemoved: removed }
		}, [displayedLines, isAnimating, previewKind, totalAddedCount, totalRemovedCount])

		const hasLineNumbers = useMemo(
			() => displayedLines.some((line) => line.oldLine !== undefined || line.newLine !== undefined),
			[displayedLines],
		)

		const totalHunkCount = useMemo(() => fullParsedLines.filter((l) => l.kind === "hunk").length, [fullParsedLines])

		const hunkLineCounts = useMemo(() => {
			const counts = new Map<number, number>()
			let currentHunk = -1
			let order = 0
			for (const line of displayedLines) {
				if (line.kind === "hunk") {
					currentHunk = line.hunkInfo?.hunkIndex ?? order
					order += 1
					counts.set(currentHunk, 0)
				} else if (line.kind === "meta" || line.kind === "omitted") {
					currentHunk = -1
				} else if (currentHunk !== -1) {
					counts.set(currentHunk, (counts.get(currentHunk) ?? 0) + 1)
				}
			}
			return counts
		}, [displayedLines])

		const lastCodeLineIndex = useMemo(() => {
			for (let idx = displayedLines.length - 1; idx >= 0; idx--) {
				const kind = displayedLines[idx]!.kind
				if (kind === "add" || kind === "del" || kind === "context") {
					return idx
				}
			}
			return -1
		}, [displayedLines])

		const handleToggleHunkCollapse = useCallback((hunkOrder: number) => {
			setCollapsedHunks((prev) => ({ ...prev, [hunkOrder]: !prev[hunkOrder] }))
		}, [])

		const handleJumpToHunkIndex = useCallback(
			(targetIdx: number) => {
				if (!expanded) {
					setExpanded(true)
				}
				setActiveHunkIdx(targetIdx)
				setCollapsedHunks((folded) => (folded[targetIdx] ? { ...folded, [targetIdx]: false } : folded))
				requestAnimationFrame(() => {
					const container = scrollRef.current
					const targetEl = container?.querySelector(`[data-hunk-idx="${targetIdx}"]`) as HTMLElement | null
					if (targetEl && typeof targetEl.scrollIntoView === "function") {
						targetEl.scrollIntoView({ block: "nearest", behavior: "smooth" })
					}
				})
				if (isActiveStream) {
					setFollowingOutput(false)
					onInspect?.()
				}
			},
			[expanded, isActiveStream, onInspect],
		)

		const handleJumpHunk = useCallback(
			(delta: -1 | 1) => {
				if (totalHunkCount < 2) return
				const next = (activeHunkIdx + delta + totalHunkCount) % totalHunkCount
				handleJumpToHunkIndex(next)
			},
			[activeHunkIdx, handleJumpToHunkIndex, totalHunkCount],
		)

		const handleJumpToFile = useCallback(
			(targetFile: string) => {
				if (!expanded) {
					setExpanded(true)
				}
				requestAnimationFrame(() => {
					const container = scrollRef.current
					const dividers = container?.querySelectorAll("[data-file-divider]")
					if (!dividers) return
					for (const node of Array.from(dividers)) {
						if (node.getAttribute("data-file-divider") === targetFile) {
							if (typeof (node as HTMLElement).scrollIntoView === "function") {
								;(node as HTMLElement).scrollIntoView({ block: "nearest", behavior: "smooth" })
							}
							break
						}
					}
				})
				if (isActiveStream) {
					setFollowingOutput(false)
					onInspect?.()
				}
			},
			[expanded, isActiveStream, onInspect],
		)

		const handleScroll = useCallback(() => {
			const el = scrollRef.current
			if (!el || !isActiveStream) return
			const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 10
			if (!atEnd && followingOutput) {
				setFollowingOutput(false)
				onInspect?.()
			} else if (atEnd && !followingOutput && !holdingSelection) {
				setFollowingOutput(true)
			}
		}, [followingOutput, holdingSelection, isActiveStream, onInspect])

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

		const handleReplay = useCallback(() => {
			setHoldingSelection(false)
			setFollowingOutput(true)
			replayPlayback()
		}, [replayPlayback])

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

		const handleQuoteHunk = useCallback(
			(snippet: string) => {
				if (!onQuoteLine) return
				onQuoteLine(snippet)
				onInspect?.()
			},
			[onInspect, onQuoteLine],
		)

		const statusBadge = isQueued
			? batchTotal > 1
				? `QUEUED · #${batchPosition} OF ${batchTotal}`
				: "QUEUED"
			: holdingSelection
				? "SELECTION HELD"
				: !followingOutput && isActiveStream
					? "READING EARLIER OUTPUT"
					: isLive
						? previewKind === "diff"
							? "LIVE STREAMING DIFF"
							: previewKind === "draft"
								? "LIVE PROVIDER DRAFT"
								: "LIVE STREAMING CODE"
						: isBufferedReplay
							? batchTotal > 1
								? `STREAMING ${batchPosition} OF ${batchTotal}`
								: previewKind === "diff"
									? "STREAMING CHANGES"
									: "STREAMING PREVIEW"
							: previewKind === "diff"
								? expanded
									? "FULL DIFF"
									: "BRIEF DIFF"
								: previewKind === "draft"
									? "PROVIDER DRAFT"
									: "CODE PREVIEW"

		const showFollowBtn = isActiveStream && (holdingSelection || !followingOutput)
		const safeActiveHunk = totalHunkCount > 0 ? (activeHunkIdx % totalHunkCount) + 1 : 0

		let renderedHunkCounter = 0
		let currentRenderHunk = -1

		return (
			<div
				className={cn(
					"rounded-md border overflow-hidden bg-code/95 text-xs transition-colors duration-200",
					isActiveStream
						? "border-lumi-cyan/50 shadow-[0_0_0_1px_rgba(107,181,201,0.12)]"
						: justSettled
							? "border-emerald-500/45 lumi-card-settle"
							: "border-editor-group-border",
				)}
				data-animating={isAnimating ? "true" : undefined}
				data-queued={isQueued ? "true" : undefined}
				data-settled={justSettled ? "true" : undefined}
				data-testid="streaming-diff-card">
				<StreamingDiffHeader
					changesOnly={changesOnly}
					copied={copied}
					displayPath={displayPath}
					effectiveReduceMotion={effectiveReduceMotion}
					expanded={expanded}
					extraFileCount={summary.files.length - 1}
					hasContextLines={hasContextLines}
					holdingSelection={holdingSelection}
					isActiveStream={isActiveStream}
					isAnimating={isAnimating}
					isBufferedReplay={isBufferedReplay}
					isDraftStream={isDraftStream}
					isLive={isLive}
					isMultiFile={isMultiFile}
					isQueued={isQueued}
					justSettled={justSettled}
					limited={limited}
					omittedLines={compressedFull.omittedLines}
					onCopy={handleCopy}
					onFollowResume={handleFollowResume}
					onJumpHunk={handleJumpHunk}
					onOpenFile={handleOpenFile}
					onReplay={handleReplay}
					onSkip={skipPlayback}
					onSkipAll={skipAllPlayback}
					onToggleChangesOnly={() => setChangesOnly((prev) => !prev)}
					onToggleExpanded={() => setExpanded((prev) => !prev)}
					onToggleWrap={() => setWrapLines((prev) => !prev)}
					previewKind={previewKind}
					progressPct={progressPct}
					queueTotal={queueTotal}
					safeActiveHunk={safeActiveHunk}
					showFollowBtn={showFollowBtn}
					statusBadge={statusBadge}
					totalAddedCount={totalAddedCount}
					totalHunkCount={totalHunkCount}
					totalRemovedCount={totalRemovedCount}
					totalRevealChars={totalRevealChars}
					visibleAdded={visibleAdded}
					visibleRemoved={visibleRemoved}
					wrapLines={wrapLines}
				/>

				{intentSummary && (
					<DiffNarrativeBanner activityMessage={activityMessage} intent={intentSummary} isActive={isActiveStream} />
				)}
				<MultiFileJumpBar files={filePillStats} onJumpFile={handleJumpToFile} />
				<TouchedSymbolsBar onJumpHunkIndex={handleJumpToHunkIndex} symbols={touchedSymbols} />

				{isActiveStream &&
					(isAnimating && totalRevealChars > 0 ? (
						<div aria-hidden className="h-[1.5px] w-full bg-border/20 overflow-hidden motion-reduce:hidden">
							<div
								className="h-full w-full bg-lumi dark:bg-lumi-cyan origin-left transition-transform duration-75"
								data-testid="streaming-diff-progress"
								style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, revealedLen / totalRevealChars))})` }}
							/>
						</div>
					) : (
						<div aria-hidden className="lumi-stream-bar" data-testid="streaming-diff-stream-bar" />
					))}

				{isQueued ? (
					<QueuedDiffPreview
						batchPosition={batchPosition}
						batchTotal={batchTotal}
						onPlayNow={playNow}
						onSkipAll={skipAllPlayback}
					/>
				) : (
					<div
						className="lumi-thin-scroll max-h-72 overflow-y-auto overflow-x-auto font-mono text-[11px] leading-relaxed py-1 lumi-phase-enter"
						data-testid="streaming-diff-body"
						onMouseUp={handleSelectionChange}
						onScroll={handleScroll}
						ref={scrollRef}>
					{displayedLines.map((line, index) => {
						if (line.kind === "meta" && line.fileHeaderPath) {
							currentRenderHunk = -1
							return (
								<div
									className="flex items-center justify-between gap-2 px-2.5 py-1 mt-1 first:mt-0 bg-foreground/[0.04] border-y border-border/20 text-[10px] font-sans"
									data-file-divider={line.fileHeaderPath}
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
							currentRenderHunk = hunkOrder
							const isCollapsed = Boolean(collapsedHunks[hunkOrder])
							return (
								<StreamingDiffHunkRow
									displayPath={displayPath}
									hiddenLineCount={hunkLineCounts.get(hunkOrder) ?? 0}
									hunkOrder={hunkOrder}
									isCollapsed={isCollapsed}
									isCurrentHunk={totalHunkCount >= 2 && hunkOrder === activeHunkIdx % totalHunkCount}
									key={`hunk-${index}`}
									line={line}
									onQuoteHunk={onQuoteLine ? handleQuoteHunk : undefined}
									onToggleCollapse={handleToggleHunkCollapse}
								/>
							)
						}

						if (line.kind === "omitted") {
							currentRenderHunk = -1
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

						if (currentRenderHunk !== -1 && collapsedHunks[currentRenderHunk]) {
							return null
						}

						const isWriteHead = Boolean(
							isActiveStream && index === lastCodeLineIndex && (isAnimating || totalRevealChars > 0),
						)

						return (
							<StreamingDiffLineRow
								displayPath={displayPath}
								hasLineNumbers={hasLineNumbers}
								index={index}
								isLive={isActiveStream}
								isWriteHead={isWriteHead}
								key={`${index}-${line.kind}`}
								line={line}
								onOpenFile={handleOpenFile}
								onQuoteLine={onQuoteLine ? handleQuoteDiffLine : undefined}
								previewKind={previewKind}
								wrapLines={wrapLines}
							/>
						)
					})}
					</div>
				)}
			</div>
		)
	},
)

StreamingDiffCard.displayName = "StreamingDiffCard"
