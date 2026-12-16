/** [LAYER: UI] */
import type { FuseResult } from "fuse.js"

export interface HighlightSegment {
	text: string
	highlighted: boolean
}

function mergeRegions(regions: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
	if (regions.length === 0) {
		return []
	}

	const sorted = regions.map(([start, end]): [number, number] => [start, end]).sort((a, b) => a[0] - b[0])
	const merged: Array<[number, number]> = [sorted[0]]

	for (let i = 1; i < sorted.length; i++) {
		const last = merged[merged.length - 1]
		const current = sorted[i]
		if (current[0] <= last[1] + 1) {
			last[1] = Math.max(last[1], current[1])
		} else {
			merged.push(current)
		}
	}

	return merged
}

/**
 * Splits `text` into safe, non-HTML segments for React rendering without `dangerouslySetInnerHTML`.
 */
export function buildHighlightSegments(
	text: string,
	regions: ReadonlyArray<readonly [number, number]> = [],
): HighlightSegment[] {
	if (!text) {
		return []
	}
	const merged = mergeRegions(regions)
	if (merged.length === 0) {
		return [{ text, highlighted: false }]
	}

	const segments: HighlightSegment[] = []
	let cursor = 0

	for (const [start, end] of merged) {
		const clampedStart = Math.max(cursor, Math.min(start, text.length))
		const clampedEnd = Math.max(clampedStart, Math.min(end + 1, text.length))
		if (clampedStart > cursor) {
			segments.push({ text: text.slice(cursor, clampedStart), highlighted: false })
		}
		if (clampedEnd > clampedStart) {
			segments.push({ text: text.slice(clampedStart, clampedEnd), highlighted: true })
		}
		cursor = clampedEnd
	}

	if (cursor < text.length) {
		segments.push({ text: text.slice(cursor), highlighted: false })
	}

	return segments
}

export function highlightFuseMatches<T extends { id: string }>(
	fuseResults: FuseResult<T>[],
	matchKey = "id",
): Array<T & { segments: HighlightSegment[] }> {
	return fuseResults
		.filter(({ matches }) => Boolean(matches?.length))
		.map(({ item, matches }) => {
			const targetMatch = matches?.find((m) => m.key === matchKey && typeof m.value === "string" && m.indices)
			const segments = targetMatch?.indices
				? buildHighlightSegments(targetMatch.value ?? item.id, targetMatch.indices)
				: [{ text: item.id, highlighted: false }]
			return { ...item, segments }
		})
}
