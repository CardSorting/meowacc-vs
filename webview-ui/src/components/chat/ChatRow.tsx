/** [LAYER: UI] */
import { isAdvisoryAuditInfoMessage } from "@shared/audit/auditMessages"
import { formatLegacyCompletionGateNotice } from "@shared/CompletionReview"
import { COMMAND_OUTPUT_STRING } from "@shared/combineCommandSequences"
import {
	COMPLETION_RESULT_CHANGES_FLAG,
	DietCodeApiReqInfo,
	DietCodeAskQuestion,
	DietCodeAskUseMcpServer,
	DietCodeMessage,
	DietCodePlanModeResponse,
	DietCodeSayGenerateExplanation,
	DietCodeSayTool,
} from "@shared/ExtensionMessage"
import { Mode } from "@shared/storage/types"
import deepEqual from "fast-deep-equal"
import { MouseEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSize } from "react-use"
import { CheckmarkControl } from "@/components/common/CheckmarkControl"
import { WithCopyButton } from "@/components/common/CopyButton"
import { LumiProgressIndicator } from "@/components/common/LumiProgressIndicator"
import McpResponseDisplay from "@/components/mcp/chat-display/McpResponseDisplay"
import { Icon } from "@/components/ui/icons"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { APPROVAL, pickRecoveryLine, pickStuckLine } from "@/copy/lumiVoice"
import { cn } from "@/lib/utils"
import { safeJsonParse } from "@/utils/safeJson"
import { formatCommandRowTitle } from "@/utils/terminalOutput"
import CodeAccordian from "../common/CodeAccordian"
import { AuditAdvisoryRow } from "./AuditAdvisoryRow"
import { AuditGateBlockRow } from "./AuditGateBlockRow"
import { ChatRowAskView, ChatRowMcpServerView } from "./ChatRowAskAndMcpView"
import { ChatRowToolView } from "./ChatRowToolView"
import { CommandOutputContent, CommandOutputRow } from "./CommandOutputRow"
import { CompletionOutputRow } from "./CompletionOutputRow"
import ErrorRow from "./ErrorRow"
import HookMessage from "./HookMessage"
import { MarkdownRow } from "./MarkdownRow"
import PlanCompletionOutputRow from "./PlanCompletionOutputRow"
import { RequestStartRow } from "./RequestStartRow"
import { ThinkingRow } from "./ThinkingRow"
import UserMessage from "./UserMessage"

const HEADER_CLASSNAMES = "flex items-center gap-2.5 mb-3"
const ASK_PANEL_CLASSNAMES = "rounded-lg border border-description/10 bg-black/[0.02] dark:bg-white/[0.03] p-3.5 mb-1"

interface ChatRowProps {
	message: DietCodeMessage
	isExpanded: boolean
	onToggleExpand: (ts: number) => void
	lastModifiedMessage?: DietCodeMessage
	isLast: boolean
	onHeightChange: (isTaller: boolean) => void
	inputValue?: string
	sendMessageFromChatRow?: (text: string, images: string[], files: string[]) => void
	onPendingQuoteChange: (text: string | null) => void
	onQuoteLine?: (snippet: string) => void
	mode?: Mode
	reasoningContent?: string
	responseStarted?: boolean
	isRequestInProgress?: boolean
}

interface ChatRowContentProps extends Omit<ChatRowProps, "onHeightChange"> {}

export const ProgressIndicator = LumiProgressIndicator
const InvisibleSpacer = () => <div aria-hidden className="h-px" />

const ChatRow = memo(
	(props: ChatRowProps) => {
		const { isLast, onHeightChange } = props
		// Store the previous height to compare with the current height
		// This allows us to detect changes without causing re-renders
		const prevHeightRef = useRef(0)

		const [chatrow, { height }] = useSize(
			<div className="relative pt-3 px-5">
				<ChatRowContent {...props} />
			</div>,
		)

		useEffect(() => {
			// used for partials command output etc.
			// NOTE: it's important we don't distinguish between partial or complete here since our scroll effects in chatview need to handle height change during partial -> complete
			const isInitialRender = prevHeightRef.current === 0 // prevents scrolling when new element is added since we already scroll for that
			// height starts off at Infinity
			if (isLast && height !== 0 && height !== Number.POSITIVE_INFINITY && height !== prevHeightRef.current) {
				if (!isInitialRender) {
					onHeightChange(height > prevHeightRef.current)
				}
				prevHeightRef.current = height
			}
		}, [height, isLast, onHeightChange])

		// we cannot return null as virtuoso does not support it so we use a separate visibleMessages array to filter out messages that should not be rendered
		return chatrow
	},
	// memo does shallow comparison of props, so we need to do deep comparison of arrays/objects whose properties might change
	deepEqual,
)

