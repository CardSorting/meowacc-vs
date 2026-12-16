/** [LAYER: UI] */
import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { streamingDiffRevealTracker } from "@/utils/streamingDiff"
import { StreamingDiffCard } from "./StreamingDiffCard"

const MULTI_CHANGE_DIFF = [
	"--- a/src/worker.ts",
	"+++ b/src/worker.ts",
	"@@ -1,12 +1,12 @@ export function sync() {",
	"-const mode = 'legacy'",
	"+const mode = 'deterministic'",
	"+const a = 1",
	"+const b = 2",
	"+const c = 3",
	"+const d = 4",
	"+const e = 5",
	"+const f = 6",
	"+const g = 7",
	"+const h = 8",
	"+const i = 9",
].join("\n")

describe("StreamingDiffCard", () => {
	beforeEach(() => {
		streamingDiffRevealTracker.clear()
	})

	it("renders live streaming diff indicator, intra-line highlights, and brief/full toggle", () => {
		render(
			<StreamingDiffCard
				diffText={MULTI_CHANGE_DIFF}
				filePath="src/worker.ts"
				isLive
				reduceMotion
				rowId="test-live-1"
			/>,
		)

		expect(screen.getByTestId("streaming-diff-live-dot")).toBeInTheDocument()
		expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("LIVE STREAMING DIFF")
		expect(screen.getByTestId("streaming-diff-stats")).toHaveTextContent("+10")
		expect(screen.getByTestId("streaming-diff-stats")).toHaveTextContent("-1")
		expect(screen.getByTestId("intraline-del")).toHaveTextContent("legacy")
		expect(screen.getByTestId("intraline-add")).toHaveTextContent("deterministic")
		expect(screen.getByTestId("streaming-caret")).toBeInTheDocument()

		// Toggle from Brief (8 changed lines) to Full
		const toggleBtn = screen.getByTestId("streaming-diff-toggle-btn")
		expect(toggleBtn).toHaveTextContent("Full (+3)")
		fireEvent.click(toggleBtn)
		expect(screen.getByTestId("streaming-diff-body")).toHaveTextContent("const i = 9")
		expect(screen.getByTestId("streaming-diff-toggle-btn")).toHaveTextContent("Brief")
	})

	it("switches to BRIEF DIFF when completed and supports selection hold + follow output resume", () => {
		const { rerender } = render(
			<StreamingDiffCard
				diffText={MULTI_CHANGE_DIFF}
				filePath="src/worker.ts"
				isLive
				reduceMotion
				rowId="test-hold-1"
			/>,
		)

		// Simulate scroll up while live -> pauses follow output and reveals Follow output button
		const body = screen.getByTestId("streaming-diff-body")
		Object.defineProperty(body, "scrollHeight", { value: 400, configurable: true })
		Object.defineProperty(body, "clientHeight", { value: 100, configurable: true })
		Object.defineProperty(body, "scrollTop", { value: 10, writable: true, configurable: true })
		fireEvent.scroll(body)

		expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("READING EARLIER OUTPUT")
		fireEvent.click(screen.getByTestId("streaming-diff-follow-btn"))
		expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("LIVE STREAMING DIFF")

		// Transition to completed state
		rerender(
			<StreamingDiffCard
				diffText={MULTI_CHANGE_DIFF}
				filePath="src/worker.ts"
				isLive={false}
				reduceMotion
				rowId="test-hold-1"
			/>,
		)
		expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("BRIEF DIFF")
		expect(screen.queryByTestId("streaming-diff-live-dot")).not.toBeInTheDocument()
	})
})
