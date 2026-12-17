/** [LAYER: UI] */
import { ChevronRight, Clock, FastForward, MessageSquarePlus, Play } from "lucide-react"
import { memo, useMemo } from "react"
import { cn } from "@/lib/utils"
import type { DiffIntentSummary } from "@/utils/diffIntentSummary"
import type { IntraLineRange } from "@/utils/intraLineDiff"
import type { ParsedUnifiedDiffLine } from "@/utils/streamingDiff"

export interface FileDiffPillStat {
	filePath: string
	added: number
	removed: number
}

export interface TouchedSymbolItem {
	label: string
	hunkIndex: number
	added: number
	removed: number
}

export function extractConciseSymbolName(rawSymbol?: string): string | null {
	if (!rawSymbol) return null
	const trimmed = rawSymbol.trim()
	if (!trimmed) return null
	const fnMatch = /(?:function|fn|def|func|class|interface|type|struct|enum|trait|impl)\s+([\w$.]+)/.exec(trimmed)
	if (fnMatch?.[1]) {
		return fnMatch[1]
	}
	const constMatch = /(?:const|let|var)\s+([\w$]+)\s*=/.exec(trimmed)
	if (constMatch?.[1]) {
		return constMatch[1]
	}
	const clean = trimmed.replace(/\s*\{.*$/, "").trim()
	return clean.length > 32 ? `${clean.slice(0, 32)}…` : clean || null
}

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
			? "bg-red-500/25 text-red-950 dark:text-red-100 line-through decoration-red-500/75 font-semibold rounded-[2px] px-[2px]"
			: "bg-emerald-500/25 text-emerald-950 dark:text-emerald-100 ring-1 ring-inset ring-emerald-500/40 font-semibold rounded-[2px] px-[2px]"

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

export const ChangeProportionBar = memo<{ added: number; removed: number }>(({ added, removed }) => {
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

export const MultiFileJumpBar = memo<{
	files: FileDiffPillStat[]
	onJumpFile: (filePath: string) => void
}>(({ files, onJumpFile }) => {
	if (files.length < 2) return null
	return (
		<div
			className="lumi-scroll-chips flex items-center gap-1 px-2.5 py-1 border-b border-border/20 bg-background/30 overflow-x-auto"
			data-testid="streaming-diff-file-pills">
			{files.map((item) => {
				const shortName = item.filePath.split("/").pop() || item.filePath
				return (
					<button
						className="inline-flex items-center gap-1 rounded border border-border/35 bg-background/50 hover:bg-accent/20 px-1.5 py-0.5 text-[10px] text-foreground/85 hover:text-foreground shrink-0 cursor-pointer transition-colors"
						data-testid="streaming-diff-file-pill"
						key={item.filePath}
						onClick={() => onJumpFile(item.filePath)}
						title={`Jump to ${item.filePath}`}
						type="button">
						<span className="font-mono">{shortName}</span>
						{(item.added > 0 || item.removed > 0) && (
							<span className="inline-flex items-center gap-0.5 font-mono text-[9px] tabular-nums">
								{item.added > 0 && <span className="text-emerald-700 dark:text-emerald-400">+{item.added}</span>}
								{item.removed > 0 && <span className="text-red-700 dark:text-red-400">-{item.removed}</span>}
							</span>
						)}
					</button>
				)
			})}
		</div>
	)
})

MultiFileJumpBar.displayName = "MultiFileJumpBar"

export const TouchedSymbolsBar = memo<{
	symbols: TouchedSymbolItem[]
	onJumpHunkIndex: (hunkIndex: number) => void
}>(({ symbols, onJumpHunkIndex }) => {
	if (symbols.length === 0) return null
	return (
		<div
			className="lumi-scroll-chips flex items-center gap-1.5 px-2.5 py-1 border-b border-border/15 bg-background/25 overflow-x-auto text-[10px]"
			data-testid="streaming-diff-symbols-bar">
			<span className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground/75 shrink-0">
				Changed
			</span>
			{symbols.map((sym) => (
				<button
					className="inline-flex items-center gap-1 rounded-full border border-border/35 bg-background/55 hover:border-lumi/45 dark:hover:border-lumi-cyan/45 hover:bg-lumi/[0.08] dark:hover:bg-lumi-cyan/[0.08] px-2 py-0.5 text-[10px] text-foreground/90 shrink-0 cursor-pointer transition-colors"
					data-testid="streaming-diff-symbol-chip"
					key={`${sym.hunkIndex}-${sym.label}`}
					onClick={() => onJumpHunkIndex(sym.hunkIndex)}
					title={`Jump to ${sym.label}`}
					type="button">
					<span className="font-mono font-medium">{sym.label}</span>
					{(sym.added > 0 || sym.removed > 0) && (
						<span className="inline-flex items-center gap-0.5 font-mono text-[9px] tabular-nums">
							{sym.added > 0 && <span className="text-emerald-700 dark:text-emerald-400">+{sym.added}</span>}
							{sym.removed > 0 && <span className="text-red-700 dark:text-red-400">-{sym.removed}</span>}
						</span>
					)}
				</button>
			))}
		</div>
	)
})

TouchedSymbolsBar.displayName = "TouchedSymbolsBar"

export const StreamingDiffHunkRow = memo<{
	line: ParsedUnifiedDiffLine
	hunkOrder: number
	isCurrentHunk: boolean
	isCollapsed: boolean
	hiddenLineCount: number
	displayPath: string
	onToggleCollapse: (hunkOrder: number) => void
	onQuoteHunk?: (snippet: string) => void
}>(({ line, hunkOrder, isCurrentHunk, isCollapsed, hiddenLineCount, displayPath, onToggleCollapse, onQuoteHunk }) => {
	const { rangeLabel, symbol } = formatHunkRange(line)
	const hunkAdded = line.hunkInfo?.added ?? 0
	const hunkRemoved = line.hunkInfo?.removed ?? 0
	const targetPath = line.filePath || displayPath

	return (
		<div
			className={cn(
				"group/hunk flex items-center justify-between gap-2 px-2 py-0.5 mt-0.5 first:mt-0 text-foreground/85 dark:text-lumi-lavender/95 text-[10px] border-y border-border/15 select-none transition-colors",
				isCurrentHunk ? "bg-lumi/[0.16] dark:bg-lumi-cyan/[0.14]" : "bg-lumi/[0.08]",
			)}
			data-hunk-idx={hunkOrder}
			data-testid="streaming-diff-hunk">
			<button
				aria-expanded={!isCollapsed}
				className="flex items-center gap-1.5 min-w-0 flex-1 bg-transparent border-0 p-0 text-left cursor-pointer text-inherit"
				data-testid="streaming-diff-hunk-toggle"
				onClick={() => onToggleCollapse(hunkOrder)}
				title={isCollapsed ? "Expand hunk" : "Collapse hunk"}
				type="button">
				<ChevronRight
					aria-hidden
					className={cn("size-2.5 shrink-0 opacity-75 transition-transform", !isCollapsed && "rotate-90")}
				/>
				<span className="font-mono font-semibold tabular-nums text-lumi dark:text-lumi-cyan shrink-0">{rangeLabel}</span>
				{symbol && <span className="truncate font-mono opacity-85">{symbol}</span>}
				{isCollapsed && hiddenLineCount > 0 && (
					<span className="text-[9px] text-muted-foreground shrink-0 tabular-nums">
						· {hiddenLineCount} {hiddenLineCount === 1 ? "line" : "lines"} folded
					</span>
				)}
			</button>
			<div className="flex items-center gap-1.5 shrink-0">
				{(hunkAdded > 0 || hunkRemoved > 0) && (
					<span
						className="inline-flex items-center gap-1 font-mono text-[9px] tabular-nums shrink-0"
						data-testid="streaming-diff-hunk-stats">
						{hunkAdded > 0 && <span className="text-emerald-700 dark:text-emerald-400">+{hunkAdded}</span>}
						{hunkRemoved > 0 && <span className="text-red-700 dark:text-red-400">-{hunkRemoved}</span>}
					</span>
				)}
				{onQuoteHunk && (
					<button
						aria-label={`Steer on hunk ${rangeLabel}`}
						className="opacity-0 group-hover/hunk:opacity-100 focus-visible:opacity-100 inline-flex items-center gap-0.5 rounded px-1 py-0 bg-background/85 border border-border/40 text-[9px] font-sans text-muted-foreground hover:text-foreground cursor-pointer transition-opacity"
						data-testid="streaming-diff-quote-hunk-btn"
						onClick={() => {
							const startLine = line.hunkInfo?.newStart ?? 1
							const detail = symbol || rangeLabel
							onQuoteHunk(`${targetPath}:${startLine} | ${detail}`)
						}}
						title="Reference this hunk in your message to steer LUMI"
						type="button">
						<MessageSquarePlus aria-hidden className="size-2.5" />
						<span>Steer</span>
					</button>
				)}
			</div>
		</div>
	)
})

StreamingDiffHunkRow.displayName = "StreamingDiffHunkRow"

export const StreamingDiffLineRow = memo<{
	line: ParsedUnifiedDiffLine
	index: number
	previewKind: "diff" | "code" | "draft" | "output" | "command"
	hasLineNumbers: boolean
	wrapLines: boolean
	isLive: boolean
	isWriteHead: boolean
	displayPath: string
	onOpenFile: (target?: string, lineNumber?: number) => void
	onQuoteLine?: (line: ParsedUnifiedDiffLine) => void
}>(({ line, index, previewKind, hasLineNumbers, wrapLines, isLive, isWriteHead, displayPath, onOpenFile, onQuoteLine }) => {
	const lineNumDisplay = line.kind === "del" ? line.oldLine : (line.newLine ?? line.oldLine)
	const targetPath = line.filePath || displayPath
	const canQuote = Boolean(onQuoteLine && (line.kind === "add" || line.kind === "del" || line.kind === "context"))

	return (
		<div
			className={cn(
				"group/line flex items-stretch border-l-2 px-1.5 py-0.5 transition-colors duration-150",
				wrapLines ? "whitespace-pre-wrap break-words" : "whitespace-pre",
				line.kind === "add" && "border-emerald-500/75 bg-emerald-500/[0.11] text-emerald-900 dark:text-emerald-200",
				line.kind === "del" && "border-red-500/75 bg-red-500/[0.11] text-red-900 dark:text-red-200",
				line.kind === "context" && "border-transparent text-foreground/80",
				isLive && line.kind === "add" && "lumi-diff-line-live-add",
				isLive && line.kind === "del" && "lumi-diff-line-live-del",
				isLive && line.kind === "context" && "lumi-diff-line-live-ctx",
				isWriteHead && "border-lumi dark:border-lumi-cyan bg-lumi-cyan/[0.14]",
			)}>
			{hasLineNumbers &&
				(lineNumDisplay !== undefined && targetPath !== "Workspace edit" ? (
					<button
						className={cn(
							"w-9 pr-2 mr-1 text-right select-none shrink-0 tabular-nums text-[10px] bg-transparent border-0 border-r border-border/15 p-0 hover:underline cursor-pointer",
							line.kind === "add" &&
								"text-emerald-700/75 dark:text-emerald-400/70 hover:text-emerald-600 dark:hover:text-emerald-300",
							line.kind === "del" && "text-red-700/75 dark:text-red-400/70 hover:text-red-600 dark:hover:text-red-300",
							line.kind === "context" && "text-muted-foreground/55 hover:text-foreground",
						)}
						data-testid="streaming-diff-linenum"
						onClick={() => onOpenFile(targetPath, lineNumDisplay)}
						title={`Jump to ${targetPath}:${lineNumDisplay}`}
						type="button">
						{lineNumDisplay}
					</button>
				) : (
					<span
						aria-hidden
						className={cn(
							"w-9 pr-2 mr-1 text-right select-none shrink-0 tabular-nums text-[10px] border-r border-border/15",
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
			{canQuote && onQuoteLine && (
				<button
					aria-label={`Comment on line ${lineNumDisplay ?? index + 1}`}
					className="opacity-0 group-hover/line:opacity-100 focus-visible:opacity-100 shrink-0 inline-flex items-center gap-0.5 rounded px-1 py-0 bg-background/85 border border-border/40 text-[9px] font-sans text-muted-foreground hover:text-foreground cursor-pointer transition-opacity"
					data-testid="streaming-diff-quote-line-btn"
					onClick={() => onQuoteLine(line)}
					title="Reference this line in your message to steer LUMI"
					type="button">
					<MessageSquarePlus aria-hidden className="size-2.5" />
					<span>Steer</span>
				</button>
			)}
		</div>
	)
})

StreamingDiffLineRow.displayName = "StreamingDiffLineRow"

const VERB_PILL_CLASSES: Record<DiffIntentSummary["verb"], string> = {
	Created: "bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300",
	Added: "bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300",
	Removed: "bg-red-500/15 border-red-500/35 text-red-700 dark:text-red-300",
	Replaced: "bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300",
	Updated: "bg-lumi/12 dark:bg-lumi-cyan/12 border-lumi/35 dark:border-lumi-cyan/35 text-lumi dark:text-lumi-cyan",
}

export const DiffNarrativeBanner = memo<{
	intent: DiffIntentSummary
	activityMessage?: string
	isActive?: boolean
}>(({ intent, activityMessage, isActive = false }) => {
	const cleanMsg = activityMessage?.trim()
	const primaryText =
		cleanMsg && cleanMsg.length > 0 && cleanMsg.length <= 120 && !cleanMsg.includes("\n") && !cleanMsg.startsWith("@@")
			? cleanMsg
			: intent.headline
	const showSecondary = Boolean(cleanMsg && primaryText === cleanMsg && intent.headline && intent.headline !== cleanMsg)

	return (
		<div
			className={cn(
				"flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-border/20 text-[11px] font-sans transition-colors",
				isActive ? "bg-lumi/[0.04] dark:bg-lumi-cyan/[0.05]" : "bg-background/30",
			)}
			data-testid="streaming-diff-narrative">
			<div className="flex items-center gap-1.5 min-w-0">
				<span
					className={cn(
						"inline-flex items-center rounded border px-1.5 py-0 text-[9px] font-semibold uppercase tracking-wider shrink-0",
						VERB_PILL_CLASSES[intent.verb],
					)}
					data-testid="streaming-diff-verb">
					{intent.verb}
				</span>
				<span className="truncate font-medium text-foreground/90" title={primaryText}>
					{primaryText}
				</span>
				{showSecondary && (
					<span className="hidden sm:inline truncate text-[10px] text-muted-foreground">· {intent.headline}</span>
				)}
			</div>
			<div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
				{intent.lineRangeLabel && <span data-testid="streaming-diff-line-range">{intent.lineRangeLabel}</span>}
				{intent.hunkCount > 1 && (
					<span>
						· {intent.hunkCount} {intent.hunkCount === 1 ? "hunk" : "hunks"}
					</span>
				)}
			</div>
		</div>
	)
})

DiffNarrativeBanner.displayName = "DiffNarrativeBanner"

export const QueuedDiffPreview = memo<{
	batchPosition: number
	batchTotal: number
	onPlayNow: () => void
	onSkipAll: () => void
}>(({ batchPosition, batchTotal, onPlayNow, onSkipAll }) => (
	<div
		className="flex items-center justify-between gap-2 px-2.5 py-2 bg-background/20 text-[11px] font-sans text-muted-foreground"
		data-testid="streaming-diff-queued-preview">
		<div className="flex items-center gap-1.5 min-w-0">
			<Clock aria-hidden className="size-3 shrink-0 text-lumi/80 dark:text-lumi-cyan/80" />
			<span className="truncate">
				Buffered in stream queue{batchTotal > 1 ? ` (#${batchPosition} of ${batchTotal})` : ""} — streams next automatically
			</span>
		</div>
		<div className="flex items-center gap-1 shrink-0">
			<button
				className="inline-flex items-center gap-0.5 rounded border border-lumi/40 dark:border-lumi-cyan/40 bg-lumi/10 dark:bg-lumi-cyan/10 px-1.5 py-0.5 text-[10px] font-medium text-lumi dark:text-lumi-cyan hover:bg-lumi/20 dark:hover:bg-lumi-cyan/20 cursor-pointer transition-colors"
				data-testid="streaming-diff-play-now-btn"
				onClick={onPlayNow}
				title="Stream this diff right now"
				type="button">
				<Play aria-hidden className="size-2.5" />
				<span>Play now</span>
			</button>
			<button
				className="inline-flex items-center gap-0.5 rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer transition-colors"
				data-testid="streaming-diff-skip-all-btn"
				onClick={onSkipAll}
				title="Reveal all buffered diffs immediately"
				type="button">
				<FastForward aria-hidden className="size-2.5" />
				<span>Skip all</span>
			</button>
		</div>
	</div>
))

QueuedDiffPreview.displayName = "QueuedDiffPreview"
