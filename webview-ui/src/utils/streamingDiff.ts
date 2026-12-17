/** [LAYER: UI] */
import {
	applyBlockIntraLineHighlights,
	computeIntraLineDiff,
	computeIntraLineHighlights,
	type IntraLineRange,
} from "./intraLineDiff"

export { computeIntraLineDiff, computeIntraLineHighlights }
export type { IntraLineRange }

interface DiffSummary {
	added: number
	removed: number
	files: string[]
}

interface CompressedDiffPreview {
	preview: string
	omittedLines: number
	totalChangedLines: number
}

interface ParsedHunkHeader {
	oldStart: number
	oldCount: number
	newStart: number
	newCount: number
	symbol?: string
	hunkIndex: number
	added: number
	removed: number
}

export interface ParsedUnifiedDiffLine {
	kind: "meta" | "hunk" | "omitted" | "add" | "del" | "context"
	raw: string
	text: string
	oldLine?: number
	newLine?: number
	filePath?: string
	fileHeaderPath?: string
	hunkInfo?: ParsedHunkHeader
	highlight?: IntraLineRange
	highlights?: IntraLineRange[]
}

interface CompressedParsedDiff {
	lines: ParsedUnifiedDiffLine[]
	omittedLines: number
	totalChangedLines: number
}

interface CodeDeclaration {
	title: string
	name: string
	line: number
	category: "Action" | "Component" | "Contract" | "Section" | "Module" | "Item"
}

const MAX_REVEAL_TRACKER_ENTRIES = 200
const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?:\s*(.*))?$/
const GIT_DIFF_HEADER_RE = /^diff --git a\/(.+?) b\/(.+)$/

function cleanDiffPath(raw: string): string {
	const trimmed = raw.trim()
	if (trimmed.startsWith("a/") || trimmed.startsWith("b/")) {
		return trimmed.slice(2)
	}
	return trimmed
}

export function parseDiffSummary(text: string): DiffSummary {
	let added = 0
	let removed = 0
	const files: string[] = []
	for (const line of text.split("\n")) {
		if (line.startsWith("+++ ")) {
			const cleaned = cleanDiffPath(line.slice(4))
			if (cleaned && cleaned !== "/dev/null" && !files.includes(cleaned)) {
				files.push(cleaned)
			}
		} else if (line.startsWith("diff --git ")) {
			const match = GIT_DIFF_HEADER_RE.exec(line)
			const candidate = match?.[2]?.trim()
			if (candidate && candidate !== "/dev/null" && !files.includes(candidate)) {
				files.push(candidate)
			}
		} else if (line.startsWith("+") && !line.startsWith("+++")) {
			added += 1
		} else if (line.startsWith("-") && !line.startsWith("---")) {
			removed += 1
		}
	}
	return { added, removed, files }
}

export function isUnifiedDiff(text: string): boolean {
	if (!text) return false
	return (
		/(^|\n)diff --git /.test(text) ||
		(/(^|\n)--- /.test(text) && /(^|\n)\+\+\+ /.test(text)) ||
		/(^|\n)@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/.test(text)
	)
}

function boundDiffPreview(text: string, maxLines = 18): { preview: string; omittedLines: number } {
	const lines = text.split("\n")
	if (lines.length <= maxLines) {
		return { preview: text, omittedLines: 0 }
	}
	const omitted = lines.length - maxLines
	const head = lines.slice(0, maxLines).join("\n")
	return {
		preview: `${head}\n@@ … ${omitted} more line(s) — click to expand full diff @@`,
		omittedLines: omitted,
	}
}

/**
 * Compresses a unified diff to only its changed (+/-) lines and concise hunk context
 * so live streaming diff cards highlight what actually changed in brief.
 */
