/** [LAYER: UI] */
import { StringRequest } from "@shared/proto/dietcode/common"
import { Check, Copy, FastForward, FilePlus, FileText, FileX, RotateCcw, SquareArrowOutUpRightIcon } from "lucide-react"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { FileServiceClient } from "@/services/grpc-client"
import { computeIntraLineHighlights, type IntraLineRange } from "@/utils/intraLineDiff"
import { prefersReducedMotion } from "@/utils/motion"
import { isUnifiedDiff } from "@/utils/streamingDiff"
import { useBufferedDiffPlayback } from "./useBufferedDiffPlayback"

interface Patch {
	action: string
	path: string
	lines: string[]
	additions: number
	deletions: number
}

// Constants for format markers
const MARKERS = {
	SEARCH_BLOCK: "------- SEARCH",
	SEARCH_SEPARATOR: "=======",
	REPLACE_BLOCK: "+++++++ REPLACE",
	NEW_BEGIN: "*** Begin Patch",
	NEW_END: "*** End Patch",
	FILE_PATTERN: /^\*\*\* (Add|Update|Delete) File: (.+)$/m,
} as const

// Style mappings for actions
const ACTION_STYLES = {
	Add: { icon: FilePlus, iconClass: "text-success" },
	Delete: { icon: FileX, iconClass: "text-error" },
	default: { icon: FileText, iconClass: "text-info" },
} as const

interface DiffEditRowProps {
	patch: string
	path: string
	rowId?: string
	isLoading?: boolean
	isFreshArrival?: boolean
	startLineNumbers?: number[]
}

export const DiffEditRow = memo<DiffEditRowProps>(({ patch, path, rowId, isLoading, isFreshArrival = false, startLineNumbers }) => {
	const { parsedFiles, isStreaming } = useMemo(() => {
		const parsed = parsePatch(patch, path)
		return {
			parsedFiles: parsed.parsedFiles,
			isStreaming: isLoading || parsed.isStreaming,
		}
	}, [patch, path, isLoading])

	if (!path) {
		return null
	}

	return (
		<div className="space-y-4 rounded-xs">
			{parsedFiles.map((file, index) => (
				<FileBlock
					file={file}
					isFreshArrival={isFreshArrival}
					isStreaming={isStreaming}
					key={`${file.path}-${index}`}
					rowKey={`${rowId ?? file.path}-${index}`}
					startLineNumber={startLineNumbers?.[index]}
				/>
			))}
		</div>
	)
})

DiffEditRow.displayName = "DiffEditRow"

function stripDiffLinePrefix(line: string): { kind: "add" | "del" | "context"; code: string } {
	const isAddition = line.startsWith("+")
	const isDeletion = line.startsWith("-")
	const hasSpacePrefix = line.startsWith("+ ") || line.startsWith("- ")
	const code = isAddition || isDeletion ? line.slice(hasSpacePrefix ? 2 : 1) : line
	return { kind: isAddition ? "add" : isDeletion ? "del" : "context", code }
}

function computePatchIntraLineMap(lines: string[]): Map<number, IntraLineRange[]> {
	const map = new Map<number, IntraLineRange[]>()
	let i = 0
	while (i < lines.length) {
		if (lines[i]!.startsWith("-")) {
			let delEnd = i
			while (delEnd < lines.length && lines[delEnd]!.startsWith("-")) delEnd += 1
			let addEnd = delEnd
			while (addEnd < lines.length && lines[addEnd]!.startsWith("+")) addEnd += 1
			const delCount = delEnd - i
			const addCount = addEnd - delEnd
			const pairCount = Math.min(delCount, addCount)
			if (pairCount > 0 && pairCount <= 16) {
				for (let k = 0; k < pairCount; k++) {
					const oldCode = stripDiffLinePrefix(lines[i + k]!).code
					const newCode = stripDiffLinePrefix(lines[delEnd + k]!).code
					const { oldRanges, newRanges } = computeIntraLineHighlights(oldCode, newCode)
					if (oldRanges.length > 0) map.set(i + k, oldRanges)
					if (newRanges.length > 0) map.set(delEnd + k, newRanges)
				}
			}
			i = addEnd
		} else {
			i += 1
		}
	}
	return map
}

