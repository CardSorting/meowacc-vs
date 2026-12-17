/** [LAYER: UI] */

export interface IntraLineRange {
	start: number
	length: number
}

const MAX_INTRALINE_CHARS = 400
const MAX_INTRALINE_TOKENS = 64
const MAX_PAIRED_BLOCK = 16

interface TextToken {
	text: string
	start: number
	length: number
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

interface HighlightableDiffItem {
	text: string
	highlight?: IntraLineRange
	highlights?: IntraLineRange[]
}

export function applyBlockIntraLineHighlights(delItems: HighlightableDiffItem[], addItems: HighlightableDiffItem[]): void {
	if (delItems.length === 0 || addItems.length === 0) return
	if (delItems.length > MAX_PAIRED_BLOCK || addItems.length > MAX_PAIRED_BLOCK) return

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