export function compressDiffPreview(text: string, maxChangedLines = 8): CompressedDiffPreview {
	const lines = text.split("\n")
	const out: string[] = []
	let shownChanged = 0
	let totalChanged = 0
	let pendingHunkHeader: string | null = null

	for (const line of lines) {
		if (
			line.startsWith("diff --git ") ||
			line.startsWith("index ") ||
			line.startsWith("--- ") ||
			line.startsWith("+++ ") ||
			line.startsWith("\\ ")
		) {
			continue
		}
		if (line.startsWith("@@")) {
			const lastAt = line.lastIndexOf("@@")
			if (lastAt >= 2 && lastAt + 2 < line.length) {
				const symbol = line.slice(lastAt + 2).trim()
				pendingHunkHeader = symbol ? `@@ ${symbol} @@` : null
			} else {
				pendingHunkHeader = null
			}
			continue
		}
		const isChange = (line.startsWith("+") && !line.startsWith("+++")) || (line.startsWith("-") && !line.startsWith("---"))
		if (!isChange) continue
		totalChanged += 1
		if (shownChanged < maxChangedLines) {
			if (pendingHunkHeader) {
				out.push(pendingHunkHeader)
				pendingHunkHeader = null
			}
			out.push(line)
			shownChanged += 1
		}
	}

	if (totalChanged === 0) {
		const fallback = boundDiffPreview(text, maxChangedLines)
		return { preview: fallback.preview, omittedLines: fallback.omittedLines, totalChangedLines: 0 }
	}
	const omitted = Math.max(0, totalChanged - shownChanged)
	if (omitted > 0) {
		out.push(`@@ … ${omitted} more changed line(s) — click to expand full diff @@`)
	}
	return {
		preview: out.join("\n"),
		omittedLines: omitted,
		totalChangedLines: totalChanged,
	}
}

/**
 * Compresses already-parsed unified diff lines while preserving exact line numbers,
 * structured hunk headers, and 1 leading/trailing context line around changed clusters.
 */
export function compressParsedDiffLines(
	lines: ParsedUnifiedDiffLine[],
	maxChangedLines = 10,
	includeContextRadius = 1,
): CompressedParsedDiff {
	let totalChanged = 0
	for (const line of lines) {
		if (line.kind === "add" || line.kind === "del") {
			totalChanged += 1
		}
	}

	if (totalChanged === 0) {
		if (lines.length <= maxChangedLines) {
			return { lines, omittedLines: 0, totalChangedLines: 0 }
		}
		const omitted = lines.length - maxChangedLines
		return {
			lines: [
				...lines.slice(0, maxChangedLines),
				{
					kind: "omitted",
					raw: `@@ … ${omitted} more line(s) — click to expand full diff @@`,
					text: `${omitted} more line(s) — click to expand full diff`,
				},
			],
			omittedLines: omitted,
			totalChangedLines: 0,
		}
	}

	const out: ParsedUnifiedDiffLine[] = []
	let shownChanged = 0
	let pendingHunk: ParsedUnifiedDiffLine | null = null
	let pendingFileHeader: ParsedUnifiedDiffLine | null = null
	let pendingContext: ParsedUnifiedDiffLine[] = []
	let trailingContextBudget = 0

	for (const line of lines) {
		if (line.kind === "meta") {
			if (line.fileHeaderPath) {
				pendingFileHeader = line
			}
			continue
		}
		if (line.kind === "hunk") {
			pendingHunk = line
			pendingContext = []
			trailingContextBudget = 0
			continue
		}
		if (line.kind === "context") {
			if (trailingContextBudget > 0 && shownChanged < maxChangedLines) {
				out.push(line)
				trailingContextBudget -= 1
			} else if (includeContextRadius > 0) {
				pendingContext.push(line)
				if (pendingContext.length > includeContextRadius) {
					pendingContext.shift()
				}
			}
			continue
		}
		if (line.kind === "add" || line.kind === "del") {
			if (shownChanged < maxChangedLines) {
				if (pendingFileHeader) {
					out.push(pendingFileHeader)
					pendingFileHeader = null
				}
				if (pendingHunk) {
					out.push(pendingHunk)
					pendingHunk = null
				}
				if (pendingContext.length > 0) {
					out.push(...pendingContext)
					pendingContext = []
				}
				out.push(line)
				shownChanged += 1
				trailingContextBudget = includeContextRadius
			}
		}
	}

	const omitted = Math.max(0, totalChanged - shownChanged)
	if (omitted > 0) {
		out.push({
			kind: "omitted",
			raw: `@@ … ${omitted} more changed line(s) — click to expand full diff @@`,
			text: `${omitted} more changed line(s) — click to expand full diff`,
		})
	}
	return {
		lines: out,
		omittedLines: omitted,
		totalChangedLines: totalChanged,
	}
}

/**
 * Projects a character reveal budget onto pre-parsed diff lines without re-parsing
 * or re-computing intra-line LCS highlights on each animation frame.
 */