export default ChatRow

export const ChatRowContent = memo(
	({
		message,
		isExpanded,
		onToggleExpand,
		lastModifiedMessage,
		isLast,
		inputValue,
		sendMessageFromChatRow,
		onPendingQuoteChange,
		onQuoteLine,
		mode,
		isRequestInProgress,
		reasoningContent,
		responseStarted,
	}: ChatRowContentProps) => {
		const { backgroundEditEnabled, mcpServers, onRelinquishControl, dietcodeMessages } = useExtensionState()
		const [seeNewChangesDisabled, setSeeNewChangesDisabled] = useState(false)
		const contentRef = useRef<HTMLDivElement>(null)

		const initialActions = useMemo(() => {
			if (message.ask === "followup") {
				try {
					const parsed = JSON.parse(message.text || "{}") as DietCodeAskQuestion
					return parsed.actions?.filter((a) => a.isChecked).map((a) => a.id) || []
				} catch {
					return []
				}
			}
			return []
		}, [message.ask, message.text])

		const [selectedActions, setSelectedActions] = useState<string[]>(initialActions)

		// Command output expansion state (for all messages, but only used by command messages)
		const [isOutputFullyExpanded, setIsOutputFullyExpanded] = useState(false)
		const prevCommandExecutingRef = useRef<boolean>(false)

		const hasAutoExpandedRef = useRef(false)
		const hasAutoCollapsedRef = useRef(false)
		const prevIsLastRef = useRef(isLast)

		// Auto-expand completion output when it's the last message (runs once per message)
		useEffect(() => {
			const isCompletionResult = message.ask === "completion_result" || message.say === "completion_result"

			// Auto-expand if it's last and we haven't already auto-expanded
			if (isLast && isCompletionResult && !hasAutoExpandedRef.current) {
				hasAutoExpandedRef.current = true
				hasAutoCollapsedRef.current = false // Reset the auto-collapse flag when expanding
			}
		}, [isLast, message.ask, message.say])

		// Auto-collapse completion output ONCE when transitioning from last to not-last
		useEffect(() => {
			const isCompletionResult = message.ask === "completion_result" || message.say === "completion_result"
			const wasLast = prevIsLastRef.current

			// Only auto-collapse if transitioning from last to not-last, and we haven't already auto-collapsed
			if (wasLast && !isLast && isCompletionResult && !hasAutoCollapsedRef.current) {
				hasAutoCollapsedRef.current = true
				hasAutoExpandedRef.current = false // Reset the auto-expand flag when collapsing
			}

			prevIsLastRef.current = isLast
		}, [isLast, message.ask, message.say])

		const [cost, _apiReqCancelReason, apiReqStreamingFailedMessage] = useMemo(() => {
			if (message.text != null && message.say === "api_req_started") {
				const info = safeJsonParse<DietCodeApiReqInfo>(message.text, {})
				const specialistCost = typeof info.specialistUsage?.cost === "number" ? info.specialistUsage.cost : 0
				const totalCost =
					typeof info.cost === "number" ? info.cost + specialistCost : specialistCost > 0 ? specialistCost : undefined
				return [totalCost, info.cancelReason, info.streamingFailedMessage, info.retryStatus]
			}
			return [undefined, undefined, undefined, undefined, undefined]
		}, [message.text, message.say])

		// when resuming task last won't be api_req_failed but a resume_task message so api_req_started will show loading spinner. that's why we just remove the last api_req_started that failed without streaming anything
		const apiRequestFailedMessage =
			isLast && lastModifiedMessage?.ask === "api_req_failed" // if request is retried then the latest message is a api_req_retried
				? lastModifiedMessage?.text
				: undefined

		const type = message.type === "ask" ? message.ask : message.say

		const isCommandMessage = type === "command"
		// Check if command has output to determine if it's actually executing
		const commandHasOutput =
			message.commandOutput !== undefined
				? message.commandOutput.length > 0
				: (message.text?.includes(COMMAND_OUTPUT_STRING) ?? false)
		// A command is executing if it has output but hasn't completed yet
		const isCommandExecuting =
			isCommandMessage &&
			(message.commandExecution
				? ["running", "background", "stopping"].includes(message.commandExecution.status)
				: !message.commandCompleted && commandHasOutput)
		// A command is pending if it hasn't started (no output) and hasn't completed
		const isCommandPending =
			isCommandMessage && !message.commandExecution && isLast && !message.commandCompleted && !commandHasOutput
		const isCommandCompleted = isCommandMessage && message.commandCompleted === true

		const isMcpServerResponding = isLast && lastModifiedMessage?.say === "mcp_server_request_started"

		const handleToggle = useCallback(() => {
			onToggleExpand(message.ts)
		}, [onToggleExpand, message.ts])

		// Use the onRelinquishControl hook instead of message event
		useEffect(() => {
			return onRelinquishControl(() => {
				setSeeNewChangesDisabled(false)
			})
		}, [onRelinquishControl])

		const handleMouseUp = useCallback(
			(event: MouseEvent<HTMLDivElement>) => {
				const targetElement = event.target as Element
				const isClickOnQuoteBar = !!targetElement.closest(".quote-selection-bar")

				setTimeout(() => {
					const selection = window.getSelection()
					const selectedText = selection?.toString().trim() ?? ""

					if (selectedText && contentRef.current && selection && selection.rangeCount > 0 && !selection.isCollapsed) {
						const range = selection.getRangeAt(0)
						const rangeRect = range.getBoundingClientRect()
						const containerRect = contentRef.current?.getBoundingClientRect()

						if (containerRect) {
							const tolerance = 5
							const isSelectionWithin =
								rangeRect.top >= containerRect.top &&
								rangeRect.left >= containerRect.left &&
								rangeRect.bottom <= containerRect.bottom + tolerance &&
								rangeRect.right <= containerRect.right

							if (isSelectionWithin) {
								onPendingQuoteChange(selectedText)
								return
							}
						}
					}

					if (!isClickOnQuoteBar) {
						onPendingQuoteChange(null)
					}
				}, 0)
			},
			[onPendingQuoteChange],
		)

		const [icon, title] = useMemo(() => {
			switch (type) {
				case "error":
					return [
						<Icon className="text-description/70 mb-[-1.5px]" key="error-icon" name="error" />,
						<span className="text-foreground/90 font-medium text-sm" key="error-title">
							That didn&apos;t quite work
						</span>,
					]
				case "mistake_limit_reached":
					return [
						<Icon className="text-description/60 size-2" key="mistake-icon" name="CircleXIcon" />,
						<span className="text-foreground font-medium text-sm" key="mistake-title">
							{pickStuckLine(message.ts)}
						</span>,
					]
				case "command":
					return [
						<Icon className="text-foreground size-2" key="command-icon" name="TerminalIcon" />,
						<span className="font-medium text-foreground text-sm" key="command-title">
							{formatCommandRowTitle(
								message.type,
								APPROVAL.command,
								message.commandExecution?.status,
								isCommandExecuting,
								isCommandCompleted,
							)}
						</span>,
					]
				case "use_mcp_server": {
					const mcpServerUse = safeJsonParse<Partial<DietCodeAskUseMcpServer>>(message.text, {})
					return [
						isMcpServerResponding ? (
							<ProgressIndicator key="mcp-progress" />
						) : (
							<Icon className="text-foreground mb-[-1.5px]" key="mcp-icon" name="server" />
						),
						<span className="font-medium text-foreground break-words text-sm" key="mcp-title">
							{APPROVAL.mcpPrefix}{" "}
							<code className="break-all text-xs">{mcpServerUse.serverName || ""}</code>:
						</span>,
					]
				}
				case "completion_result":
					return [
						<Icon className="text-success/80 mb-[-1.5px]" key="completion-icon" name="check" />,
						<span className="text-success/80 font-medium text-sm" key="completion-title">
							All done.
						</span>,
					]
				case "api_req_started":
					// API request rows no longer render the request payload/cost accordion.
					// Thinking/reasoning is handled directly in the api_req_started renderer below.
					return [null, null]
				case "followup":
					return [
						<Icon className="text-foreground mb-[-1.5px]" key="followup-icon" name="question" />,
						<span className="font-medium text-foreground text-sm" key="followup-title">
							A question
						</span>,
					]
				default:
					return [null, null]
			}
		}, [type, isMcpServerResponding, message.text, message.type, message.commandExecution?.status, isCommandExecuting, isCommandCompleted, message.ts])

		const tool = useMemo(() => {
			if (message.ask === "tool" || message.say === "tool") {
				return safeJsonParse<DietCodeSayTool | null>(message.text, null)
			}
			return null
		}, [message.ask, message.say, message.text])

		const conditionalRulesInfo = useMemo(() => {
			if (message.say !== "conditional_rules_applied" || !message.text) return null
			try {
				const parsed = JSON.parse(message.text) as unknown
				if (!parsed || typeof parsed !== "object" || !("rules" in parsed) || !Array.isArray(parsed.rules)) {
					return null
				}
				return parsed as {
					rules: Array<{ name: string; matchedConditions: Record<string, string[]> }>
				}
			} catch {
				return null
			}
		}, [message.say, message.text])

		if (conditionalRulesInfo) {
			const names = conditionalRulesInfo.rules.map((r: { name: string }) => r.name).join(", ")
			return (
				<div className={HEADER_CLASSNAMES}>
					<span style={{ fontWeight: "bold" }}>Conditional rules applied:</span>
					<span className="break-words whitespace-pre-wrap">{names}</span>
				</div>
			)
		}

		if (tool) {
			return (
				<ChatRowToolView
					backgroundEditEnabled={backgroundEditEnabled}
					handleToggle={handleToggle}
					isExpanded={isExpanded}
					message={message}
					onQuoteLine={onQuoteLine}
					tool={tool}
				/>
			)
		}

		// Reset output expansion state when command stops (completes or is cancelled)
		useEffect(() => {
			// If command was executing and now isn't, clean up
			if (isCommandMessage && prevCommandExecutingRef.current && !isCommandExecuting) {
				setIsOutputFullyExpanded(false)
			}

			// Update ref for next render
			prevCommandExecutingRef.current = isCommandExecuting
		}, [isCommandMessage, isCommandExecuting])

		// Auto-expand when command starts executing (only if running > 500ms)
		useEffect(() => {
			if (isCommandMessage && isCommandExecuting && !isExpanded) {
				// Wait 500ms before auto-expanding to avoid animating fast commands
				const timer = setTimeout(() => {
					// Expand after 500ms
					onToggleExpand(message.ts)
				}, 500)

				return () => clearTimeout(timer)
			}
		}, [isCommandMessage, isCommandExecuting, isExpanded, onToggleExpand, message.ts])

		if (message.ask === "command" || message.say === "command") {
			return (
				<CommandOutputRow
					icon={icon}
					isCommandCompleted={isCommandCompleted}
					isCommandExecuting={isCommandExecuting}
					isCommandPending={isCommandPending}
					isOutputFullyExpanded={isOutputFullyExpanded}
					message={message}
					setIsOutputFullyExpanded={setIsOutputFullyExpanded}
					title={title}
				/>
			)
		}

		if (message.ask === "use_mcp_server" || message.say === "use_mcp_server") {
			return (
				<ChatRowMcpServerView
					handleToggle={handleToggle}
					icon={icon}
					mcpServers={mcpServers}
					message={message}
					title={title}
				/>
			)
		}

		switch (message.type) {
			case "say":
				switch (message.say) {
					case "api_req_started":
						return (
							<RequestStartRow
								apiReqStreamingFailedMessage={apiReqStreamingFailedMessage}
								apiRequestFailedMessage={apiRequestFailedMessage}
								cost={cost}
								dietcodeMessages={dietcodeMessages}
								handleToggle={handleToggle}
								isExpanded={isExpanded}
								message={message}
								mode={mode}
								reasoningContent={reasoningContent}
								responseStarted={responseStarted}
							/>
						)
					case "api_req_finished":
						return <InvisibleSpacer /> // we should never see this message type
					case "mcp_server_response":
						return <McpResponseDisplay responseText={message.text || ""} />
					case "info":
						if (message.auditMetadata?.gate_blocked) {
							return <AuditGateBlockRow auditMetadata={message.auditMetadata} text={message.text} />
						}
						if (isAdvisoryAuditInfoMessage(message) && message.auditMetadata) {
							return (
								<AuditAdvisoryRow
									auditMetadata={message.auditMetadata}
									messageTs={message.ts}
									text={message.text}
								/>
							)
						}
						if (message.text?.trim()) {
							return (
								<div className="flex items-start gap-2 py-2 px-3 my-2 bg-quote/60 rounded-sm border border-description/15 text-[11px] text-description/90">
									<Icon className="mt-0.5 size-2 shrink-0" name="InfoIcon" />
									<div className="break-words flex-1">
										<MarkdownRow
											markdown={formatLegacyCompletionGateNotice(message.text) ?? message.text}
											showCursor={false}
										/>
									</div>
								</div>
							)
						}
						return <InvisibleSpacer />
					case "mcp_notification":
						return (
							<div className="flex items-start gap-2 py-2.5 px-3 bg-quote rounded-sm text-base text-foreground opacity-90 mb-2">
								<Icon className="mt-0.5 size-2 text-notification-foreground shrink-0" name="BellIcon" />
								<div className="break-words flex-1">
									<span className="font-medium">Note from your tools: </span>
									<span>{message.text}</span>
								</div>
							</div>
						)
					case "text": {
						const isStreamingText = message.partial === true
						return (
							<WithCopyButton onMouseUp={handleMouseUp} ref={contentRef} textToCopy={message.text}>
								<div
									className={cn(
										"my-2 rounded-lg border bg-code overflow-hidden transition-colors duration-300",
										isStreamingText
											? "border-lumi/40 dark:border-lumi-cyan/40 shadow-[0_0_0_1px_rgba(107,181,201,0.10)]"
											: "border-border/30",
									)}
									data-streaming={isStreamingText ? "true" : undefined}
									data-testid="assistant-text-card">
									{isStreamingText && (
										<>
											<div aria-hidden className="lumi-stream-bar" data-testid="assistant-stream-bar" />
											<div className="flex items-center gap-1.5 px-3 pt-2 pb-0.5 text-[10px] font-medium text-lumi dark:text-lumi-cyan select-none">
												<span aria-hidden className="lumi-cadence-bars">
													<span className="lumi-cadence-bar bg-lumi dark:bg-lumi-cyan" />
													<span className="lumi-cadence-bar bg-lumi dark:bg-lumi-cyan" />
													<span className="lumi-cadence-bar bg-lumi dark:bg-lumi-cyan" />
												</span>
												<span>Writing response</span>
											</div>
										</>
									)}
									<div className={cn("px-3", isStreamingText ? "pt-1 pb-2.5" : "py-2.5")}>
										<MarkdownRow markdown={message.text} showCursor={isStreamingText} />
									</div>
								</div>
							</WithCopyButton>
						)
					}
					case "reasoning": {
						const isReasoningStreaming = message.partial === true
						const hasReasoningText = !!message.text?.trim()
						return (
							<ThinkingRow
								isExpanded={(isReasoningStreaming && hasReasoningText) || isExpanded}
								isStreaming={isReasoningStreaming}
								isVisible={true}
								onToggle={isReasoningStreaming ? undefined : handleToggle}
								reasoningContent={message.text}
								showChevron={hasReasoningText || !isReasoningStreaming}
								showTitle={true}
								title={isReasoningStreaming ? "Thinking..." : "Thinking"}
							/>
						)
					}
					case "user_feedback":
						return (
							<UserMessage
								files={message.files}
								images={message.images}
								messageTs={message.ts}
								sendMessageFromChatRow={sendMessageFromChatRow}
								text={message.text}
							/>
						)
					case "user_feedback_diff": {
						const tool = safeJsonParse<Partial<DietCodeSayTool>>(message.text, {})
						return (
							<div className="w-full -mt-2.5">
								<CodeAccordian
									diff={tool.diff!}
									isExpanded={isExpanded}
									isFeedback={true}
									onToggleExpand={handleToggle}
								/>
							</div>
						)
					}
					case "error":
						return <ErrorRow errorType="error" message={message} />
					case "diff_error":
						return <ErrorRow errorType="diff_error" message={message} />
					case "dietcodeignore_error":
						return <ErrorRow errorType="dietcodeignore_error" message={message} />
					case "checkpoint_created":
						return <CheckmarkControl isCheckpointCheckedOut={message.isCheckpointCheckedOut} messageTs={message.ts} />
					case "load_mcp_documentation":
						return (
							<div className="text-foreground flex items-center opacity-70 text-[12px] py-1 px-0">
								<Icon className="mr-1.5" name="book" />
								Loading tool docs
							</div>
						)
					case "generate_explanation": {
						let explanationInfo: DietCodeSayGenerateExplanation = {
							title: "code changes",
							fromRef: "",
							toRef: "",
							status: "generating",
						}
						try {
							if (message.text) {
								explanationInfo = JSON.parse(message.text)
							}
						} catch {
							// Use defaults if parsing fails
						}
						// Check if generation was interrupted:
						// 1. If status is "generating" but this isn't the last message, it was interrupted
						// 2. If status is "generating" and lastModifiedMessage is a resume ask, task was just cancelled
						const wasCancelled =
							explanationInfo.status === "generating" &&
							(!isLast ||
								lastModifiedMessage?.ask === "resume_task" ||
								lastModifiedMessage?.ask === "resume_completed_task")
						const isGenerating = explanationInfo.status === "generating" && !wasCancelled
						const isError = explanationInfo.status === "error"
						return (
							<div className="bg-code flex flex-col border border-editor-group-border rounded-sm py-2.5 px-3">
								<div className="flex items-center">
									{isGenerating ? (
										<ProgressIndicator />
									) : isError ? (
										<Icon className="size-2 mr-2 text-error" name="CircleXIcon" />
									) : wasCancelled ? (
										<Icon className="size-2 mr-2" name="CircleSlashIcon" />
									) : (
										<Icon className="size-2 mr-2 text-success" name="CheckIcon" />
									)}
									<span className="font-semibold">
										{isGenerating
											? "Putting together an explanation…"
											: isError
												? "Couldn't put that together yet"
												: wasCancelled
													? "Explanation skipped"
													: "Here's a quick explanation"}
									</span>
								</div>
								{isError && explanationInfo.error && (
									<div className="opacity-80 ml-6 mt-1.5 text-error break-words">{explanationInfo.error}</div>
								)}
								{!isError && (explanationInfo.title || explanationInfo.fromRef) && (
									<div className="opacity-80 ml-6 mt-1.5">
										<div>{explanationInfo.title}</div>
										{explanationInfo.fromRef && (
											<div className="opacity-70 mt-1.5 break-all text-xs">
												<code className="bg-quote rounded-sm py-0.5 pr-1.5">
													{explanationInfo.fromRef}
												</code>
												<Icon className="inline size-2 mx-1" name="ArrowRightIcon" />
												<code className="bg-quote rounded-sm py-0.5 px-1.5">
													{explanationInfo.toRef || "working directory"}
												</code>
											</div>
										)}
									</div>
								)}
							</div>
						)
					}
					case "plan_summary": {
						let planResponse: string | undefined
						try {
							const parsedMessage = JSON.parse(message.text || "{}") as DietCodePlanModeResponse
							planResponse = parsedMessage.response
						} catch {
							planResponse = message.text
						}
						return (
							<PlanCompletionOutputRow
								auditMetadata={message.auditMetadata}
								headClassNames={HEADER_CLASSNAMES}
								isStreaming={message.partial === true}
								text={planResponse || message.text || ""}
							/>
						)
					}
					case "completion_result":
						const hasChanges = message.text?.endsWith(COMPLETION_RESULT_CHANGES_FLAG) ?? false
						const text = hasChanges ? message.text?.slice(0, -COMPLETION_RESULT_CHANGES_FLAG.length) : message.text

						return (
							<div onMouseUp={handleMouseUp} ref={contentRef}>
								<CompletionOutputRow
									auditMetadata={message.auditMetadata}
									completionReview={message.completionReview}
									headClassNames={HEADER_CLASSNAMES}
									messageTs={message.ts}
									partial={message.partial}
									seeNewChangesDisabled={seeNewChangesDisabled}
									setSeeNewChangesDisabled={setSeeNewChangesDisabled}
									showActionRow={message.partial !== true && hasChanges}
									text={text || ""}
								/>
							</div>
						)
					case "shell_integration_warning":
						return (
							<div className="flex flex-col bg-warning/20 p-2 rounded-xs border border-error">
								<div className="flex items-center mb-1">
									<Icon className="mr-2 size-2 stroke-3 text-error" name="TriangleAlertIcon" />
									<span className="font-medium text-foreground">Shell Integration Unavailable</span>
								</div>
								<div className="text-foreground opacity-80">
									I might not see the full command output here. Please update VSCode (
									<code>CMD/CTRL + Shift + P</code> → &quot;Update&quot;) and make sure you&apos;re using a supported shell:
									zsh, bash, fish, or PowerShell (<code>CMD/CTRL + Shift + P</code> → "Terminal: Select Default
									Profile").
									<a
										className="px-1"
										href="https://github.com/dietcode/dietcode/wiki/Troubleshooting-%E2%80%90-Shell-Integration-Unavailable">
										Still having trouble?
									</a>
								</div>
							</div>
						)
					case "error_retry":
						try {
							const retryInfo = JSON.parse(message.text || "{}")
							const { attempt, maxAttempts, delaySeconds, failed, errorMessage } = retryInfo
							const isFailed = failed === true

							return (
								<div className="flex flex-col gap-3 rounded-lg border border-description/10 bg-black/[0.02] dark:bg-white/[0.02] p-3.5 animate-lumi-reveal [animation-duration:1.2s]">
									{errorMessage && (
										<p className="m-0 whitespace-pre-wrap text-description/90 wrap-anywhere text-xs leading-relaxed">
											{errorMessage}
										</p>
									)}
									<div className="flex flex-col gap-1.5">
										<div className="flex items-center gap-2">
											{(!isFailed || isRequestInProgress) && <ProgressIndicator />}
											<span className="font-medium text-foreground/90 text-xs">
												{isFailed ? "That didn't quite work" : "Taking another look…"}
											</span>
										</div>
										<div className="text-description text-xs leading-relaxed">
											{isFailed ? (
												<span>
													I tried{" "}
													<strong className="font-medium text-foreground/80">{maxAttempts}</strong>{" "}
													times. {pickRecoveryLine(message.ts)}
												</span>
											) : (
												<span>
													Giving it another go (
													<strong className="font-medium text-foreground/80">{attempt}</strong> of{" "}
													<strong className="font-medium text-foreground/80">{maxAttempts}</strong>) in{" "}
													{delaySeconds}s…
												</span>
											)}
										</div>
									</div>
								</div>
							)
						} catch (_e) {
							// Fallback if JSON parsing fails
							return (
								<div className="text-foreground">
									<MarkdownRow markdown={message.text} />
								</div>
							)
						}
					case "hook_status":
						return <HookMessage CommandOutput={CommandOutputContent} message={message} />
					case "hook_output_stream":
						// hook_output_stream messages are combined with hook_status messages, so we don't render them separately
						return <InvisibleSpacer />
					case "shell_integration_warning_with_suggestion":
						return (
							<div className="p-2 bg-link/10 border border-link/30 rounded-xs">
								<div className="flex items-center mb-1">
									<Icon className="mr-1.5 size-2 text-link" name="LightbulbIcon" />
									<span className="font-medium text-foreground">Shell integration issues</span>
								</div>
								<div className="text-foreground opacity-90 mb-2">
									Since you&apos;re experiencing repeated shell integration issues, increase the terminal timeout in
									settings or run the command manually in the VS Code terminal.
								</div>
							</div>
						)
					case "task_progress":
						return <InvisibleSpacer /> // task_progress messages should be displayed in TaskHeader only, not in chat
					default:
						return (
							<div>
								{title && (
									<div className={HEADER_CLASSNAMES}>
										{icon}
										{title}
									</div>
								)}
								<div className="pt-1">
									<MarkdownRow markdown={message.text} />
								</div>
							</div>
						)
				}
			case "ask":
				return (
					<ChatRowAskView
						contentRef={contentRef}
						handleMouseUp={handleMouseUp}
						icon={icon}
						inputValue={inputValue}
						isLast={isLast}
						lastModifiedMessage={lastModifiedMessage}
						message={message}
						seeNewChangesDisabled={seeNewChangesDisabled}
						selectedActions={selectedActions}
						setSeeNewChangesDisabled={setSeeNewChangesDisabled}
						setSelectedActions={setSelectedActions}
						title={title}
					/>
				)
		}
	},
)
