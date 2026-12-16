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

interface IntraLineRange {
	start: number
	length: number
}

export interface ParsedUnifiedDiffLine {
	kind: "meta" | "hunk" | "omitted" | "add" | "del" | "context"
	raw: string
	text: string
	highlight?: IntraLineRange
}

interface CodeDeclaration {
	title: string
	name: string
	line: number
	category: "Action" | "Component" | "Contract" | "Section" | "Module" | "Item"
}

export function parseDiffSummary(text: string): DiffSummary {
	let added = 0
	let removed = 0
	const files: string[] = []
	for (const line of text.split("\n")) {
		if (line.startsWith("+++ ")) {
			const raw = line.slice(4).trim()
			const cleaned = raw.startsWith("b/") ? raw.slice(2) : raw
			if (cleaned && cleaned !== "/dev/null" && !files.includes(cleaned)) {
				files.push(cleaned)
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

/**
 * Parses unified diff text into classified lines with intra-line character highlights
 * for paired deletion/addition blocks (up to 16 paired lines per block).
 */
export function parseUnifiedDiffLines(text: string): ParsedUnifiedDiffLine[] {
	const rawLines = text.split("\n")
	const result: ParsedUnifiedDiffLine[] = []
	let i = 0

	while (i < rawLines.length) {
		const line = rawLines[i]!
		if (
			line.startsWith("diff --git ") ||
			line.startsWith("--- ") ||
			line.startsWith("+++ ") ||
			line.startsWith("index ") ||
			line.startsWith("\\ ")
		) {
			result.push({ kind: "meta", raw: line, text: line })
			i += 1
		} else if (line.startsWith("@@ …")) {
			result.push({ kind: "omitted", raw: line, text: line })
			i += 1
		} else if (line.startsWith("@@")) {
			result.push({ kind: "hunk", raw: line, text: line })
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
			const delCount = delEnd - i
			const addCount = addEnd - delEnd
			const pairedCount = Math.min(delCount, addCount)
			const delItems: ParsedUnifiedDiffLine[] = []
			const addItems: ParsedUnifiedDiffLine[] = []

			for (let d = 0; d < delCount; d++) {
				const raw = rawLines[i + d]!
				delItems.push({ kind: "del", raw, text: raw.slice(1) })
			}
			for (let a = 0; a < addCount; a++) {
				const raw = rawLines[delEnd + a]!
				addItems.push({ kind: "add", raw, text: raw.slice(1) })
			}
			if (pairedCount > 0 && pairedCount <= 16) {
				for (let k = 0; k < pairedCount; k++) {
					const intra = computeIntraLineDiff(delItems[k]!.text, addItems[k]!.text)
					if (intra.oldRange) delItems[k]!.highlight = intra.oldRange
					if (intra.newRange) addItems[k]!.highlight = intra.newRange
				}
			}
			result.push(...delItems, ...addItems)
			i = addEnd
		} else if (line.startsWith("+") && !line.startsWith("+++")) {
			result.push({ kind: "add", raw: line, text: line.slice(1) })
			i += 1
		} else {
			result.push({ kind: "context", raw: line, text: line.startsWith(" ") ? line.slice(1) : line })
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
 * Bounded per-row reveal progress tracker (<= 200 entries) so re-renders during streaming
 * continue smoothly from the exact revealed cursor position without restarting from 0.
 */
class StreamingDiffRevealTracker {
	private readonly revealedByRow = new Map<string, number>()

	public get(rowId: string): number | undefined {
		return this.revealedByRow.get(rowId)
	}

	public record(rowId: string, count: number): void {
		if (this.revealedByRow.size > 200 && !this.revealedByRow.has(rowId)) {
			this.revealedByRow.clear()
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
