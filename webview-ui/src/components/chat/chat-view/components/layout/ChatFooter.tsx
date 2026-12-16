/** [LAYER: UI] */
import type { DietCodeMessage } from "@shared/ExtensionMessage"
import type { Mode } from "@shared/storage/types"
import { useCallback, useMemo } from "react"
import AutoApproveBar from "@/components/chat/auto-approve-menu/AutoApproveBar"
import { SuggestedTasks } from "@/components/welcome/SuggestedTasks"
import type { ChatState, MessageHandlers, ScrollBehavior } from "../../types/chatTypes"
import { ActionButtons } from "./ActionButtons"
import { InputSection } from "./InputSection"
import { deriveLiveLoopState, LiveLoopBanner } from "./LiveLoopBanner"
import { ScrollToBottomBar } from "./ScrollToBottomBar"

interface ChatFooterProps {
	showHistory: boolean
	task?: DietCodeMessage
	isNewUser: boolean
	scrollBehavior: ScrollBehavior
	chatState: ChatState
	messageHandlers: MessageHandlers
	messages: DietCodeMessage[]
	mode: Mode
	placeholderText: string
	shouldDisableFilesAndImages: boolean
	selectFilesAndImages: () => Promise<void>
	taskSessionActive: boolean
}

/** Bottom-anchored footer — live presence strip, input, suggestions, and inline controls (no overlays). */
export const ChatFooter = ({
	showHistory,
	task,
	isNewUser,
	scrollBehavior,
	chatState,
	messageHandlers,
	messages,
	mode,
	placeholderText,
	shouldDisableFilesAndImages,
	selectFilesAndImages,
	taskSessionActive,
}: ChatFooterProps) => {
	const liveLoopState = useMemo(
		() => (task ? deriveLiveLoopState(messages, chatState.dietcodeAsk) : deriveLiveLoopState([], undefined)),
		[task, messages, chatState.dietcodeAsk],
	)

	const handleFocusSteer = useCallback(() => {
		chatState.textAreaRef.current?.focus()
	}, [chatState.textAreaRef])

	const handleStop = useCallback(() => {
		void messageHandlers.executeButtonAction("cancel")
	}, [messageHandlers])

	if (showHistory) {
		return null
	}

	const liveScrollSummary =
		liveLoopState.isActive && liveLoopState.phase !== "awaiting_user"
			? liveLoopState.detail
				? `${liveLoopState.label}: ${liveLoopState.detail}`
				: liveLoopState.label
			: undefined

	return (
		<footer className="bg-background border-t border-border/20 shrink-0">
			{!task && !isNewUser && <SuggestedTasks compact />}
			{task && scrollBehavior.showScrollToBottom && (
				<ScrollToBottomBar
					liveSummary={liveScrollSummary}
					onClick={() => {
						scrollBehavior.disableAutoScrollRef.current = false
						scrollBehavior.setShowScrollToBottom(false)
						scrollBehavior.scrollToBottomSmooth()
					}}
				/>
			)}
			{task && <LiveLoopBanner onFocusSteer={handleFocusSteer} onStop={handleStop} state={liveLoopState} />}
			<AutoApproveBar />
			<ActionButtons chatState={chatState} messageHandlers={messageHandlers} messages={messages} mode={mode} task={task} />
			<InputSection
				chatState={chatState}
				isSteeringMode={liveLoopState.canSteer}
				messageHandlers={messageHandlers}
				messages={messages}
				placeholderText={placeholderText}
				scrollBehavior={scrollBehavior}
				selectFilesAndImages={selectFilesAndImages}
				shouldDisableFilesAndImages={shouldDisableFilesAndImages}
				taskSessionActive={taskSessionActive}
			/>
		</footer>
	)
}
