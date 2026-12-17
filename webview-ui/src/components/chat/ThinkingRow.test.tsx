/** [LAYER: UI] */
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { ThinkingRow } from "./ThinkingRow"

describe("ThinkingRow", () => {
	it("renders streaming title styling, live dot, and expanded reasoning content", () => {
		render(
			<ThinkingRow
				isExpanded={true}
				isStreaming={true}
				isVisible={true}
				reasoningContent="Inspecting files..."
				showTitle={true}
				title="Thinking..."
			/>,
		)

		const title = screen.getByText("Thinking...")
		expect(title).toBeInTheDocument()
		expect(title).toHaveClass("animate-shimmer")
		expect(screen.getByTestId("thinking-live-dot")).toBeInTheDocument()
		expect(screen.getByTestId("thinking-stream-bar")).toBeInTheDocument()
		expect(screen.getByText("Inspecting files...")).toBeInTheDocument()
	})

	it("applies soft top scroll-fade mask for multi-line live thinking streams", () => {
		render(
			<ThinkingRow
				isExpanded={true}
				isStreaming={true}
				isVisible={true}
				reasoningContent={"Line 1\nLine 2\nLine 3\nLine 4"}
				showTitle={true}
				title="Thinking..."
			/>,
		)

		expect(screen.getByTestId("thinking-content")).toHaveClass("lumi-stream-fade-top")
	})

	it("allows user to collapse while streaming and shows latest thought preview", () => {
		render(
			<ThinkingRow
				isExpanded={true}
				isStreaming={true}
				isVisible={true}
				reasoningContent={"Checking parser\nAligning token highlights"}
				showTitle={true}
				title="Thinking..."
			/>,
		)

		expect(screen.getByTestId("thinking-content")).toBeInTheDocument()
		fireEvent.click(screen.getByText("Thinking..."))
		expect(screen.queryByTestId("thinking-content")).not.toBeInTheDocument()
		expect(screen.getByTestId("thinking-preview")).toHaveTextContent("Aligning token highlights")
	})

	it("pauses auto-scroll and shows Follow thinking button when user scrolls up during streaming", () => {
		render(
			<ThinkingRow
				isExpanded={true}
				isStreaming={true}
				isVisible={true}
				reasoningContent="Long streaming thought content"
				showTitle={true}
				title="Thinking..."
			/>,
		)

		const content = screen.getByTestId("thinking-content")
		Object.defineProperty(content, "scrollHeight", { value: 300, configurable: true })
		Object.defineProperty(content, "clientHeight", { value: 120, configurable: true })
		Object.defineProperty(content, "scrollTop", { value: 10, writable: true, configurable: true })
		fireEvent.scroll(content)

		const followBtn = screen.getByTestId("thinking-follow-btn")
		expect(followBtn).toBeInTheDocument()
		fireEvent.click(followBtn)
		expect(screen.queryByTestId("thinking-follow-btn")).not.toBeInTheDocument()
	})

	it("calls onToggle when header is clicked after streaming finishes", () => {
		const onToggle = vi.fn()

		render(
			<ThinkingRow
				isExpanded={false}
				isVisible={true}
				onToggle={onToggle}
				reasoningContent="some reasoning"
				showTitle={true}
			/>,
		)

		fireEvent.click(screen.getByText("Working…"))
		expect(onToggle).toHaveBeenCalledTimes(1)
	})
})
