/** [LAYER: UI] */
import type { ParsedUnifiedDiffLine } from "./streamingDiff"

export interface DiffIntentSummary {
	verb: "Added" | "Removed" | "Replaced" | "Updated" | "Created"
	headline: string
	hunkCount: number
	lineRangeLabel?: string
	touchedSymbols: string[]
	added: number
	removed: number
}

const DECL_SYMBOL_REGEX =
	/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:pub(?:\([^)]*\))?\s+)?(?:function|fn|def|func|class|interface|type|struct|enum|trait|const|let)\s+([\w$]+)/

function extractSymbolFromHunkOrLine(raw?: string): string | null {
	if (!raw) return null
	const trimmed = raw.trim()
	if (!trimmed) return null
	const m = DECL_SYMBOL_REGEX.exec(trimmed)
	if (m?.[1]) return m[1]
	const fallback = /(?:function|fn|def|func|class|interface|type|struct|enum|trait|impl)\s+([\w$.]+)/.exec(trimmed)
	return fallback?.[1] ?? null
}

/**
 * Synthesizes a deterministic, plain-English "what changed" narrative directly from parsed diff
 * hunks and added/removed lines so users immediately understand an edit before reading raw diff syntax.
 */
export function summarizeDiffIntent(
	parsedLines: ParsedUnifiedDiffLine[],
	options?: {
		filePath?: string
		files?: string[]
		isNewFile?: boolean
		totalAdded?: number
		totalRemoved?: number
	},
): DiffIntentSummary {
	let added = 0
	let removed = 0
	let hunkCount = 0
	let minLine: number | undefined
	let maxLine: number | undefined
	const symbols: string[] = []
	const seenSymbols = new Set<string>()
	const pushSymbol = (sym: string | null) => {
		if (!sym || seenSymbols.has(sym) || symbols.length >= 3) return
		seenSymbols.add(sym)
		symbols.push(sym)
	}

	for (const line of parsedLines) {
		if (line.kind === "hunk") {
			hunkCount += 1
			pushSymbol(extractSymbolFromHunkOrLine(line.hunkInfo?.symbol))
		} else if (line.kind === "add") {
			added += 1
			if (line.newLine !== undefined) {
				minLine = minLine === undefined ? line.newLine : Math.min(minLine, line.newLine)
				maxLine = maxLine === undefined ? line.newLine : Math.max(maxLine, line.newLine)
			}
			pushSymbol(extractSymbolFromHunkOrLine(line.text))
		} else if (line.kind === "del") {
			removed += 1
			if (line.oldLine !== undefined) {
				minLine = minLine === undefined ? line.oldLine : Math.min(minLine, line.oldLine)
				maxLine = maxLine === undefined ? line.oldLine : Math.max(maxLine, line.oldLine)
			}
			pushSymbol(extractSymbolFromHunkOrLine(line.text))
		}
	}

	const finalAdded = options?.totalAdded ?? added
	const finalRemoved = options?.totalRemoved ?? removed
	const fileCount = options?.files?.length ?? 0
	const shortFile = (options?.filePath || options?.files?.[0] || "file").split("/").pop() || "file"
	const lineRangeLabel =
		minLine !== undefined ? (maxLine !== undefined && maxLine > minLine ? `L${minLine}–L${maxLine}` : `L${minLine}`) : undefined

	const verb: DiffIntentSummary["verb"] = options?.isNewFile
		? "Created"
		: finalAdded > 0 && finalRemoved === 0
			? "Added"
			: finalRemoved > 0 && finalAdded === 0
				? "Removed"
				: finalAdded > 0 && finalRemoved > 0 && hunkCount <= 1 && Math.abs(finalAdded - finalRemoved) <= 3
					? "Replaced"
					: "Updated"

	let headline: string
	if (options?.isNewFile) {
		headline =
			symbols.length > 0
				? `Created ${shortFile} with ${symbols.join(", ")}`
				: `Created ${shortFile} (${finalAdded} ${finalAdded === 1 ? "line" : "lines"})`
	} else if (fileCount > 1 && options?.files) {
		const names = options.files.slice(0, 3).map((f) => f.split("/").pop() || f)
		const suffix = fileCount > 3 ? ` +${fileCount - 3} more` : ""
		headline = `Updated ${fileCount} files (${names.join(", ")}${suffix})`
	} else if (symbols.length > 0) {
		const symText = symbols.join(", ")
		if (verb === "Added") headline = `Added ${finalAdded} ${finalAdded === 1 ? "line" : "lines"} in ${symText}`
		else if (verb === "Removed") headline = `Removed ${finalRemoved} ${finalRemoved === 1 ? "line" : "lines"} in ${symText}`
		else if (verb === "Replaced") headline = `Updated ${symText} (${finalRemoved} → ${finalAdded} lines)`
		else headline = `Updated ${symText}`
	} else if (verb === "Added") {
		headline = `Inserted ${finalAdded} ${finalAdded === 1 ? "line" : "lines"} in ${shortFile}`
	} else if (verb === "Removed") {
		headline = `Removed ${finalRemoved} ${finalRemoved === 1 ? "line" : "lines"} from ${shortFile}`
	} else if (verb === "Replaced") {
		headline = `Replaced ${finalRemoved} ${finalRemoved === 1 ? "line" : "lines"} with ${finalAdded} in ${shortFile}`
	} else {
		headline = hunkCount > 1 ? `Updated ${hunkCount} sections in ${shortFile}` : `Updated ${shortFile}`
	}

	return {
		verb,
		headline,
		hunkCount,
		lineRangeLabel,
		touchedSymbols: symbols,
		added: finalAdded,
		removed: finalRemoved,
	}
}