export function sliceParsedDiffLines(lines: ParsedUnifiedDiffLine[], maxChars: number): ParsedUnifiedDiffLine[] {
	if (maxChars <= 0 || lines.length === 0) {
		return []
	}
	const out: ParsedUnifiedDiffLine[] = []
	let remaining = maxChars

	for (const line of lines) {
		if (remaining <= 0) break
		const cost = line.text.length + 1
		if (remaining >= cost || line.kind === "hunk" || line.kind === "meta" || line.kind === "omitted") {
			out.push(line)
			if (line.kind === "add" || line.kind === "del" || line.kind === "context") {
				remaining -= cost
			}
			continue
		}
		const clippedText = line.text.slice(0, remaining)
		const clipRange = (r: IntraLineRange): IntraLineRange | null => {
			if (r.start >= remaining) return null
			const clampedLen = Math.min(r.length, remaining - r.start)
			return clampedLen > 0 ? { start: r.start, length: clampedLen } : null
		}
		const clippedHighlights = line.highlights
			?.map(clipRange)
			.filter((r): r is IntraLineRange => r !== null)
		const clippedSingle = line.highlight ? clipRange(line.highlight) ?? undefined : undefined
		out.push({
			...line,
			text: clippedText,
			highlight: clippedSingle,
			...(clippedHighlights ? { highlights: clippedHighlights } : {}),
		})
		break
	}
	return out
}

/**
 * Parses unified diff text into classified lines with exact old/new line numbers,
 * structured hunk metadata, file boundary paths, and token-level intra-line highlights.
 */
export function parseUnifiedDiffLines(text: string): ParsedUnifiedDiffLine[] {
	const rawLines = text.split("\n")
	const result: ParsedUnifiedDiffLine[] = []
	let i = 0
	let oldLine: number | undefined
	let newLine: number | undefined
	let activeFilePath: string | undefined
	let activeHunk: ParsedHunkHeader | undefined
	let hunkIndex = 0

	while (i < rawLines.length) {
		const line = rawLines[i]!
		if (
			line.startsWith("diff --git ") ||
			line.startsWith("--- ") ||
			line.startsWith("+++ ") ||
			line.startsWith("index ") ||
			line.startsWith("\\ ")
		) {
			let fileHeaderPath: string | undefined
			if (line.startsWith("diff --git ")) {
				const match = GIT_DIFF_HEADER_RE.exec(line)
				const candidate = match?.[2]?.trim()
				if (candidate && candidate !== "/dev/null") {
					activeFilePath = candidate
					fileHeaderPath = candidate
				}
			} else if (line.startsWith("+++ ")) {
				const cleaned = cleanDiffPath(line.slice(4))
				if (cleaned && cleaned !== "/dev/null") {
					activeFilePath = cleaned
					fileHeaderPath = cleaned
				}
			}
			result.push({
				kind: "meta",
				raw: line,
				text: line,
				...(activeFilePath ? { filePath: activeFilePath } : {}),
				...(fileHeaderPath ? { fileHeaderPath } : {}),
			})
			i += 1
		} else if (line.startsWith("@@ …")) {
			result.push({
				kind: "omitted",
				raw: line,
				text: line,
				...(activeFilePath ? { filePath: activeFilePath } : {}),
			})
			i += 1
		} else if (line.startsWith("@@")) {
			const match = HUNK_HEADER_RE.exec(line)
			let hunkInfo: ParsedHunkHeader | undefined
			if (match) {
				const oldStart = Number.parseInt(match[1]!, 10)
				const oldCount = match[2] !== undefined ? Number.parseInt(match[2], 10) : 1
				const newStart = Number.parseInt(match[3]!, 10)
				const newCount = match[4] !== undefined ? Number.parseInt(match[4], 10) : 1
				const symbol = match[5]?.trim() || undefined
				oldLine = oldStart
				newLine = newStart
				hunkInfo = {
					oldStart,
					oldCount,
					newStart,
					newCount,
					...(symbol ? { symbol } : {}),
					hunkIndex,
					added: 0,
					removed: 0,
				}
				activeHunk = hunkInfo
				hunkIndex += 1
			} else {
				activeHunk = undefined
			}
			result.push({
				kind: "hunk",
				raw: line,
				text: line,
				...(activeFilePath ? { filePath: activeFilePath } : {}),
				...(hunkInfo ? { hunkInfo } : {}),
			})
			i += 1
		} else if (line.startsWith("-") && !line.startsWith("---")) {
			let delEnd = i
			while (delEnd < rawLines.length && rawLines[delEnd]!.startsWith("-") && !rawLines[delEnd]!.startsWith("---")) {
				delEnd += 1
			}
			let addEnd = delEnd
			while (addEnd < rawLines.length && rawLines[addEnd]!.startsWith("+") && !rawLines[addEnd]!.startsWith("+++")) {
				addEnd += 1
			}
			const delItems: ParsedUnifiedDiffLine[] = []
			const addItems: ParsedUnifiedDiffLine[] = []

			for (let d = i; d < delEnd; d++) {
				const raw = rawLines[d]!
				if (activeHunk) activeHunk.removed += 1
				delItems.push({
					kind: "del",
					raw,
					text: raw.slice(1),
					...(oldLine !== undefined ? { oldLine: oldLine++ } : {}),
					...(activeFilePath ? { filePath: activeFilePath } : {}),
				})
			}
			for (let a = delEnd; a < addEnd; a++) {
				const raw = rawLines[a]!
				if (activeHunk) activeHunk.added += 1
				addItems.push({
					kind: "add",
					raw,
					text: raw.slice(1),
					...(newLine !== undefined ? { newLine: newLine++ } : {}),
					...(activeFilePath ? { filePath: activeFilePath } : {}),
				})
			}
			applyBlockIntraLineHighlights(delItems, addItems)
			result.push(...delItems, ...addItems)
			i = addEnd
		} else if (line.startsWith("+") && !line.startsWith("+++")) {
			if (activeHunk) activeHunk.added += 1
			result.push({
				kind: "add",
				raw: line,
				text: line.slice(1),
				...(newLine !== undefined ? { newLine: newLine++ } : {}),
				...(activeFilePath ? { filePath: activeFilePath } : {}),
			})
			i += 1
		} else {
			result.push({
				kind: "context",
				raw: line,
				text: line.startsWith(" ") ? line.slice(1) : line,
				...(oldLine !== undefined ? { oldLine: oldLine++ } : {}),
				...(newLine !== undefined ? { newLine: newLine++ } : {}),
				...(activeFilePath ? { filePath: activeFilePath } : {}),
			})
			i += 1
		}
	}

	return result
}