const FileBlock = memo<{
	file: Patch
	isStreaming: boolean
	isFreshArrival: boolean
	rowKey: string
	startLineNumber?: number
}>(
	({ file, isStreaming, isFreshArrival, rowKey, startLineNumber }) => {
		const [isExpanded, setIsExpanded] = useState(true)
		const [followingOutput, setFollowingOutput] = useState(true)
		const [copied, setCopied] = useState(false)
		const scrollContainerRef = useRef<HTMLDivElement>(null)
		const isProgrammaticScrollRef = useRef(false)
		const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
		const reduceMotion = prefersReducedMotion()

		const targetRevealText = useMemo(() => file.lines.join("\n"), [file.lines])
		const { revealedLen, isAnimating, isQueued, batchPosition, batchTotal, justSettled, skipPlayback, skipAllPlayback, playNow, replayPlayback } =
			useBufferedDiffPlayback({
				rowId: `diff-edit-${rowKey}`,
				targetRevealText,
				isLive: isStreaming,
				isFreshArrival,
				reduceMotion,
				paused: !followingOutput,
				label: file.path,
				addedCount: file.additions,
				removedCount: file.deletions,
			})
		const isActiveStream = (isStreaming || isAnimating) && !isQueued

		const visibleLines = useMemo(() => {
			if (!isAnimating) return file.lines
			let remaining = revealedLen
			const out: string[] = []
			for (const line of file.lines) {
				if (remaining <= 0) break
				if (remaining >= line.length + 1) {
					out.push(line)
					remaining -= line.length + 1
				} else {
					const prefixLen = line.startsWith("+ ") || line.startsWith("- ") ? 2 : line.startsWith("+") || line.startsWith("-") ? 1 : 0
					out.push(line.slice(0, Math.max(prefixLen, remaining)))
					break
				}
			}
			return out
		}, [file.lines, isAnimating, revealedLen])

		// Auto-scroll to bottom during live or buffered streaming as new lines land
		useEffect(() => {
			const container = scrollContainerRef.current
			if (!isExpanded || !isActiveStream || !followingOutput || !container) {
				return
			}

			isProgrammaticScrollRef.current = true
			container.scrollTop = container.scrollHeight - container.clientHeight

			const frame = requestAnimationFrame(() => {
				isProgrammaticScrollRef.current = false
			})
			return () => cancelAnimationFrame(frame)
		}, [visibleLines.length, followingOutput, isExpanded, isActiveStream])

		useEffect(() => {
			return () => {
				if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
			}
		}, [])

		const handleScroll = useCallback(() => {
			const container = scrollContainerRef.current
			if (!container || isProgrammaticScrollRef.current) {
				return
			}

			const { scrollTop, scrollHeight, clientHeight } = container
			const atBottom = Math.abs(scrollHeight - clientHeight - scrollTop) < 12
			setFollowingOutput(atBottom)
		}, [])

		const handleFollowResume = useCallback((event: React.MouseEvent) => {
			event.stopPropagation()
			setFollowingOutput(true)
			const container = scrollContainerRef.current
			if (container) {
				container.scrollTop = container.scrollHeight - container.clientHeight
			}
		}, [])

		const handleCopy = useCallback(
			(event: React.MouseEvent) => {
				event.stopPropagation()
				const text = file.lines.join("\n")
				if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
					void navigator.clipboard.writeText(text).catch(() => undefined)
				}
				setCopied(true)
				if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
				copyTimerRef.current = setTimeout(() => setCopied(false), 1500)
			},
			[file.lines],
		)

		const handleOpenFile = (event: React.MouseEvent) => {
			event.stopPropagation()

			if (file.path) {
				FileServiceClient.openFileRelativePath(StringRequest.create({ value: file.path })).catch((err) =>
					console.error("Failed to open file:", err),
				)
			}
		}

		const actionStyle = ACTION_STYLES[file.action as keyof typeof ACTION_STYLES] ?? ACTION_STYLES.default
		const ActionIcon = actionStyle.icon

		// Only calculate line numbers if we have actual positions from the backend
		const lineNumbers = useMemo(() => {
			if (startLineNumber === undefined) return undefined

			let oldLine = startLineNumber
			let newLine = startLineNumber

			return file.lines.map((line) => {
				const isAddition = line.startsWith("+")
				const isDeletion = line.startsWith("-")
				const isContext = !isAddition && !isDeletion

				if (isDeletion) {
					const display = oldLine
					oldLine += 1
					return display
				}

				const display = newLine
				newLine += 1
				if (isContext) {
					oldLine += 1
				}
				return display
			})
		}, [file.lines, startLineNumber])

		const intraLineMap = useMemo(() => computePatchIntraLineMap(file.lines), [file.lines])

		return (
			<div
				className={cn(
					"bg-code rounded-md border overflow-hidden transition-colors duration-200",
					isActiveStream
						? "border-lumi-cyan/50"
						: justSettled
							? "border-emerald-500/45 lumi-card-settle"
							: "border-editor-group-border",
				)}>
				<div
					className={cn(
						"w-full flex items-center gap-2 px-2.5 py-2 transition-colors justify-between cursor-pointer",
						isActiveStream ? "bg-lumi-cyan/[0.06]" : "bg-code",
					)}
					onClick={() => setIsExpanded((prev) => !prev)}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === " ") {
							e.preventDefault()
							setIsExpanded((prev) => !prev)
						}
					}}
					role="button"
					tabIndex={0}>
					<div className="flex items-center gap-2 flex-1 min-w-0">
						{isActiveStream && (
							<span aria-hidden className="lumi-cadence-bars shrink-0">
								<span className="lumi-cadence-bar bg-emerald-500 dark:bg-emerald-400" />
								<span className="lumi-cadence-bar bg-emerald-500 dark:bg-emerald-400" />
								<span className="lumi-cadence-bar bg-emerald-500 dark:bg-emerald-400" />
							</span>
						)}
						<ActionIcon className={cn("size-4 shrink-0", actionStyle.iconClass)} />
						<button
							className="bg-transparent border-0 p-0 font-medium text-left truncate hover:underline hover:text-link cursor-pointer text-foreground"
							onClick={handleOpenFile}
							title="Open file in editor"
							type="button">
							{file.path}
						</button>
					</div>
					<div className="flex items-center gap-1.5 shrink-0">
						{isActiveStream && !followingOutput && (
							<button
								className="rounded border border-lumi/45 dark:border-lumi-cyan/45 bg-lumi/15 dark:bg-lumi-cyan/15 px-1.5 py-0.5 text-[10px] text-lumi dark:text-lumi-cyan hover:bg-lumi/25 dark:hover:bg-lumi-cyan/25 cursor-pointer"
								onClick={handleFollowResume}
								type="button">
								Follow
							</button>
						)}
						{isAnimating && (
							<button
								aria-label="Skip diff animation"
								className="inline-flex items-center gap-0.5 rounded border border-lumi/40 dark:border-lumi-cyan/40 bg-lumi/10 dark:bg-lumi-cyan/10 px-1.5 py-0.5 text-[10px] text-lumi dark:text-lumi-cyan cursor-pointer"
								onClick={(e) => {
									e.stopPropagation()
									skipPlayback()
								}}
								type="button">
								<FastForward className="size-2.5" />
								<span>Skip</span>
							</button>
						)}
						{!isActiveStream && !isQueued && !reduceMotion && file.lines.length > 0 && (
							<button
								aria-label="Replay diff stream"
								className="p-1 bg-transparent border-0 hover:bg-description/20 rounded-xs transition-colors cursor-pointer text-description hover:text-foreground"
								onClick={(e) => {
									e.stopPropagation()
									setFollowingOutput(true)
									replayPlayback()
								}}
								title="Replay simulated diff stream"
								type="button">
								<RotateCcw className="size-3" />
							</button>
						)}
						<DiffStats additions={file.additions} deletions={file.deletions} />
						<button
							aria-label="Copy diff"
							className="p-1 bg-transparent border-0 hover:bg-description/20 rounded-xs transition-colors cursor-pointer text-description hover:text-foreground"
							onClick={handleCopy}
							title={copied ? "Copied" : "Copy diff"}
							type="button">
							{copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
						</button>
						<button
							aria-label={`Open ${file.path}`}
							className="p-1 bg-transparent border-0 hover:bg-description/20 rounded-xs transition-colors cursor-pointer text-description hover:text-foreground"
							onClick={handleOpenFile}
							title="Open file in editor"
							type="button">
							<SquareArrowOutUpRightIcon className="size-3" />
						</button>
					</div>
				</div>

				{isActiveStream &&
					(isAnimating && targetRevealText.length > 0 ? (
						<div aria-hidden className="h-[1.5px] w-full bg-border/20 overflow-hidden motion-reduce:hidden">
							<div
								className="h-full w-full bg-lumi dark:bg-lumi-cyan origin-left transition-transform duration-75"
								style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, revealedLen / targetRevealText.length))})` }}
							/>
						</div>
					) : (
						<div aria-hidden className="lumi-stream-bar" />
					))}
				{isExpanded &&
					(isQueued ? (
						<div className="flex items-center justify-between gap-2 border-t border-code-block-background px-2.5 py-2 text-[11px] text-muted-foreground">
							<span>
								Queued in stream buffer{batchTotal > 1 ? ` (#${batchPosition} of ${batchTotal})` : ""}
							</span>
							<div className="flex items-center gap-1">
								<button
									className="rounded border border-lumi/40 dark:border-lumi-cyan/40 bg-lumi/10 dark:bg-lumi-cyan/10 px-1.5 py-0.5 text-[10px] text-lumi dark:text-lumi-cyan cursor-pointer"
									onClick={playNow}
									type="button">
									Play now
								</button>
								<button
									className="rounded border border-border/40 bg-transparent px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
									onClick={skipAllPlayback}
									type="button">
									Skip all
								</button>
							</div>
						</div>
					) : (
						<div
							className="lumi-thin-scroll border-t border-code-block-background max-h-80 overflow-y-auto overflow-x-auto"
							onScroll={handleScroll}
							ref={scrollContainerRef}>
							<div className="font-mono text-xs w-max min-w-full">
								{visibleLines.map((line, index) => (
									<DiffLine
										highlights={intraLineMap.get(index)}
										isStreaming={isActiveStream}
										isWriteHead={isActiveStream && index === visibleLines.length - 1}
										key={index}
										line={line}
										lineNumber={lineNumbers?.[index]}
									/>
								))}
							</div>
						</div>
					))}
			</div>
		)
	},
	(prev, next) =>
		prev.isStreaming === next.isStreaming &&
		prev.isFreshArrival === next.isFreshArrival &&
		prev.rowKey === next.rowKey &&
		prev.startLineNumber === next.startLineNumber &&
		prev.file.path === next.file.path &&
		prev.file.action === next.file.action &&
		prev.file.additions === next.file.additions &&
		prev.file.deletions === next.file.deletions &&
		prev.file.lines === next.file.lines,
)

