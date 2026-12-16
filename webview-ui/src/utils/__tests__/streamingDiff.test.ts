/** [LAYER: UI] */
import { describe, expect, it } from "vitest"
import {
	compressDiffPreview,
	computeIntraLineDiff,
	extractCodeDeclarations,
	isUnifiedDiff,
	nextTokenBoundary,
	parseDiffSummary,
	parseUnifiedDiffLines,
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

	it("computes exact prefix/suffix intra-line highlights for paired edits", () => {
		const intra = computeIntraLineDiff("const limit = 10", "const limit = 25")
		expect(intra.oldRange).toEqual({ start: 14, length: 2 })
		expect(intra.newRange).toEqual({ start: 14, length: 2 })

		const parsed = parseUnifiedDiffLines(SAMPLE_DIFF)
		const delLine = parsed.find((l) => l.kind === "del")
		const addLine = parsed.find((l) => l.kind === "add")
		expect(delLine?.highlight).toEqual({ start: 14, length: 2 })
		expect(addLine?.highlight).toEqual({ start: 14, length: 2 })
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
})
