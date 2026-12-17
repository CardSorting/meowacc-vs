/** [LAYER: UI] */
import type { DietCodeMessage } from "@shared/ExtensionMessage"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import QuotedMessagePreview from "@/components/chat/QuotedMessagePreview"
import { diffPlaybackQueue } from "@/utils/diffPlaybackQueue"
import type { ChatState, MessageHandlers } from "../../types/chatTypes"
import { ActionButtons } from "./ActionButtons"
import { deriveLiveLoopState, LiveLoopBanner } from "./LiveLoopBanner"

describe("LiveLoopBanner", () => {
	beforeEach(() => {
		diffPlaybackQueue.clear()
	})

	it("derives live editing state with diff stats and steering enabled", () => {
		const messages: DietCodeMessage[] = [
			{ ts: 1000, type: "say", say: "task", text: "Fix parser" },
			{
				ts: 2000,
				type: "say",
				say: "tool",
				partial: true,
				text: JSON.stringify({
					tool: "editedExistingFile",
					path: "src/worker.ts",
					diff: "--- a/src/worker.ts\n+++ b/src/worker.ts\n@@ -1,1 +1,2 @@\n-old\n+new1\n+new2",
				}),
			},
		]

		const state = deriveLiveLoopState(messages, undefined)
		expect(state.phase).toBe("editing")
		expect(state.isActive).toBe(true)
		expect(state.canSteer).toBe(true)
		expect(state.label).toBe("Editing")
		expect(state.detail).toBe("src/worker.ts")
		expect(state.linesAdded).toBe(2)
		expect(state.linesRemoved).toBe(1)
	})

	it("returns idle for completed tasks and user-cancelled requests", () => {
		const completed: DietCodeMessage[] = [
			{ ts: 1, type: "say", say: "task", text: "Hello" },
			{ ts: 2, type: "say", say: "completion_result", text: "Done", partial: false },
		]
		expect(deriveLiveLoopState(completed, undefined).isActive).toBe(false)

		const cancelled: DietCodeMessage[] = [
			{ ts: 1, type: "say", say: "task", text: "Hello" },
			{ ts: 2, type: "say", say: "api_req_started", text: JSON.stringify({ cancelReason: "user_cancelled" }) },
		]
		expect(deriveLiveLoopState(cancelled, undefined).isActive).toBe(false)
	})

	it("renders live phase, Steer CTA, and Stop button and invokes callbacks", () => {
		const onFocusSteer = vi.fn()
		const onStop = vi.fn()
		const state = deriveLiveLoopState(
			[
				{ ts: 1000, type: "say", say: "task", text: "Audit stream" },
				{ ts: 2000, type: "say", say: "reasoning", partial: true, text: "Comparing hunk boundaries" },
			],
			undefined,
		)

		render(<LiveLoopBanner onFocusSteer={onFocusSteer} onStop={onStop} recentSteerNote="Keep legacy fallback" state={state} />)

		expect(screen.getByTestId("live-loop-phase")).toHaveTextContent("Thinking")
		expect(screen.getByTestId("live-loop-stream-bar")).toBeInTheDocument()
		expect(screen.getByTestId("live-loop-cadence")).toBeInTheDocument()
		expect(screen.getByTestId("live-loop-detail")).toHaveTextContent("Comparing hunk boundaries")
		expect(screen.getByTestId("live-loop-steer-ack")).toHaveTextContent("Steered")

		fireEvent.click(screen.getByTestId("live-loop-steer-btn"))
		expect(onFocusSteer).toHaveBeenCalledTimes(1)

		fireEvent.click(screen.getByTestId("live-loop-stop-btn"))
		expect(onStop).toHaveBeenCalledTimes(1)
	})

	it("renders awaiting_user state without Stop button when waiting on approval", () => {
		const state = deriveLiveLoopState([{ ts: 1, type: "ask", ask: "tool", text: "{}" }], "tool")
		expect(state.phase).toBe("awaiting_user")
		expect(state.canSteer).toBe(false)

		render(<LiveLoopBanner onFocusSteer={vi.fn()} onStop={vi.fn()} state={state} />)
		expect(screen.getByTestId("live-loop-phase")).toHaveTextContent("Your turn")
		expect(screen.queryByTestId("live-loop-stop-btn")).not.toBeInTheDocument()
		expect(screen.queryByTestId("live-loop-steer-btn")).not.toBeInTheDocument()
	})

	it("renders code-aware QuotedMessagePreview with Steering on badge for diff-line quotes", () => {
		const onDismiss = vi.fn()
		render(
			<QuotedMessagePreview
				isSteeringMode={true}
				onDismiss={onDismiss}
				text="src/worker.ts:12 | -const mode = 'legacy'"
			/>,
		)

		expect(screen.getByTestId("quoted-code-location")).toHaveTextContent("src/worker.ts:12")
		expect(screen.getByTestId("quoted-code-snippet")).toHaveTextContent("-const mode = 'legacy'")
		expect(screen.getByText("Steering on")).toBeInTheDocument()
	})

	it("computes and renders turn momentum trail scoped to the latest user turn", () => {
		const messages: DietCodeMessage[] = [
			{ ts: 1, type: "say", say: "task", text: "Initial task" },
			{ ts: 2, type: "say", say: "tool", text: JSON.stringify({ tool: "readFile", path: "src/old.ts" }) },
			{ ts: 3, type: "say", say: "user_feedback", text: "Now optimize diff card" },
			{ ts: 4, type: "say", say: "tool", text: JSON.stringify({ tool: "readFile", path: "src/a.ts" }) },
			{ ts: 5, type: "say", say: "tool", text: JSON.stringify({ tool: "readFile", path: "src/b.ts" }) },
			{ ts: 6, type: "say", say: "command", text: "npm test" },
			{
				ts: 7,
				type: "say",
				say: "tool",
				partial: true,
				text: JSON.stringify({
					tool: "editedExistingFile",
					path: "src/c.ts",
					linesAdded: 12,
					linesRemoved: 3,
				}),
			},
		]

		const state = deriveLiveLoopState(messages, undefined)
		expect(state.trail).toEqual({
			filesRead: 2,
			filesEdited: 1,
			commandsRun: 1,
			totalAdded: 12,
			totalRemoved: 3,
			changedFiles: [{ path: "src/c.ts", added: 12, removed: 3 }],
		})

		render(<LiveLoopBanner onFocusSteer={vi.fn()} onStop={vi.fn()} state={state} />)
		expect(screen.getByTestId("live-loop-trail")).toHaveTextContent("This turn: 2 read · 1 edited · 1 cmd")
		expect(screen.getByTestId("live-loop-trail")).toHaveTextContent("+12")
		expect(screen.getByTestId("live-loop-trail")).toHaveTextContent("-3")
		expect(screen.getByTestId("live-loop-changed-file-chip")).toHaveTextContent("c.ts")
		expect(screen.getByTestId("live-loop-changed-file-chip")).toHaveTextContent("+12")
	})

	it("scopes ActionButtons Escape handling to active quotes or live cancellable runs", () => {
		const executeButtonAction = vi.fn().mockResolvedValue(undefined)
		const setActiveQuote = vi.fn()
		const makeChatState = (activeQuote: string | null): ChatState =>
			({
				inputValue: "",
				setInputValue: vi.fn(),
				activeQuote,
				setActiveQuote,
				pendingQuote: null,
				setPendingQuote: vi.fn(),
				isTextAreaFocused: false,
				setIsTextAreaFocused: vi.fn(),
				selectedImages: [],
				setSelectedImages: vi.fn(),
				selectedFiles: [],
				setSelectedFiles: vi.fn(),
				sendingDisabled: false,
				setSendingDisabled: vi.fn(),
				enableButtons: false,
				setEnableButtons: vi.fn(),
				primaryButtonText: undefined,
				setPrimaryButtonText: vi.fn(),
				secondaryButtonText: undefined,
				setSecondaryButtonText: vi.fn(),
				expandedRows: {},
				setExpandedRows: vi.fn(),
				textAreaRef: { current: null },
				lastMessage: undefined,
				secondLastMessage: undefined,
				dietcodeAsk: undefined,
				task: undefined,
				handleFocusChange: vi.fn(),
				clearExpandedRows: vi.fn(),
				resetState: vi.fn(),
			}) as unknown as ChatState
		const handlers = {
			executeButtonAction,
			handleSendMessage: vi.fn(),
			handleTaskCloseButtonClick: vi.fn(),
			startNewTask: vi.fn(),
		} as unknown as MessageHandlers

		// 1. Idle completed task: Escape must NOT fire cancelTask
		const idleMsgs: DietCodeMessage[] = [
			{ ts: 1, type: "say", say: "task", text: "Hello" },
			{ ts: 2, type: "say", say: "completion_result", text: "Done", partial: false },
		]
		const { rerender } = render(
			<ActionButtons chatState={makeChatState(null)} messageHandlers={handlers} messages={idleMsgs} mode="act" task={idleMsgs[0]} />,
		)
		fireEvent.keyDown(window, { key: "Escape" })
		expect(executeButtonAction).not.toHaveBeenCalled()

		// 2. Active quote present: Escape dismisses quote instead of cancelling run
		const liveMsgs: DietCodeMessage[] = [
			{ ts: 1, type: "say", say: "task", text: "Hello" },
			{ ts: 2, type: "say", say: "reasoning", text: "Thinking", partial: true },
		]
		rerender(
			<ActionButtons chatState={makeChatState("src/a.ts:1 | +x")} messageHandlers={handlers} messages={liveMsgs} mode="act" task={liveMsgs[0]} />,
		)
		fireEvent.keyDown(window, { key: "Escape" })
		expect(setActiveQuote).toHaveBeenCalledWith(null)
		expect(executeButtonAction).not.toHaveBeenCalled()

		// 3. Live streaming run without quote: Escape triggers cancel
		rerender(
			<ActionButtons chatState={makeChatState(null)} messageHandlers={handlers} messages={liveMsgs} mode="act" task={liveMsgs[0]} />,
		)
		fireEvent.keyDown(window, { key: "Escape" })
		expect(executeButtonAction).toHaveBeenCalledWith("cancel", undefined, undefined, undefined)

		// 4. Command approval ask renders Allow for session button sending allow_session
		const approvalMsgs: DietCodeMessage[] = [
			{ ts: 1, type: "say", say: "task", text: "Run node" },
			{ ts: 2, type: "ask", ask: "command", text: "node -v", partial: false },
		]
		rerender(
			<ActionButtons
				chatState={makeChatState(null)}
				messageHandlers={handlers}
				messages={approvalMsgs}
				mode="act"
				task={approvalMsgs[0]}
			/>,
		)
		fireEvent.click(screen.getByTestId("action-allow-session-btn"))
		expect(executeButtonAction).toHaveBeenCalledWith("approve", "allow_session", undefined, undefined)
	})

	it("renders the playback director when buffered diffs are streaming after backend completion and supports Skip all", () => {
		const idleMessages: DietCodeMessage[] = [
			{ ts: 1, type: "say", say: "task", text: "Update auth" },
			{ ts: 2, type: "say", say: "completion_result", text: "All done.", partial: false },
		]
		const skipA = vi.fn()
		const skipB = vi.fn()
		diffPlaybackQueue.enqueue({ rowId: "q1", label: "src/auth.ts", added: 8, removed: 2, onForceSkip: skipA })
		diffPlaybackQueue.enqueue({ rowId: "q2", label: "src/ui.ts", added: 4, removed: 0, onForceSkip: skipB })

		const idleState = deriveLiveLoopState(idleMessages)
		expect(idleState.isActive).toBe(false)

		render(<LiveLoopBanner onFocusSteer={vi.fn()} onStop={vi.fn()} state={idleState} />)

		const director = screen.getByTestId("live-loop-playback-director")
		expect(director).toHaveTextContent("Streaming change 1 of 2")
		expect(director).toHaveTextContent("auth.ts")
		expect(director).toHaveTextContent("+8")
		expect(director).toHaveTextContent("1 queued")

		act(() => {
			fireEvent.click(screen.getByTestId("live-loop-skip-all-btn"))
		})
		expect(skipA).toHaveBeenCalledTimes(1)
		expect(skipB).toHaveBeenCalledTimes(1)
		expect(screen.queryByTestId("live-loop-playback-director")).not.toBeInTheDocument()
	})
})