FileBlock.displayName = "FileBlock"

const DiffStats = memo<{ additions: number; deletions: number }>(({ additions, deletions }) => (
	<div className="text-xs text-muted-foreground flex font-mono tabular-nums">
		{additions > 0 && <span className="text-success">+{additions}</span>}
		{additions > 0 && deletions > 0 && <span className="mx-1">·</span>}
		{deletions > 0 && <span className="text-error">-{deletions}</span>}
	</div>
))

DiffStats.displayName = "DiffStats"

// Diff line component with tabular line numbers, prefix, and multi-span intra-line highlights
const DiffLine = memo<{
	line: string
	lineNumber?: number
	showLineNumberColumn?: boolean
	highlights?: IntraLineRange[]
	isStreaming?: boolean
	isWriteHead?: boolean
}>(({ line, lineNumber, showLineNumberColumn = true, highlights, isStreaming = false, isWriteHead = false }) => {
	const { kind, code } = stripDiffLinePrefix(line)
	const isAddition = kind === "add"
	const isDeletion = kind === "del"
	const prefix = isAddition ? "+" : isDeletion ? "-" : " "

	const renderedCode = useMemo(() => {
		const validRanges = (highlights ?? []).filter((r) => r.length > 0 && r.start >= 0 && r.start + r.length <= code.length)
		if (validRanges.length === 0) return code
		const cls = isDeletion
			? "bg-red-500/25 text-red-950 dark:text-red-100 line-through decoration-red-500/75 font-semibold rounded-[2px] px-[2px]"
			: "bg-emerald-500/25 text-emerald-950 dark:text-emerald-100 ring-1 ring-inset ring-emerald-500/40 font-semibold rounded-[2px] px-[2px]"
		const parts: React.ReactNode[] = []
		let cursor = 0
		for (let i = 0; i < validRanges.length; i++) {
			const r = validRanges[i]!
			if (r.start > cursor) parts.push(<span key={`t-${i}`}>{code.slice(cursor, r.start)}</span>)
			parts.push(
				<span className={cls} key={`h-${i}`}>
					{code.slice(r.start, r.start + r.length)}
				</span>,
			)
			cursor = r.start + r.length
		}
		if (cursor < code.length) parts.push(<span key="tail">{code.slice(cursor)}</span>)
		return parts
	}, [code, highlights, isDeletion])

	return (
		<div
			className={cn(
				"flex text-xs font-mono border-l-2",
				isAddition && "border-emerald-500/75 bg-emerald-500/[0.11]",
				isDeletion && "border-red-500/75 bg-red-500/[0.11]",
				!isAddition && !isDeletion && "border-transparent",
				isStreaming && isAddition && "lumi-diff-line-live-add",
				isStreaming && isDeletion && "lumi-diff-line-live-del",
				isWriteHead && "border-lumi dark:border-lumi-cyan bg-lumi-cyan/[0.14]",
			)}>
			{showLineNumberColumn && (
				<span
					className={cn(
						"w-10 min-w-10 text-right pr-2 py-0.5 select-none tabular-nums border-r border-border/15",
						isAddition && "text-emerald-400/60",
						isDeletion && "text-red-400/60",
						!isAddition && !isDeletion && "text-description/50",
					)}>
					{lineNumber ?? ""}
				</span>
			)}
			<span
				className={cn(
					"w-4 min-w-4 text-center py-0.5 select-none font-bold",
					isAddition && "text-emerald-400",
					isDeletion && "text-red-400",
					!isAddition && !isDeletion && "text-description/50",
				)}>
				{prefix}
			</span>
			<span
				className={cn(
					"flex-1 pr-2 py-0.5 whitespace-nowrap",
					isAddition && "text-emerald-900 dark:text-emerald-300",
					isDeletion && "text-red-900 dark:text-red-300",
					!isAddition && !isDeletion && "text-editor-foreground",
				)}>
				{renderedCode}
				{isWriteHead && (
					<span aria-hidden className="inline-block font-bold text-lumi-cyan animate-pulse motion-reduce:animate-none">
						▌
					</span>
				)}
			</span>
		</div>
	)
})

