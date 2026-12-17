/** [LAYER: PLUMBING] */

export function parseFilePathWithLine(raw: string): { filePath: string; line?: number } {
	const trimmed = raw.trim()
	const match = /^(.+):(\d+)$/.exec(trimmed)
	if (!match) {
		return { filePath: trimmed }
	}
	const parsed = Number.parseInt(match[2]!, 10)
	if (!Number.isFinite(parsed) || parsed <= 0) {
		return { filePath: trimmed }
	}
	return { filePath: match[1]!, line: parsed }
}