const TOKEN_BREAK_CHARS = new Set([" ", "\n", ".", "(", ")", ",", ";"])

/**
 * Adaptive token-boundary progressive reveal stepper (ported from HEAV3NS-MICRO StreamingDiffRevealTracker).
 * Steps 4..14 chars (scaled by remaining/40), stopping cleanly on code delimiters after >= 2 chars.
 */
export function nextTokenBoundary(text: string, fromOffset: number, remaining: number): number {
	if (fromOffset >= text.length) return text.length
	const maxStep = Math.max(4, Math.min(14, Math.floor(remaining / 40)))
	let idx = fromOffset
	let step = 0
	while (idx < text.length && step < maxStep) {
		const ch = text[idx]!
		idx += 1
		step += 1
		if (step >= 2 && TOKEN_BREAK_CHARS.has(ch)) {
			break
		}
	}
	return idx
}

/**
 * Computes the adaptive simulated-stream reveal step for buffered diff playback so rapid
 * completed diffs play out at a human-readable pace (1.0s..3.2s total) with a gentle beat
 * on line breaks without ever slowing down backend execution.
 */
export function computeBufferedPlaybackDurationMs(totalChars: number): number {
	if (totalChars <= 0) return 0
	return Math.max(950, Math.min(3200, Math.round(850 + totalChars * 5.5)))
}

export function nextBufferedRevealOffset(
	text: string,
	fromOffset: number,
	totalChars: number,
	elapsedMs: number,
): number {
	if (fromOffset >= text.length || totalChars <= 0) return text.length
	const durationMs = computeBufferedPlaybackDurationMs(totalChars)
	const targetChars = Math.max(1, Math.round((totalChars * elapsedMs) / durationMs))
	let idx = fromOffset
	let advanced = 0
	while (idx < text.length && advanced < targetChars) {
		const ch = text[idx]!
		idx += 1
		advanced += 1
		// Pause cleanly at newline boundaries after at least 1 char so each changed line lands visibly
		if (ch === "\n") {
			return idx
		}
		if (advanced >= 2 && TOKEN_BREAK_CHARS.has(ch) && advanced >= targetChars - 2) {
			return idx
		}
	}
	// Snap gently to the next nearby token boundary (at most +6 chars) to avoid splitting identifiers mid-word
	let snap = 0
	while (idx < text.length && snap < 6 && !TOKEN_BREAK_CHARS.has(text[idx]!)) {
		idx += 1
		snap += 1
	}
	return idx
}

/**
 * Bounded LRU per-row reveal progress & completion tracker (<= 200 entries) so re-renders
 * during buffered playback continue smoothly from the exact cursor position and already-watched
 * diffs never re-animate on virtualized list remounts.
 */
class StreamingDiffRevealTracker {
	private readonly revealedByRow = new Map<string, number>()
	private readonly completedRows = new Set<string>()