DiffLine.displayName = "DiffLine"

// ============================================================================
// Parsing Functions
// ============================================================================

interface ParseResult {
	parsedFiles: Patch[]
	isStreaming: boolean
}

function parsePatch(patch: string, path: string): ParseResult {
	if (patch.includes(MARKERS.SEARCH_BLOCK)) {
		const results = parseAllSearchReplaceBlocks(patch, path)
		if (results.length > 0) {
			const replaceCount = (patch.match(/\+{7,} REPLACE/g) || []).length
			const searchCount = (patch.match(/-{7,} SEARCH/g) || []).length
			return {
				parsedFiles: results,
				isStreaming: replaceCount < searchCount,
			}
		}
	}

	if (patch.includes(MARKERS.NEW_BEGIN)) {
		const endIndex = patch.indexOf(MARKERS.NEW_END)
		const isComplete = endIndex !== -1

		const beginIndex = patch.indexOf(MARKERS.NEW_BEGIN)
		const contentStart = beginIndex + MARKERS.NEW_BEGIN.length
		const contentEnd = isComplete ? endIndex : patch.length
		const patchContent = patch.substring(contentStart, contentEnd).trim()

		const parsed = parseNewFormat(patchContent)
		if (parsed.length > 0) {
			return { parsedFiles: parsed, isStreaming: !isComplete }
		}
	}

	if (isUnifiedDiff(patch)) {
		const unified = parseUnifiedDiffFormat(patch, path)
		if (unified.length > 0) {
			return { parsedFiles: unified, isStreaming: false }
		}
	}

	if (path && patch) {
		const lines = patch.split("\n")
		return {
			parsedFiles: [
				{
					action: "Add",
					path,
					lines: lines.map((line) => `+ ${line}`),
					additions: lines.length,
					deletions: 0,
				},
			],
			isStreaming: true,
		}
	}

	return { parsedFiles: [], isStreaming: true }
}

