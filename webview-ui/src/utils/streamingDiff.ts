/** [LAYER: UI] */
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

export interface IntraLineRange {
	start: number
	length: number
}

interface ParsedHunkHeader {
	oldStart: number
	oldCount: number
	newStart: number
	newCount: number
	symbol?: string
	hunkIndex: number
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
const MAX_INTRALINE_CHARS = 400
const MAX_INTRALINE_TOKENS = 64
const MAX_PAIRED_BLOCK = 16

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
 * structured hunk headers, and 1 leading context line before each changed cluster.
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
 * Exact prefix/suffix intra-line character-range diffing between paired `-` and `+` lines
 * (ported from HEAV3NS-MICRO CodeOutline.applyIntraLineHighlight).
 */
export function computeIntraLineDiff(
	oldText: string,
	newText: string,
): { oldRange?: IntraLineRange; newRange?: IntraLineRange } {
	let p = 0
	while (p < oldText.length && p < newText.length && oldText.charCodeAt(p) === newText.charCodeAt(p)) {
		p += 1
	}
	let s = 0
	while (
		s < oldText.length - p &&
		s < newText.length - p &&
		oldText.charCodeAt(oldText.length - 1 - s) === newText.charCodeAt(newText.length - 1 - s)
	) {
		s += 1
	}
	const oldLen = oldText.length - p - s
	const newLen = newText.length - p - s
	return {
		...(oldLen > 0 ? { oldRange: { start: p, length: oldLen } } : {}),
		...(newLen > 0 ? { newRange: { start: p, length: newLen } } : {}),
	}
}

interface TextToken {
	text: string
	start: number
	length: number
}

function tokenizeLineForDiff(text: string): TextToken[] {
	const tokens: TextToken[] = []
	const regex = /[\w$]+|\s+|[^\w$\s]+/g
	let match: RegExpExecArray | null
	while ((match = regex.exec(text)) !== null) {
		tokens.push({ text: match[0], start: match.index, length: match[0].length })
		if (tokens.length > MAX_INTRALINE_TOKENS) {
			return tokens
		}
	}
	return tokens
}

function mergeRanges(ranges: IntraLineRange[]): IntraLineRange[] {
	if (ranges.length <= 1) return ranges
	const merged: IntraLineRange[] = [ranges[0]!]
	for (let i = 1; i < ranges.length; i++) {
		const prev = merged[merged.length - 1]!
		const curr = ranges[i]!
		if (curr.start <= prev.start + prev.length) {
			const end = Math.max(prev.start + prev.length, curr.start + curr.length)
			prev.length = end - prev.start
		} else {
			merged.push({ ...curr })
		}
	}
	return merged
}

/**
 * Token-level LCS multi-span intra-line diff with bounded cost and noise suppression.
 * Falls back to exact prefix/suffix diff for single-token edits or very long lines.
 */
export function computeIntraLineHighlights(
	oldText: string,
	newText: string,
): { oldRanges: IntraLineRange[]; newRanges: IntraLineRange[] } {
	if (oldText === newText) {
		return { oldRanges: [], newRanges: [] }
	}
	if (oldText.length > MAX_INTRALINE_CHARS || newText.length > MAX_INTRALINE_CHARS) {
		const fallback = computeIntraLineDiff(oldText, newText)
		return {
			oldRanges: fallback.oldRange ? [fallback.oldRange] : [],
			newRanges: fallback.newRange ? [fallback.newRange] : [],
		}
	}

	const oldTokens = tokenizeLineForDiff(oldText)
	const newTokens = tokenizeLineForDiff(newText)
	if (oldTokens.length > MAX_INTRALINE_TOKENS || newTokens.length > MAX_INTRALINE_TOKENS) {
		const fallback = computeIntraLineDiff(oldText, newText)
		return {
			oldRanges: fallback.oldRange ? [fallback.oldRange] : [],
			newRanges: fallback.newRange ? [fallback.newRange] : [],
		}
	}

	// Trim common prefix/suffix tokens to minimize DP table size
	let prefix = 0
	while (
		prefix < oldTokens.length &&
		prefix < newTokens.length &&
		oldTokens[prefix]!.text === newTokens[prefix]!.text
	) {
		prefix += 1
	}
	let suffix = 0
	while (
		suffix < oldTokens.length - prefix &&
		suffix < newTokens.length - prefix &&
		oldTokens[oldTokens.length - 1 - suffix]!.text === newTokens[newTokens.length - 1 - suffix]!.text
	) {
		suffix += 1
	}

	const oldMid = oldTokens.slice(prefix, oldTokens.length - suffix)
	const newMid = newTokens.slice(prefix, newTokens.length - suffix)

	// Single-token replacement (e.g. 'legacy' -> 'deterministic' inside quotes): refine to char-level prefix/suffix
	if (oldMid.length <= 1 && newMid.length <= 1) {
		const single = computeIntraLineDiff(oldText, newText)
		return {
			oldRanges: single.oldRange ? [single.oldRange] : [],
			newRanges: single.newRange ? [single.newRange] : [],
		}
	}

	const n = oldMid.length
	const m = newMid.length
	const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			if (oldMid[i]!.text === newMid[j]!.text) {
				dp[i]![j] = dp[i + 1]![j + 1]! + 1
			} else {
				dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
			}
		}
	}

	const oldRanges: IntraLineRange[] = []
	const newRanges: IntraLineRange[] = []
	let i = 0
	let j = 0
	while (i < n && j < m) {
		if (oldMid[i]!.text === newMid[j]!.text) {
			i += 1
			j += 1
		} else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
			oldRanges.push({ start: oldMid[i]!.start, length: oldMid[i]!.length })
			i += 1
		} else {
			newRanges.push({ start: newMid[j]!.start, length: newMid[j]!.length })
			j += 1
		}
	}
	while (i < n) {
		oldRanges.push({ start: oldMid[i]!.start, length: oldMid[i]!.length })
		i += 1
	}
	while (j < m) {
		newRanges.push({ start: newMid[j]!.start, length: newMid[j]!.length })
		j += 1
	}

	const mergedOld = mergeRanges(oldRanges)
	const mergedNew = mergeRanges(newRanges)

	// Suppress noisy full-line glow when nearly the entire line was replaced with unrelated code
	const oldChangedChars = mergedOld.reduce((sum, r) => sum + r.length, 0)
	const newChangedChars = mergedNew.reduce((sum, r) => sum + r.length, 0)
	const oldTrimLen = oldText.trim().length
	const newTrimLen = newText.trim().length
	if (oldTrimLen > 0 && newTrimLen > 0 && oldChangedChars / oldTrimLen > 0.85 && newChangedChars / newTrimLen > 0.85) {
		return { oldRanges: [], newRanges: [] }
	}

	return { oldRanges: mergedOld, newRanges: mergedNew }
}

