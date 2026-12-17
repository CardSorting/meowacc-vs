/** [LAYER: UI] */
import { describe, expect, it } from "vitest"
import { summarizeDiffIntent } from "../diffIntentSummary"
import {
	compressDiffPreview,
	compressParsedDiffLines,
	computeBufferedPlaybackDurationMs,
	computeIntraLineDiff,
	computeIntraLineHighlights,
	extractCodeDeclarations,
	isUnifiedDiff,
	nextBufferedRevealOffset,
	nextTokenBoundary,
	parseDiffSummary,
	parseUnifiedDiffLines,
	sliceParsedDiffLines,
	streamingDiffRevealTracker,
} from "../streamingDiff"

const SAMPLE_DIFF = [
	"--- a/src/engine.ts",
	"+++ b/src/engine.ts",
	"@@ -10,4 +10,5 @@ export function runTurn() {",
	" const keep = true",
	"-const limit = 10",
	"+const limit = 25",
	"+const deterministic = true",
].join("\n")

describe("streamingDiff engine", () => {
	it("detects unified diffs and computes accurate summary counts", () => {
		expect(isUnifiedDiff(SAMPLE_DIFF)).toBe(true)
		expect(isUnifiedDiff("plain code without diff headers")).toBe(false)
		expect(parseDiffSummary(SAMPLE_DIFF)).toEqual({
			added: 2,
			removed: 1,
			files: ["src/engine.ts"],
		})
	})

	it("tracks exact old/new line numbers, hunk coordinates, and file paths", () => {
		const parsed = parseUnifiedDiffLines(SAMPLE_DIFF)
		const hunk = parsed.find((l) => l.kind === "hunk")
		expect(hunk?.hunkInfo).toEqual({
			oldStart: 10,
			oldCount: 4,
			newStart: 10,
			newCount: 5,
			symbol: "export function runTurn() {",
			hunkIndex: 0,
			added: 2,
			removed: 1,
		})

		const contextLine = parsed.find((l) => l.kind === "context")
		expect(contextLine?.oldLine).toBe(10)
		expect(contextLine?.newLine).toBe(10)

		const delLine = parsed.find((l) => l.kind === "del")
		expect(delLine?.oldLine).toBe(11)
		expect(delLine?.newLine).toBeUndefined()
		expect(delLine?.filePath).toBe("src/engine.ts")

		const addLines = parsed.filter((l) => l.kind === "add")
		expect(addLines.map((l) => l.newLine)).toEqual([11, 12])
	})

	it("compresses unified diffs to changed lines with hunk context and omitted count", () => {
		const bigLines = ["--- a/src/a.ts", "+++ b/src/a.ts", "@@ -1,12 +1,12 @@ fn demo()"]
		for (let i = 1; i <= 12; i++) {
			bigLines.push(`+line_${i}`)
		}
		const compressed = compressDiffPreview(bigLines.join("\n"), 8)
		expect(compressed.totalChangedLines).toBe(12)
		expect(compressed.omittedLines).toBe(4)
		expect(compressed.preview).toContain("@@ fn demo() @@")
		expect(compressed.preview).toContain("+line_8")
		expect(compressed.preview).not.toContain("+line_9")
		expect(compressed.preview).toContain("4 more changed line(s)")
	})

	it("compresses parsed diff lines while preserving line numbers and context radius", () => {
		const parsed = parseUnifiedDiffLines(SAMPLE_DIFF)
		const compressed = compressParsedDiffLines(parsed, 8, 1)
		expect(compressed.omittedLines).toBe(0)
		expect(compressed.totalChangedLines).toBe(3)
		const context = compressed.lines.find((l) => l.kind === "context")
		expect(context?.oldLine).toBe(10)
		expect(context?.text).toBe("const keep = true")
		const add = compressed.lines.find((l) => l.kind === "add")
		expect(add?.newLine).toBe(11)
	})

	it("computes exact prefix/suffix and multi-span token-level intra-line highlights", () => {
		const intra = computeIntraLineDiff("const limit = 10", "const limit = 25")
		expect(intra.oldRange).toEqual({ start: 14, length: 2 })
		expect(intra.newRange).toEqual({ start: 14, length: 2 })

		const parsed = parseUnifiedDiffLines(SAMPLE_DIFF)
		const delLine = parsed.find((l) => l.kind === "del")
		const addLine = parsed.find((l) => l.kind === "add")
		expect(delLine?.highlight).toEqual({ start: 14, length: 2 })
		expect(addLine?.highlight).toEqual({ start: 14, length: 2 })

		// Multi-token edit highlights only the two changed tokens, not the unchanged middle
		const multi = computeIntraLineHighlights("const alpha = fetchOne(id, cache)", "const beta = fetchTwo(id, cache)")
		expect(multi.oldRanges.length).toBe(2)
		expect(multi.newRanges.length).toBe(2)
		expect("const alpha = fetchOne(id, cache)".slice(multi.oldRanges[0]!.start, multi.oldRanges[0]!.start + multi.oldRanges[0]!.length)).toBe("alpha")
		expect("const alpha = fetchOne(id, cache)".slice(multi.oldRanges[1]!.start, multi.oldRanges[1]!.start + multi.oldRanges[1]!.length)).toBe("fetchOne")

		// Whole-line unrelated rewrite suppresses full-line highlight noise
		const unrelated = computeIntraLineHighlights("return computeAlpha(x)", "export interface CompletelyDifferent {}")
		expect(unrelated.oldRanges).toEqual([])
		expect(unrelated.newRanges).toEqual([])
	})

	it("pairs mismatched del/add blocks by similarity rather than blind index", () => {
		const diff = [
			"--- a/src/a.ts",
			"+++ b/src/a.ts",
			"@@ -1,2 +1,3 @@",
			"-const timeoutMs = 1000",
			"+// Guard against slow hosts",
			"+const timeoutMs = 5000",
		].join("\n")
		const parsed = parseUnifiedDiffLines(diff)
		const delLine = parsed.find((l) => l.kind === "del")
		const commentAdd = parsed.find((l) => l.kind === "add" && l.text.startsWith("//"))
		const modifiedAdd = parsed.find((l) => l.kind === "add" && l.text.includes("timeoutMs"))
		expect(commentAdd?.highlights).toBeUndefined()
		expect(delLine?.highlight).toEqual({ start: 18, length: 1 })
		expect(modifiedAdd?.highlight).toEqual({ start: 18, length: 1 })
	})

	it("slices pre-parsed diff lines to a reveal char budget and clamps intra-line highlights cleanly", () => {
		const parsed = parseUnifiedDiffLines(SAMPLE_DIFF).filter((l) => l.kind !== "meta")
		// Reveal through the middle of "-const limit = 10" (first line "const keep = true" = 17+1=18 chars, then 15 chars of del line)
		const sliced = sliceParsedDiffLines(parsed, 18 + 15)
		expect(sliced.map((l) => l.kind)).toEqual(["hunk", "context", "del"])
		const partialDel = sliced[2]!
		expect(partialDel.text).toBe("const limit = 1")
		expect(partialDel.highlight).toEqual({ start: 14, length: 1 })
	})

	it("computes bounded human-readable buffered playback duration and pauses cleanly on newlines", () => {
		expect(computeBufferedPlaybackDurationMs(0)).toBe(0)
		expect(computeBufferedPlaybackDurationMs(40)).toBeGreaterThanOrEqual(950)
		expect(computeBufferedPlaybackDurationMs(5000)).toBe(3200)

		const sample = "const a = 1\nconst b = 2\n"
		// Mid-line budget stops cleanly on a token delimiter without splitting identifiers
		const midLineStop = nextBufferedRevealOffset(sample, 0, sample.length, 300)
		expect(midLineStop).toBeGreaterThan(0)
		expect(midLineStop).toBeLessThan(sample.indexOf("\n"))
		// Larger frame budget that spans past the first line still pauses cleanly on the first newline
		const firstLineStop = nextBufferedRevealOffset(sample, 0, sample.length, 650)
		expect(sample.slice(0, firstLineStop)).toBe("const a = 1\n")
		const secondLineStop = nextBufferedRevealOffset(sample, firstLineStop, sample.length, 650)
		expect(sample.slice(firstLineStop, secondLineStop)).toBe("const b = 2\n")
	})

	it("tracks completed rows in StreamingDiffRevealTracker and supports resetRow", () => {
		streamingDiffRevealTracker.clear()
		expect(streamingDiffRevealTracker.hasCompleted("row-alpha")).toBe(false)
		streamingDiffRevealTracker.markCompleted("row-alpha")
		expect(streamingDiffRevealTracker.hasCompleted("row-alpha")).toBe(true)
		streamingDiffRevealTracker.resetRow("row-alpha")
		expect(streamingDiffRevealTracker.hasCompleted("row-alpha")).toBe(false)
		streamingDiffRevealTracker.clear()
	})

	it("evicts only the oldest entry on LRU overflow in StreamingDiffRevealTracker", () => {
		streamingDiffRevealTracker.clear()
		for (let i = 0; i < 200; i++) {
			streamingDiffRevealTracker.record(`row-${i}`, i + 1)
		}
		// Touch row-0 so row-1 becomes the oldest
		expect(streamingDiffRevealTracker.get("row-0")).toBe(1)
		streamingDiffRevealTracker.record("row-200", 201)

		expect(streamingDiffRevealTracker.get("row-1")).toBeUndefined()
		expect(streamingDiffRevealTracker.get("row-0")).toBe(1)
		expect(streamingDiffRevealTracker.get("row-199")).toBe(200)
		expect(streamingDiffRevealTracker.get("row-200")).toBe(201)
		streamingDiffRevealTracker.clear()
	})

	it("advances adaptive token boundaries cleanly on code delimiters", () => {
		const text = "export function computeDelta(a, b) { return a + b }"
		const next1 = nextTokenBoundary(text, 0, text.length)
		expect(next1).toBeGreaterThanOrEqual(2)
		expect(next1).toBeLessThanOrEqual(14)
		expect(nextTokenBoundary(text, text.length, 0)).toBe(text.length)
	})

	it("extracts lexical code declarations across TypeScript and Rust", () => {
		const tsDecls = extractCodeDeclarations("export interface Foo {}\nexport async function bar() {}\n", "src/a.ts")
		expect(tsDecls.map((d) => [d.name, d.category, d.line])).toEqual([
			["Foo", "Contract", 1],
			["bar", "Action", 2],
		])

		const rsDecls = extractCodeDeclarations("pub struct Engine {}\npub async fn tick() {}\n", "src/lib.rs")
		expect(rsDecls.map((d) => [d.name, d.category, d.line])).toEqual([
			["Engine", "Component", 1],
			["tick", "Action", 2],
		])
	})

	it("synthesizes plain-English diff intent narratives for single-file, symbol, new-file, and multi-file diffs", () => {
		const single = summarizeDiffIntent(parseUnifiedDiffLines(SAMPLE_DIFF), { filePath: "src/app.ts" })
		expect(single.verb).toBe("Replaced")
		expect(single.headline).toContain("run")
		expect(single.lineRangeLabel).toBe("L11–L12")

		const addedOnly = summarizeDiffIntent(
			parseUnifiedDiffLines("--- a/src/new.ts\n+++ b/src/new.ts\n@@ -0,0 +1,2 @@\n+export function greet() {}\n+return 1"),
			{ filePath: "src/new.ts", isNewFile: true },
		)
		expect(addedOnly.verb).toBe("Created")
		expect(addedOnly.headline).toContain("Created new.ts with greet")

		const multi = summarizeDiffIntent(parseUnifiedDiffLines(SAMPLE_DIFF), {
			files: ["src/a.ts", "src/b.ts", "src/c.ts"],
		})
		expect(multi.headline).toContain("Updated 3 files (a.ts, b.ts, c.ts)")
	})
})