	public get(rowId: string): number | undefined {
		const value = this.revealedByRow.get(rowId)
		if (value !== undefined) {
			this.revealedByRow.delete(rowId)
			this.revealedByRow.set(rowId, value)
		}
		return value
	}

	public record(rowId: string, count: number): void {
		if (this.revealedByRow.has(rowId)) {
			this.revealedByRow.delete(rowId)
		} else if (this.revealedByRow.size >= MAX_REVEAL_TRACKER_ENTRIES) {
			const oldestKey = this.revealedByRow.keys().next().value
			if (oldestKey !== undefined) {
				this.revealedByRow.delete(oldestKey)
				this.completedRows.delete(oldestKey)
			}
		}
		this.revealedByRow.set(rowId, count)
	}

	public hasCompleted(rowId: string): boolean {
		return this.completedRows.has(rowId)
	}

	public markCompleted(rowId: string): void {
		if (this.completedRows.size >= MAX_REVEAL_TRACKER_ENTRIES && !this.completedRows.has(rowId)) {
			const oldest = this.completedRows.values().next().value
			if (oldest !== undefined) this.completedRows.delete(oldest)
		}
		this.completedRows.add(rowId)
	}

	public resetRow(rowId: string): void {
		this.revealedByRow.delete(rowId)
		this.completedRows.delete(rowId)
	}

	public clear(): void {
		this.revealedByRow.clear()
		this.completedRows.clear()
	}
}

export const streamingDiffRevealTracker = new StreamingDiffRevealTracker()

/**
 * Bounded lexical code declaration outline (TS/TSX/JS/Rust/Swift/Python/Go),
 * ported from HEAV3NS-MICRO CodeOutline.declarations.
 */
export function extractCodeDeclarations(text: string, filePath: string): CodeDeclaration[] {
	const dot = filePath.lastIndexOf(".")
	const ext = dot !== -1 ? filePath.slice(dot + 1).toLowerCase() : ""
	let regex: RegExp | null = null
	if (["ts", "tsx", "js", "jsx", "mjs", "cjs"].includes(ext)) {
		regex = /^\s*(?:(?:export|default|declare|abstract|async)\s+)*(?:class|interface|type|enum|function|const|let)\s+([\w$]+)/gm
	} else if (ext === "rs") {
		regex = /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:const\s+)?(?:async\s+)?(?:extern\s+"[^"]+"\s+)?(?:struct|enum|trait|impl|fn|type|mod)\s+(\w+)/gm
	} else if (ext === "swift") {
		regex = /^\s*(?:(?:public|private|fileprivate|internal|open|final|static|class|override|mutating|nonisolated|indirect)\s+)*(?:struct|class|enum|protocol|extension|actor|func)\s+([\w.]+)/gm
	} else if (ext === "py") {
		regex = /^\s*(?:async\s+)?(?:class|def)\s+(\w+)/gm
	} else if (ext === "go") {
		regex = /^\s*(?:func(?:\s*\([^)]+\))?|type)\s+(\w+)/gm
	}
	if (!regex) return []

	const lineStarts = [0]
	for (let idx = text.indexOf("\n"); idx !== -1; idx = text.indexOf("\n", idx + 1)) {
		lineStarts.push(idx + 1)
	}
	const lineNumberFor = (offset: number): number => {
		let lo = 0
		let hi = lineStarts.length - 1
		while (lo <= hi) {
			const mid = (lo + hi) >> 1
			if (lineStarts[mid]! <= offset) lo = mid + 1
			else hi = mid - 1
		}
		return Math.max(1, hi + 1)
	}

	const classify = (title: string): CodeDeclaration["category"] => {
		const lower = title.toLowerCase()
		if (lower.includes("func ") || lower.includes("fn ") || lower.includes("function ") || lower.includes("def ")) return "Action"
		if (lower.includes("class ") || lower.includes("struct ") || lower.includes("actor ") || lower.includes("enum ")) return "Component"
		if (lower.includes("protocol ") || lower.includes("trait ") || lower.includes("interface ")) return "Contract"
		if (lower.includes("extension ") || lower.includes("impl ")) return "Section"
		if (lower.includes("mod ")) return "Module"
		return "Item"
	}

	const out: CodeDeclaration[] = []
	let match: RegExpExecArray | null
	while ((match = regex.exec(text)) !== null && out.length < 100) {
		const title = match[0].trim()
		const name = match[1] ?? title
		out.push({
			title,
			name,
			line: lineNumberFor(match.index),
			category: classify(title),
		})
	}
	return out
}