function parseNewFormat(content: string): Patch[] {
	const files: Patch[] = []
	const lines = content.split("\n")

	let currentFile: { action: string; path: string } | null = null
	let currentChunk: Patch | null = null

	const pushCurrentChunk = () => {
		if (currentChunk && currentChunk.lines.length > 0) {
			files.push(currentChunk)
		}
	}

	const startNewChunk = () => {
		if (!currentFile) return
		pushCurrentChunk()
		currentChunk = {
			action: currentFile.action,
			path: currentFile.path,
			lines: [],
			additions: 0,
			deletions: 0,
		}
	}

	for (const line of lines) {
		const fileMatch = line.match(/^\*\*\* (Add|Update|Delete) File: (.+)$/)

		if (fileMatch) {
			pushCurrentChunk()
			currentFile = {
				action: fileMatch[1],
				path: fileMatch[2].trim(),
			}
			currentChunk = null
		} else if (line.trim() === "@@") {
			startNewChunk()
		} else if (currentFile && line.trim()) {
			if (!currentChunk) {
				currentChunk = {
					action: currentFile.action,
					path: currentFile.path,
					lines: [],
					additions: 0,
					deletions: 0,
				}
			}
			currentChunk.lines.push(line)
			if (line[0] === "+") {
				currentChunk.additions++
			} else if (line[0] === "-") {
				currentChunk.deletions++
			}
		}
	}

	pushCurrentChunk()

	return files
}