function computeLineSimilarity(a: string, b: string): number {
	const ta = a.trim()
	const tb = b.trim()
	if (!ta && !tb) return 1
	if (!ta || !tb) return 0
	const tokensA = new Set(ta.split(/\W+/).filter(Boolean))
	const tokensB = new Set(tb.split(/\W+/).filter(Boolean))
	if (tokensA.size === 0 || tokensB.size === 0) {
		let shared = 0
		const maxLen = Math.max(ta.length, tb.length)
		for (let i = 0; i < Math.min(ta.length, tb.length); i++) {
			if (ta.charCodeAt(i) === tb.charCodeAt(i)) shared += 1
		}
		return shared / maxLen
	}
	let intersection = 0
	for (const tok of tokensA) {
		if (tokensB.has(tok)) intersection += 1
	}
	return (2 * intersection) / (tokensA.size + tokensB.size)
}

function applyBlockIntraLineHighlights(delItems: ParsedUnifiedDiffLine[], addItems: ParsedUnifiedDiffLine[]): void {
	if (delItems.length === 0 || addItems.length === 0) return
	if (delItems.length > MAX_PAIRED_BLOCK || addItems.length > MAX_PAIRED_BLOCK) return

	// Same-length blocks pair positionally first if reasonably similar; mismatched blocks use monotonic similarity pairing
	if (delItems.length === addItems.length) {
		for (let k = 0; k < delItems.length; k++) {
			const { oldRanges, newRanges } = computeIntraLineHighlights(delItems[k]!.text, addItems[k]!.text)
			if (oldRanges.length > 0) {
				delItems[k]!.highlights = oldRanges
				delItems[k]!.highlight = oldRanges[0]
			}
			if (newRanges.length > 0) {
				addItems[k]!.highlights = newRanges
				addItems[k]!.highlight = newRanges[0]
			}
		}
		return
	}

	let nextAddStart = 0
	for (let d = 0; d < delItems.length && nextAddStart < addItems.length; d++) {
		let bestAddIdx = -1
		let bestScore = 0.35
		for (let a = nextAddStart; a < addItems.length; a++) {
			const score = computeLineSimilarity(delItems[d]!.text, addItems[a]!.text)
			if (score > bestScore) {
				bestScore = score
				bestAddIdx = a
			}
		}
		if (bestAddIdx !== -1) {
			const { oldRanges, newRanges } = computeIntraLineHighlights(delItems[d]!.text, addItems[bestAddIdx]!.text)
			if (oldRanges.length > 0) {
				delItems[d]!.highlights = oldRanges
				delItems[d]!.highlight = oldRanges[0]
			}
			if (newRanges.length > 0) {
				addItems[bestAddIdx]!.highlights = newRanges
				addItems[bestAddIdx]!.highlight = newRanges[0]
			}
			nextAddStart = bestAddIdx + 1
		}
	}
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
				}
				hunkIndex += 1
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
 * Bounded LRU per-row reveal progress tracker (<= 200 entries) so re-renders during streaming
 * continue smoothly from the exact revealed cursor position without restarting from 0 or
 * wiping active rows when capacity is reached.
 */
class StreamingDiffRevealTracker {
	private readonly revealedByRow = new Map<string, number>()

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
			}
		}
		this.revealedByRow.set(rowId, count)
	}

	public clear(): void {
		this.revealedByRow.clear()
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
