/** [LAYER: UI] */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { FileServiceClient } from "@/services/grpc-client"
import { diffPlaybackQueue } from "@/utils/diffPlaybackQueue"
import { streamingDiffRevealTracker } from "@/utils/streamingDiff"
import { StreamingDiffCard } from "./StreamingDiffCard"

vi.mock("@/services/grpc-client", () => ({
	FileServiceClient: {
		openFileRelativePath: vi.fn().mockResolvedValue({}),
	},
}))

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

const MULTI_FILE_DIFF = [
	"diff --git a/src/a.ts b/src/a.ts",
	"--- a/src/a.ts",
	"+++ b/src/a.ts",
	"@@ -1,2 +1,2 @@ export function first() {",
	"-const x = 1",
	"+const x = 2",
	"diff --git a/src/b.ts b/src/b.ts",
	"--- a/src/b.ts",
	"+++ b/src/b.ts",
	"@@ -4,2 +4,2 @@ export function second() {",
	"-const y = 3",
	"+const y = 4",
].join("\n")

describe("StreamingDiffCard", () => {
	beforeEach(() => {
		streamingDiffRevealTracker.clear()
		diffPlaybackQueue.clear()
	})

	it("renders live streaming diff indicator, line numbers, hunk metadata, intra-line highlights, and brief/full toggle", () => {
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
		expect(screen.getByTestId("streaming-diff-stream-bar")).toBeInTheDocument()
		expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("LIVE STREAMING DIFF")
		expect(screen.getByTestId("streaming-diff-stats")).toHaveTextContent("+10")
		expect(screen.getByTestId("streaming-diff-stats")).toHaveTextContent("-1")
		expect(screen.getByTestId("streaming-diff-ratio")).toBeInTheDocument()
		expect(screen.getByTestId("streaming-diff-hunk")).toHaveTextContent("L1–12")
		expect(screen.getByTestId("streaming-diff-hunk")).toHaveTextContent("export function sync()")
		expect(screen.getByTestId("streaming-diff-hunk-stats")).toHaveTextContent("+10")
		expect(screen.getByTestId("streaming-diff-hunk-stats")).toHaveTextContent("-1")
		expect(screen.getAllByTestId("streaming-diff-linenum").length).toBeGreaterThan(0)
		expect(screen.getByTestId("intraline-del")).toHaveTextContent("legacy")
		expect(screen.getByTestId("intraline-del")).toHaveClass("line-through")
		expect(screen.getByTestId("intraline-add")).toHaveTextContent("deterministic")
		expect(screen.getByTestId("intraline-add")).toHaveClass("ring-1")
		expect(screen.getByTestId("streaming-diff-symbol-chip")).toHaveTextContent("sync")
		expect(screen.getByTestId("streaming-caret")).toBeInTheDocument()

		// Toggle from Brief (8 changed lines) to Full
		const toggleBtn = screen.getByTestId("streaming-diff-toggle-btn")
		expect(toggleBtn).toHaveTextContent("Full (+3)")
		fireEvent.click(toggleBtn)
		expect(screen.getByTestId("streaming-diff-body")).toHaveTextContent("const i = 9")
		expect(screen.getByTestId("streaming-diff-toggle-btn")).toHaveTextContent("Brief")
	})

	it("supports line-level steering quote callback and multi-file dividers", () => {
		const onQuoteLine = vi.fn()
		render(
			<StreamingDiffCard
				diffText={MULTI_FILE_DIFF}
				isLive={false}
				onQuoteLine={onQuoteLine}
				reduceMotion
				rowId="test-multifile-1"
			/>,
		)

		const dividers = screen.getAllByTestId("streaming-diff-file-divider")
		expect(dividers).toHaveLength(2)
		expect(dividers[0]).toHaveTextContent("src/a.ts")
		expect(dividers[1]).toHaveTextContent("src/b.ts")

		// Multi-file jump pill bar shows per-file stats
		const filePills = screen.getAllByTestId("streaming-diff-file-pill")
		expect(filePills).toHaveLength(2)
		expect(filePills[0]).toHaveTextContent("a.ts")
		expect(filePills[0]).toHaveTextContent("+1")
		expect(filePills[1]).toHaveTextContent("b.ts")

		// Hunk-level Steer button quotes hunk location and symbol
		const hunkQuoteButtons = screen.getAllByTestId("streaming-diff-quote-hunk-btn")
		fireEvent.click(hunkQuoteButtons[0]!)
		expect(onQuoteLine).toHaveBeenCalledWith("src/a.ts:1 | export function first() {")

		// Collapsing first hunk folds only its lines and keeps second hunk visible
		const hunkToggles = screen.getAllByTestId("streaming-diff-hunk-toggle")
		fireEvent.click(hunkToggles[0]!)
		expect(hunkToggles[0]).toHaveAttribute("aria-expanded", "false")
		expect(hunkToggles[0]).toHaveTextContent("2 lines folded")
		expect(screen.getByTestId("streaming-diff-body")).not.toHaveTextContent("const x = 2")
		expect(screen.getByTestId("streaming-diff-body")).toHaveTextContent("const y = 4")
		// Expand first hunk again for remaining assertions
		fireEvent.click(hunkToggles[0]!)
		expect(screen.getByTestId("streaming-diff-body")).toHaveTextContent("const x = 2")

		const quoteButtons = screen.getAllByTestId("streaming-diff-quote-line-btn")
		expect(quoteButtons.length).toBeGreaterThan(0)
		fireEvent.click(quoteButtons[0]!)
		expect(onQuoteLine).toHaveBeenCalledWith("src/a.ts:1 | -const x = 1")

		// Multi-hunk navigation cycles cleanly across hunks
		const hunkNav = screen.getByTestId("streaming-diff-hunk-nav")
		expect(hunkNav).toHaveTextContent("1/2")
		fireEvent.click(screen.getByTestId("streaming-diff-hunk-next"))
		expect(hunkNav).toHaveTextContent("2/2")
		fireEvent.click(screen.getByTestId("streaming-diff-hunk-prev"))
		expect(hunkNav).toHaveTextContent("1/2")

		// Line wrap toggle switches aria-pressed state
		const wrapBtn = screen.getByTestId("streaming-diff-wrap-btn")
		expect(wrapBtn).toHaveAttribute("aria-pressed", "false")
		fireEvent.click(wrapBtn)
		expect(wrapBtn).toHaveAttribute("aria-pressed", "true")

		// Clicking a line number opens the file at that exact line
		const lineNums = screen.getAllByTestId("streaming-diff-linenum")
		fireEvent.click(lineNums[0]!)
		expect(FileServiceClient.openFileRelativePath).toHaveBeenCalledWith(
			expect.objectContaining({ value: "src/a.ts:1" }),
		)
	})

	it("filters unchanged context lines via the Changes toggle in Full mode", () => {
		const diffWithContext = [
			"--- a/src/ctx.ts",
			"+++ b/src/ctx.ts",
			"@@ -1,4 +1,4 @@ export function run() {",
			" const keepMe = true",
			"-const val = 1",
			"+const val = 2",
			" return val",
		].join("\n")

		render(
			<StreamingDiffCard
				defaultExpanded
				diffText={diffWithContext}
				filePath="src/ctx.ts"
				isLive={false}
				reduceMotion
				rowId="test-ctx-filter"
			/>,
		)

		expect(screen.getByTestId("streaming-diff-body")).toHaveTextContent("const keepMe = true")
		const changesBtn = screen.getByTestId("streaming-diff-changes-only-btn")
		fireEvent.click(changesBtn)
		expect(changesBtn).toHaveAttribute("aria-pressed", "true")
		expect(screen.getByTestId("streaming-diff-body")).not.toHaveTextContent("const keepMe = true")
		expect(screen.getByTestId("streaming-diff-body")).toHaveTextContent("const val = 2")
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
		expect(screen.getByTestId("streaming-diff-applied-badge")).toHaveTextContent("Applied")
		expect(screen.getByTestId("streaming-diff-card")).toHaveAttribute("data-settled", "true")
		expect(screen.queryByTestId("streaming-diff-live-dot")).not.toBeInTheDocument()
	})

	it("buffers freshly completed diffs for simulated real-time playback, advances via rAF, and supports Skip/Replay/remount idempotency", () => {
		const rafCallbacks = new Map<number, FrameRequestCallback>()
		let nextRafId = 1
		let fakeNow = 1000
		const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
			const id = nextRafId++
			rafCallbacks.set(id, cb)
			return id
		})
		const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
			rafCallbacks.delete(id)
		})
		const perfSpy = vi.spyOn(performance, "now").mockImplementation(() => fakeNow)

		const flushFrame = (deltaMs: number) => {
			fakeNow += deltaMs
			const pending = Array.from(rafCallbacks.entries())
			rafCallbacks.clear()
			for (const [, cb] of pending) {
				cb(fakeNow)
			}
		}

		try {
			const { unmount } = render(
				<StreamingDiffCard
					diffText={MULTI_CHANGE_DIFF}
					filePath="src/worker.ts"
					isFreshArrival
					isLive={false}
					reduceMotion={false}
					rowId="test-buffered-fresh"
				/>,
			)

			// Immediately buffered rather than snapping to static view
			expect(screen.getByTestId("streaming-diff-card")).toHaveAttribute("data-animating", "true")
			expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("STREAMING CHANGES")
			expect(screen.getByTestId("streaming-diff-cadence")).toBeInTheDocument()
			expect(screen.getByTestId("streaming-diff-progress")).toBeInTheDocument()
			expect(screen.getByTestId("streaming-diff-pct")).toHaveTextContent("0%")
			expect(screen.getByTestId("streaming-diff-skip-btn")).toBeInTheDocument()

			// Step a few deterministic rAF frames and confirm progressive reveal
			act(() => {
				flushFrame(100)
			})
			const midPct = Number.parseInt(screen.getByTestId("streaming-diff-pct").textContent ?? "0", 10)
			expect(midPct).toBeGreaterThan(0)
			expect(midPct).toBeLessThan(100)

			// Drain remaining buffer via rAF until settled
			act(() => {
				for (let step = 0; step < 40 && rafCallbacks.size > 0; step++) {
					flushFrame(120)
				}
			})
			expect(screen.getByTestId("streaming-diff-card")).not.toHaveAttribute("data-animating")
			expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("BRIEF DIFF")
			expect(screen.getByTestId("streaming-diff-applied-badge")).toHaveTextContent("Applied")
			expect(screen.getByTestId("streaming-diff-replay-btn")).toBeInTheDocument()

			// Remounting the same rowId must NOT re-animate already-watched diffs
			unmount()
			render(
				<StreamingDiffCard
					diffText={MULTI_CHANGE_DIFF}
					filePath="src/worker.ts"
					isFreshArrival
					isLive={false}
					reduceMotion={false}
					rowId="test-buffered-fresh"
				/>,
			)
			expect(screen.getByTestId("streaming-diff-card")).not.toHaveAttribute("data-animating")
			expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("BRIEF DIFF")

			// Replay restarts buffered playback, and Skip reveals immediately
			fireEvent.click(screen.getByTestId("streaming-diff-replay-btn"))
			expect(screen.getByTestId("streaming-diff-card")).toHaveAttribute("data-animating", "true")
			expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("STREAMING CHANGES")

			fireEvent.click(screen.getByTestId("streaming-diff-skip-btn"))
			expect(screen.getByTestId("streaming-diff-card")).not.toHaveAttribute("data-animating")
			expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("BRIEF DIFF")
			expect(screen.getByTestId("streaming-diff-applied-badge")).toHaveTextContent("Applied")
		} finally {
			rafSpy.mockRestore()
			cancelSpy.mockRestore()
			perfSpy.mockRestore()
		}
	})

	it("continues buffered animation smoothly when a live diff completes before playback finishes (including empty placeholder arrival)", () => {
		const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1)
		const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined)
		try {
			const { rerender } = render(
				<StreamingDiffCard
					diffText=""
					filePath="src/fast.ts"
					isFreshArrival
					isLive
					reduceMotion={false}
					rowId="test-fast-complete"
				/>,
			)

			// Backend completes in 5ms with the full diff payload in one shot
			rerender(
				<StreamingDiffCard
					diffText={MULTI_CHANGE_DIFF}
					filePath="src/fast.ts"
					isFreshArrival
					isLive={false}
					reduceMotion={false}
					rowId="test-fast-complete"
				/>,
			)

			expect(screen.getByTestId("streaming-diff-card")).toHaveAttribute("data-animating", "true")
			expect(screen.getByTestId("streaming-diff-badge")).toHaveTextContent("STREAMING CHANGES")
			expect(screen.getByTestId("streaming-diff-skip-btn")).toBeInTheDocument()
		} finally {
			rafSpy.mockRestore()
			cancelSpy.mockRestore()
		}
	})

	it("queues simultaneous fresh diffs sequentially, shows plain-English narratives, and hands off cleanly on Skip / Skip all", () => {
		const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1)
		const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined)
		try {
			const diffA = [
				"--- a/src/first.ts",
				"+++ b/src/first.ts",
				"@@ -10,2 +10,2 @@ export function loadAuth() {",
				"-const timeout = 1000",
				"+const timeout = 5000",
			].join("\n")
			const diffB = [
				"--- a/src/second.ts",
				"+++ b/src/second.ts",
				"@@ -20,1 +20,2 @@ export function saveAuth() {",
				"+const cached = true",
			].join("\n")

			render(
				<div>
					<StreamingDiffCard
						activityMessage="Increase auth timeout guard"
						diffText={diffA}
						filePath="src/first.ts"
						isFreshArrival
						isLive={false}
						reduceMotion={false}
						rowId="burst-1"
					/>
					<StreamingDiffCard
						diffText={diffB}
						filePath="src/second.ts"
						isFreshArrival
						isLive={false}
						reduceMotion={false}
						rowId="burst-2"
					/>
				</div>,
			)

			const cards = screen.getAllByTestId("streaming-diff-card")
			const badges = screen.getAllByTestId("streaming-diff-badge")
			const narratives = screen.getAllByTestId("streaming-diff-narrative")

			// Plain-English narratives visible immediately on both cards
			expect(narratives[0]).toHaveTextContent("Increase auth timeout guard")
			expect(narratives[1]).toHaveTextContent("Added 1 line in saveAuth")

			// Card 1 streams actively while Card 2 sits calmly in queued preview (zero barrage!)
			expect(cards[0]).toHaveAttribute("data-animating", "true")
			expect(cards[0]).not.toHaveAttribute("data-queued")
			expect(badges[0]).toHaveTextContent("STREAMING 1 OF 2")

			expect(cards[1]).toHaveAttribute("data-queued", "true")
			expect(cards[1]).not.toHaveAttribute("data-animating")
			expect(badges[1]).toHaveTextContent("QUEUED · #2 OF 2")
			expect(screen.getByTestId("streaming-diff-queued-preview")).toBeInTheDocument()

			// Skipping Card 1 settles Card 1 and immediately starts streaming Card 2
			fireEvent.click(screen.getByTestId("streaming-diff-skip-btn"))
			expect(cards[0]).not.toHaveAttribute("data-animating")
			expect(cards[1]).not.toHaveAttribute("data-queued")
			expect(cards[1]).toHaveAttribute("data-animating", "true")
			expect(screen.getAllByTestId("streaming-diff-badge")[1]).toHaveTextContent("STREAMING 2 OF 2")

			// Skipping Card 2 settles everything
			fireEvent.click(screen.getByTestId("streaming-diff-skip-btn"))
			expect(cards[1]).not.toHaveAttribute("data-animating")
			expect(diffPlaybackQueue.getSnapshot().totalCount).toBe(0)
		} finally {
			rafSpy.mockRestore()
			cancelSpy.mockRestore()
		}
	})
})