function parseAllSearchReplaceBlocks(patch: string, path: string): Patch[] {
	const results: Patch[] = []
	const searchRegex = /-{7,} SEARCH/g
	let match: RegExpExecArray | null

	const searchPositions: number[] = []
	while ((match = searchRegex.exec(patch)) !== null) {
		searchPositions.push(match.index)
	}

	for (let i = 0; i < searchPositions.length; i++) {
		const start = searchPositions[i]
		const end = i < searchPositions.length - 1 ? searchPositions[i + 1] : patch.length
		const blockContent = patch.substring(start, end)

		const parsed = parseSearchReplaceFormat(blockContent, path)
		if (parsed) {
			results.push(parsed)
		}
	}

	return results
}

function parseSearchReplaceFormat(patch: string, path: string): Patch | undefined {
	const searchIndex = patch.indexOf(MARKERS.SEARCH_BLOCK)
	if (searchIndex === -1) {
		return undefined
	}

	const fileMatch = patch.match(MARKERS.FILE_PATTERN)

	const result: Patch = {
		action: fileMatch?.[1] ?? "Update",
		path: fileMatch?.[2]?.trim() ?? path ?? "",
		lines: [],
		additions: 0,
		deletions: 0,
	}

	const afterSearch = patch.substring(searchIndex + MARKERS.SEARCH_BLOCK.length).replace(/^\r?\n/, "")
	const separatorIndex = afterSearch.indexOf(MARKERS.SEARCH_SEPARATOR)

	if (separatorIndex === -1) {
		const searchContent = afterSearch.trimEnd()
		addLinesToPatch(result, searchContent, "-")
		return result
	}

	const searchContent = afterSearch.substring(0, separatorIndex).replace(/\r?\n$/, "")
	addLinesToPatch(result, searchContent, "-")

	const afterSeparator = afterSearch.substring(separatorIndex + MARKERS.SEARCH_SEPARATOR.length).replace(/^\r?\n/, "")
	const replaceEndIndex = afterSeparator.indexOf(MARKERS.REPLACE_BLOCK)

	const replaceContent =
		replaceEndIndex !== -1 ? afterSeparator.substring(0, replaceEndIndex).replace(/\r?\n$/, "") : afterSeparator.trimEnd()

	addLinesToPatch(result, replaceContent, "+")

	return result
}

function addLinesToPatch(patch: Patch, content: string, prefix: "+" | "-"): void {
	const lines = content.split("\n")
	for (const line of lines) {
		patch.lines.push(`${prefix} ${line}`)
		if (prefix === "+") {
			patch.additions++
		} else {
			patch.deletions++
		}
	}
}

function parseUnifiedDiffFormat(patch: string, fallbackPath: string): Patch[] {
	const files: Patch[] = []
	const state: { current: Patch | null } = { current: null }
	const ensureCurrent = (targetPath: string): Patch => {
		if (!state.current || (targetPath && state.current.path !== targetPath)) {
			if (state.current && state.current.lines.length > 0) files.push(state.current)
			state.current = { action: "Update", path: targetPath || fallbackPath, lines: [], additions: 0, deletions: 0 }
		}
		return state.current
	}
	for (const line of patch.split("\n")) {
		if (line.startsWith("+++ ")) {
			const raw = line.slice(4).trim()
			const cleaned = raw.startsWith("b/") ? raw.slice(2) : raw
			if (cleaned && cleaned !== "/dev/null") {
				ensureCurrent(cleaned)
			}
			continue
		}
		if (line.startsWith("diff --git ") || line.startsWith("--- ") || line.startsWith("index ") || line.startsWith("@@")) {
			continue
		}
		const target = ensureCurrent(state.current?.path ?? fallbackPath)
		if (line.startsWith("+")) {
			target.lines.push(`+ ${line.slice(1)}`)
			target.additions += 1
		} else if (line.startsWith("-")) {
			target.lines.push(`- ${line.slice(1)}`)
			target.deletions += 1
		} else if (line.startsWith(" ")) {
			target.lines.push(line.slice(1))
		}
	}
	if (state.current && state.current.lines.length > 0) {
		files.push(state.current)
	}
	return files
}
