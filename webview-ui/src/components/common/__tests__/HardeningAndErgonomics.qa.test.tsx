/** [LAYER: UI] */
import type { HistoryItem } from "@shared/HistoryItem"
import { fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { groupMessages } from "@/components/chat/chat-view/utils/messageUtils"
import { Tab, TabContent, TabList, TabTrigger } from "@/components/common/Tab"
import ViewErrorBoundary from "@/components/common/ViewErrorBoundary"
import { InlineHistoryPanel } from "@/components/history/InlineHistoryPanel"
import { useAppKeyboardShortcuts } from "@/hooks/useAppKeyboardShortcuts"
import { buildHighlightSegments } from "@/utils/highlight"

const historyMocks = vi.hoisted(() => ({
	taskHistory: [] as HistoryItem[],
	navigateToChat: vi.fn(),
	showTaskWithId: vi.fn(),
	toggleTaskFavorite: vi.fn(),
	deleteTasksWithIds: vi.fn(),
	clearTask: vi.fn(),
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({
		taskHistory: historyMocks.taskHistory,
		navigateToChat: historyMocks.navigateToChat,
	}),
}))

vi.mock("@/services/grpc-client", () => ({
	TaskServiceClient: {
		showTaskWithId: (...args: unknown[]) => historyMocks.showTaskWithId(...args),
		toggleTaskFavorite: (...args: unknown[]) => historyMocks.toggleTaskFavorite(...args),
		deleteTasksWithIds: (...args: unknown[]) => historyMocks.deleteTasksWithIds(...args),
		clearTask: (...args: unknown[]) => historyMocks.clearTask(...args),
	},
}))

vi.mock("react-virtuoso", () => ({
	Virtuoso: ({ data, itemContent }: { data: unknown[]; itemContent: (index: number) => React.ReactNode }) => (
		<div data-testid="mock-virtuoso">{data.map((_, i) => <div key={i}>{itemContent(i)}</div>)}</div>
	),
}))

describe("ViewErrorBoundary resilience", () => {
	let consoleErrorSpy: ReturnType<typeof vi.spyOn>

	beforeEach(() => {
		consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
	})

	afterEach(() => {
		consoleErrorSpy.mockRestore()
	})

	it("isolates a throwing view, allows retry, and supports returning to chat", () => {
		let shouldThrow = true
		const BrokenView = () => {
			if (shouldThrow) {
				throw new Error("Boom in Settings")
			}
			return <div>Recovered Settings</div>
		}
		const onReturnToChat = vi.fn()

		render(
			<ViewErrorBoundary onReturnToChat={onReturnToChat} viewName="Settings">
				<BrokenView />
			</ViewErrorBoundary>,
		)

		expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong in Settings")
		expect(screen.getByText("Boom in Settings")).toBeInTheDocument()

		shouldThrow = false
		fireEvent.click(screen.getByRole("button", { name: /try again/i }))
		expect(screen.getByText("Recovered Settings")).toBeInTheDocument()

		// Trigger again and verify return to chat
		shouldThrow = true
		render(
			<ViewErrorBoundary onReturnToChat={onReturnToChat} viewName="Settings">
				<BrokenView />
			</ViewErrorBoundary>,
		)
		fireEvent.click(screen.getByRole("button", { name: /back to chat/i }))
		expect(onReturnToChat).toHaveBeenCalledTimes(1)
	})
})

describe("WAI-ARIA Tab keyboard ergonomics", () => {
	it("navigates tabs with ArrowDown/ArrowUp/Home/End and avoids 'undefined' class names", () => {
		const Harness = () => {
			const [tab, setTab] = useState("models")
			return (
				<Tab>
					<TabList onValueChange={setTab} orientation="vertical" value={tab}>
						<TabTrigger value="models">Models</TabTrigger>
						<TabTrigger value="preferences">Preferences</TabTrigger>
						<TabTrigger value="about">About</TabTrigger>
					</TabList>
					<TabContent>{tab}</TabContent>
				</Tab>
			)
		}

		const { container } = render(<Harness />)
		expect(container.innerHTML).not.toContain("undefined")

		const tablist = screen.getByRole("tablist")
		expect(tablist).toHaveAttribute("aria-orientation", "vertical")

		fireEvent.keyDown(tablist, { key: "ArrowDown" })
		expect(screen.getByRole("tabpanel")).toHaveTextContent("preferences")

		fireEvent.keyDown(tablist, { key: "End" })
		expect(screen.getByRole("tabpanel")).toHaveTextContent("about")

		fireEvent.keyDown(tablist, { key: "Home" })
		expect(screen.getByRole("tabpanel")).toHaveTextContent("models")
	})
})

describe("useAppKeyboardShortcuts", () => {
	it("handles Cmd+, to toggle Settings and Esc while respecting open listboxes and populated inputs", () => {
		const actions = {
			hideSettings: vi.fn(),
			closeMcpView: vi.fn(),
			hideAccount: vi.fn(),
			hideWorktrees: vi.fn(),
			hideHistory: vi.fn(),
			navigateToSettings: vi.fn(),
			navigateToHistory: vi.fn(),
		}

		const Harness = ({ showSettings }: { showSettings: boolean }) => {
			useAppKeyboardShortcuts({
				showSettings,
				showMcp: false,
				showAccount: false,
				showWorktrees: false,
				showHistory: false,
				...actions,
			})
			return <input aria-label="Search" defaultValue="abc" />
		}

		const { rerender } = render(<Harness showSettings={false} />)
		fireEvent.keyDown(window, { key: ",", metaKey: true })
		expect(actions.navigateToSettings).toHaveBeenCalledTimes(1)

		rerender(<Harness showSettings={true} />)
		// Escape from populated input should NOT close Settings
		const input = screen.getByLabelText("Search")
		fireEvent.keyDown(input, { key: "Escape" })
		expect(actions.hideSettings).not.toHaveBeenCalled()

		// Escape from body closes Settings
		fireEvent.keyDown(document.body, { key: "Escape" })
		expect(actions.hideSettings).toHaveBeenCalledTimes(1)
	})
})

describe("XSS-safe highlight segments", () => {
	it("splits and merges match regions without emitting HTML strings", () => {
		const segments = buildHighlightSegments("<script>alert(1)</script>", [
			[1, 6],
			[4, 7],
		])
		expect(segments).toEqual([
			{ text: "<", highlighted: false },
			{ text: "script>", highlighted: true },
			{ text: "alert(1)</script>", highlighted: false },
		])
	})
})

describe("InlineHistoryPanel ergonomics", () => {
	beforeEach(() => {
		const now = Date.now()
		historyMocks.taskHistory = [
			{ id: "t1", ts: now - 1000, task: "Refactor auth middleware", isFavorited: true, tokensIn: 0, tokensOut: 0, totalCost: 0 },
			{ id: "t2", ts: now - 2000, task: "Fix terminal scroll glitch", isFavorited: false, tokensIn: 0, tokensOut: 0, totalCost: 0 },
		]
		historyMocks.showTaskWithId.mockReset().mockResolvedValue({})
		historyMocks.toggleTaskFavorite.mockReset().mockResolvedValue({})
		historyMocks.deleteTasksWithIds.mockReset().mockResolvedValue({})
		historyMocks.clearTask.mockReset().mockResolvedValue({})
		historyMocks.navigateToChat.mockReset()
	})

	it("supports Saved filter, keyboard open, Esc clear-then-close, and two-step delete", () => {
		const onClose = vi.fn()
		render(<InlineHistoryPanel onClose={onClose} />)

		const search = screen.getByTestId("history-search-input")
		expect(document.activeElement).toBe(search)

		// Saved filter
		fireEvent.click(screen.getByRole("button", { name: /saved \(1\)/i }))
		expect(screen.getByText("Refactor auth middleware")).toBeInTheDocument()
		expect(screen.queryByText("Fix terminal scroll glitch")).not.toBeInTheDocument()

		// Back to All + keyboard search & Enter to open
		fireEvent.click(screen.getByRole("button", { name: /all \(2\)/i }))
		fireEvent.change(search, { target: { value: "terminal" } })
		fireEvent.keyDown(search, { key: "Enter" })
		expect(historyMocks.showTaskWithId).toHaveBeenCalledWith(expect.objectContaining({ value: "t2" }))

		// First Escape clears search; second Escape closes panel
		fireEvent.keyDown(search, { key: "Escape" })
		expect(search).toHaveValue("")
		expect(onClose).not.toHaveBeenCalled()
		fireEvent.keyDown(search, { key: "Escape" })
		expect(onClose).toHaveBeenCalledTimes(1)

		// Safe two-step delete
		fireEvent.click(screen.getByLabelText("Delete chat: Fix terminal scroll glitch"))
		expect(historyMocks.deleteTasksWithIds).not.toHaveBeenCalled()
		fireEvent.click(screen.getByLabelText("Confirm delete Fix terminal scroll glitch"))
		expect(historyMocks.deleteTasksWithIds).toHaveBeenCalledWith(expect.objectContaining({ value: ["t2"] }))
	})
})

describe("Malformed streaming JSON resilience", () => {
	it("groups browser session messages without crashing on truncated/invalid JSON", () => {
		const malformedMessages = [
			{ ts: 1, type: "say" as const, say: "browser_action_launch" as const, text: "https://example.com" },
			{ ts: 2, type: "say" as const, say: "browser_action" as const, text: '{"action": "cl' },
			{ ts: 3, type: "say" as const, say: "api_req_started" as const, text: "{invalid-json" },
		]
		expect(() => groupMessages(malformedMessages)).not.toThrow()
		const grouped = groupMessages(malformedMessages)
		expect(grouped.length).toBeGreaterThan(0)
	})
})
