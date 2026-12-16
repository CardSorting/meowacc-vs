/** [LAYER: UI] */
import { DEFAULT_AUTO_APPROVAL_SETTINGS } from "@shared/AutoApprovalSettings"
import { type ApiConfiguration, cloudflareModels } from "@shared/api"
import type { DietCodeMessage } from "@shared/ExtensionMessage"
import type { HistoryItem } from "@shared/HistoryItem"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useEffect, useMemo, useState } from "react"
import { ExtensionStateContext, useExtensionState } from "@/context/ExtensionStateContext"
import {
	createApiReqMessage,
	createAskMessage,
	createBrowserMessages,
	createErrorMessages,
	createLongMessages,
	createMessage,
	createMixedFormatMessages,
	createNewFormatMultiFileMessages,
	createPlanModeMessages,
	createReplaceDiffFormatPatchMessages,
	createSayToolMessage,
	createToolApprovalMessages,
	mockActiveMessages,
	mockApiConfiguration,
	mockApiConfigurationPlan,
	mockStreamingMessages,
	mockTaskHistory,
	STREAMING_NEW_FORMAT_PATCH_STAGES,
	STREAMING_REPLACE_DIFF_PATCH,
} from "./App.stories.fixtures"
import ChatView from "./components/chat/ChatView"

// Mock component that mimics App behavior but works in Storybook
const MockApp = () => {
	return <ChatView isHidden={false} showHistoryView={() => {}} />
}

// Constants
const SIDEBAR_CLASS = "flex flex-col justify-center h-[60%] w-[80%] overflow-hidden"
const ExtensionStateProviderMock = ExtensionStateContext.Provider

const meta: Meta<typeof MockApp> = {
	title: "Views/Chat",
	component: MockApp,
	parameters: {
		layout: "fullscreen",
		docs: {
			description: {
				component: `
The ChatView component is the main interface for interacting with LUMI. It provides a comprehensive chat experience with AI assistance, task management, and various tools.

**Key Features:**
- **Task Management**: Create, resume, and manage AI-assisted tasks
- **Message History**: View conversation history with rich formatting
- **File & Image Support**: Attach files and images to messages
- **Tool Integration**: Execute commands, browse files, and use various tools
- **Auto-approval**: Configure automatic approval for certain actions
- **Streaming Responses**: Real-time AI response streaming
- **Context Management**: Intelligent conversation context handling
- **Automatic Plan→Act Flow**: Planning and execution phases transition automatically (no manual mode toggle)
- **MCP Integration**: Model Context Protocol server support
- **Browser Automation**: Automated browser interactions
- **Checkpoint System**: Save and restore conversation states

**Use Cases:**
- Software development assistance
- Code review and refactoring
- File system operations
- Web browsing and research
- Task automation
- Learning and exploration

**Note**: In Storybook, some features like file operations, command execution, and API calls are mocked for demonstration purposes.
		`,
			},
		},
	},
	decorators: [
		(Story) => (
			<div className="w-full h-full flex justify-center items-center overflow-hidden">
				<div className={SIDEBAR_CLASS}>
					<Story />
				</div>
			</div>
		),
	],
}

export default meta
type Story = StoryObj<typeof MockApp>

// Reusable state and decorator factories
const createMockState = (overrides: any = {}) => ({
	...useExtensionState(),
	useAutoCondense: true,
	version: "0.0.1-stories",
	welcomeViewCompleted: true,
	dietcodeMessages: mockActiveMessages,
	taskHistory: mockTaskHistory,
	apiConfiguration: mockApiConfiguration,
	openRouterModels: cloudflareModels,
	backgroundEditEnabled: false,
	...overrides,
})

const createStoryDecorator =
	(stateOverrides: any = {}) =>
	(Story: any) => {
		const mockState = useMemo(() => createMockState(stateOverrides), [])
		return (
			<ExtensionStateProviderMock value={mockState}>
				<div className="w-full h-full flex justify-center items-center overflow-hidden">
					<div className={SIDEBAR_CLASS}>
						<Story />
					</div>
				</div>
			</ExtensionStateProviderMock>
		)
	}

export const EmptyState: Story = {
	decorators: [createStoryDecorator({ dietcodeMessages: [], taskHistory: [], isNewUser: true })],
	parameters: {
		docs: {
			description: {
				story: "Shows the empty state for first-time users with no conversation history or active tasks.",
			},
		},
	},
}

export const ReturnUser: Story = {
	decorators: [createStoryDecorator({ dietcodeMessages: [], taskHistory: mockTaskHistory, isNewUser: false })],
	parameters: {
		docs: {
			description: {
				story: "Shows the home screen populated with conversation history for returning users.",
			},
		},
	},
}

export const ActiveConversation: Story = {
	decorators: [createStoryDecorator({ task: mockTaskHistory[0], currentTaskItem: mockTaskHistory[0] })],
	parameters: {
		docs: {
			description: {
				story: "An active conversation showing a typical interaction with LUMI, including task creation, tool usage, and AI responses.",
			},
		},
	},
}

export const StreamingResponse: Story = {
	decorators: [createStoryDecorator({ dietcodeMessages: mockStreamingMessages })],
	parameters: {
		docs: {
			description: {
				story: "Shows a streaming response in progress, demonstrating real-time AI response rendering.",
			},
		},
	},
}

export const LongConversation: Story = {
	decorators: [createStoryDecorator({ dietcodeMessages: createLongMessages() })],
	parameters: {
		docs: {
			description: {
				story: "A longer conversation showing multiple tool uses, file creation, and command execution in a complex development task.",
			},
		},
	},
}

// Optimized message patterns for common scenarios
export const ErrorState: Story = {
	decorators: [createStoryDecorator({ dietcodeMessages: createErrorMessages() })],
	parameters: {
		docs: {
			description: {
				story: "Shows how LUMI handles and displays error messages, helping users understand and resolve issues.",
			},
		},
	},
}

export const AutoApprovalEnabled: Story = {
	decorators: [
		createStoryDecorator({
			autoApprovalSettings: {
				...DEFAULT_AUTO_APPROVAL_SETTINGS,
				enabled: true,
			},
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows the interface with auto-approval enabled, allowing LUMI to execute certain actions automatically without user confirmation.",
			},
		},
	},
}

export const PlanMode: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: createPlanModeMessages(),
			apiConfiguration: mockApiConfigurationPlan,
			mode: "plan" as const,
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows LUMI in Plan mode, where it focuses on creating detailed plans and discussing approaches before implementation.",
			},
		},
	},
}

export const BrowserAutomation: Story = {
	decorators: [createStoryDecorator({ dietcodeMessages: createBrowserMessages() })],
	parameters: {
		docs: {
			description: {
				story: "Shows LUMI performing browser automation tasks, including launching browsers, clicking elements, and testing web applications.",
			},
		},
	},
}

// Optimized stories using ask message pattern
export const ToolApproval: Story = {
	decorators: [createStoryDecorator({ dietcodeMessages: createToolApprovalMessages() })],
	parameters: {
		docs: {
			description: {
				story: "Shows tool approval request with Approve/Reject buttons for file operations.",
			},
		},
	},
}

export const ToolSave: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Update the README file with new instructions"),
				createMessage(4.7, "say", "text", "I'll update your README file with the new instructions."),
				createAskMessage("tool", JSON.stringify({ tool: "editedExistingFile", path: "README.md" })),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows file save request with Save/Reject buttons for file editing operations.",
			},
		},
	},
}

// Quick story generators for common patterns
const quickStory = (
	name: string,
	askType: string,
	text: string,
	description: string,
	streamingFailedMessage?: string,
): Story => ({
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				...createLongMessages(),
				createMessage(6, "say", "task", `Help with ${name.toLowerCase()}`),
				createMessage(5, "say", "reasoning", `Thinking about helping user with ${name.toLowerCase()}`),
				createMessage(4.7, "say", "text", `I'll help you with ${name.toLowerCase()}.`),
				createAskMessage(askType, text, streamingFailedMessage),
			],
		}),
	],
	parameters: { docs: { description: { story: description } } },
})

export const CommandExecution: Story = quickStory(
	"Command Execution",
	"command",
	"npm install",
	"Shows command execution request with Run Command/Reject buttons.",
)

export const CommandOutput: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createAskMessage("command", "npm install"),
				createAskMessage("command_output", "Installing packages... This may take a few minutes."),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows command output with Proceed While Running button during command execution.",
			},
		},
	},
}

// Batch create remaining optimized stories
export const ApiRequestFailed = quickStory(
	"API Request Failed",
	"api_req_failed",
	"API request failed due to network timeout. Would you like to retry?",
	"Shows error recovery options with Retry/Start New Task buttons when API requests fail.",
)
export const MistakeLimitReached = quickStory(
	"Mistake Limit",
	"mistake_limit_reached",
	"I've made several attempts to fix this issue but haven't been successful.",
	"Shows mistake limit reached state with Proceed Anyways/Start New Task options.",
)
export const CompletionResult = quickStory(
	"Task Completion",
	"completion_result",
	"Task completed successfully! I've implemented all the requested features.\n\nWould you like to start a new task?\n\n- View Changes\n- Start New Task\n- Resume Previous Task HAS_CHANGES",
	"Shows task completion state with Start New Task button.",
)
export const BrowserActionLaunch = quickStory(
	"Browser Launch",
	"browser_action_launch",
	"Launch browser to test the website at http://localhost:3000",
	"Shows browser action approval with Approve/Reject buttons for browser launch.",
)
export const McpServerUsage = quickStory(
	"MCP Server",
	"use_mcp_server",
	JSON.stringify({ tool: "get_weather", location: "New York" }),
	"Shows MCP server usage approval with Approve/Reject buttons for external tool usage.",
)
export const Followup = quickStory(
	"Follow-up",
	"followup",
	"What would you like me to work on next?",
	"Shows followup question state where LUMI asks for next steps.",
)
export const ResumeTask = quickStory(
	"Resume Task",
	"resume_task",
	"Would you like to resume the previous task?",
	"Shows resume task option for continuing interrupted work.",
)
export const NewTaskWithContext = quickStory(
	"New Task",
	"new_task",
	"Start a new task with the current conversation context",
	"Shows new task creation with context preservation option.",
)
export const ApiRequestActive: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "text", "Processing your request...", { partial: true }),
				createApiReqMessage(4.7, "Making API request to generate response", { partial: true }),
			],
		}),
	],
	parameters: { docs: { description: { story: "Shows active API request state with Cancel button available." } } },
}
export const PlanModeResponse = quickStory(
	"Plan Mode Response",
	"plan_mode_respond",
	"Here's my comprehensive plan for refactoring your React application with TypeScript migration and performance optimization phases.\n\n\n\n\nPhase 1: TypeScript Migration\n1. Set up TypeScript in the project\n2. Rename .js files to .tsx/.ts\n3. Add type definitions for components and props\n4. Fix type errors and ensure type safety\n\nPhase 2: Performance Optimization\n1. Analyze current performance bottlenecks\n2. Implement code-splitting and lazy loading\n3. Optimize rendering with React.memo and useCallback\n4. Minimize bundle size with tree-shaking and minification\n5. Test performance improvements using profiling tools",
	"Shows legacy plan mode response (historical). New tasks use non-blocking plan_summary with automatic act transition.",
)
export const PlanSummary: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Add JWT authentication"),
				createMessage(
					4.7,
					"say",
					"plan_summary",
					JSON.stringify({
						response:
							"## Overview\nMigrate auth to JWT with refresh tokens.\n\n## Key Changes\n- `src/auth/` — new token service\n- `src/middleware/` — validate JWT\n\n## Implementation Steps\n1. Add token service\n2. Update login route\n3. Add middleware\n4. Write tests",
					}),
				),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows non-blocking plan summary with automatic transition to implementation.",
			},
		},
	},
}
export const CondenseConversation = quickStory(
	"Condense Conversation",
	"condense",
	"Would you like me to condense the conversation to improve performance?",
	"Shows utility action to condense conversation for better performance.",
)
export const ReportBug = quickStory(
	"Report Bug",
	"report_bug",
	JSON.stringify({
		steps_to_reproduce: "1. Open LUMI\n2. Start a new task\n3. Observe the error",
		what_happened: "LUMI crashes unexpectedly",
	}),
	"Shows utility action to report bugs to the GitHub repository.",
)
export const ResumeCompletedTask = quickStory(
	"Resume Completed Task type",
	"resume_completed_task",
	"The previous task has been completed. Would you like to start a new task?",
	"Shows Start New Task option for resume completed task.",
)

export const ShellIntegrationWarningWithSuggestion: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Run a command"),
				createMessage(4.7, "say", "text", "I'll run the command for you."),
				createMessage(4.5, "say", "shell_integration_warning_with_suggestion", ""),
			],
			vscodeTerminalExecutionMode: "vscodeTerminal",
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows shell integration warning guidance for the VS Code terminal.",
			},
		},
	},
}

export const ShellIntegrationWarning: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Run a command"),
				createMessage(4.7, "say", "text", "I'll run the command for you."),
				createMessage(4.5, "say", "shell_integration_warning", ""),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows shell integration unavailable warning with instructions to update VSCode and select a supported shell.",
			},
		},
	},
}

export const ErrorRetryInProgress: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Process a request"),
				createMessage(4.7, "say", "text", "Attempting to process your request."),
				createMessage(
					4.5,
					"say",
					"error_retry",
					JSON.stringify({ attempt: 2, maxAttempts: 5, delaySeconds: 10, failed: false }),
				),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows auto-retry in progress with attempt count and delay.",
			},
		},
	},
}

export const ErrorRetryFailed: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Process a request"),
				createMessage(4.7, "say", "text", "Attempting to process your request."),
				createMessage(
					4.5,
					"say",
					"error_retry",
					JSON.stringify({ attempt: 5, maxAttempts: 5, delaySeconds: 0, failed: true }),
				),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows auto-retry failed after max attempts with manual intervention required.",
			},
		},
	},
}

export const GenerateExplanationInProgress: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Explain my recent changes"),
				createMessage(4.7, "say", "text", "I'll generate an explanation of your changes."),
				createMessage(
					4.5,
					"say",
					"generate_explanation",
					JSON.stringify({
						title: "Authentication refactor",
						fromRef: "abc123def",
						toRef: "working directory",
						status: "generating",
					}),
				),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows explanation generation in progress with spinner.",
			},
		},
	},
}

export const GenerateExplanationComplete: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Explain my recent changes"),
				createMessage(4.7, "say", "text", "I'll generate an explanation of your changes."),
				createMessage(
					4.5,
					"say",
					"generate_explanation",
					JSON.stringify({
						title: "Authentication refactor",
						fromRef: "abc123def",
						toRef: "xyz789ghi",
						status: "complete",
					}),
				),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows successfully generated explanation with git refs.",
			},
		},
	},
}

export const GenerateExplanationError: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Explain my recent changes"),
				createMessage(4.7, "say", "text", "I'll generate an explanation of your changes."),
				createMessage(
					4.5,
					"say",
					"generate_explanation",
					JSON.stringify({
						title: "Authentication refactor",
						fromRef: "abc123def",
						toRef: "",
						status: "error",
						error: "Failed to generate explanation: Git repository not found",
					}),
				),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows explanation generation error with error message.",
			},
		},
	},
}

export const GenerateExplanationCancelled: Story = {
	decorators: [
		createStoryDecorator({
			dietcodeMessages: [
				createMessage(5, "say", "task", "Explain my recent changes"),
				createMessage(4.7, "say", "text", "I'll generate an explanation of your changes."),
				createMessage(
					4.5,
					"say",
					"generate_explanation",
					JSON.stringify({
						title: "Authentication refactor",
						fromRef: "abc123def",
						toRef: "",
						status: "generating",
					}),
				),
				createMessage(4.3, "ask", undefined, "Task was cancelled", { ask: "resume_task" }),
			],
		}),
	],
	parameters: {
		docs: {
			description: {
				story: "Shows explanation generation cancelled state (detected via resume_task message).",
			},
		},
	},
}

// Diff Edit Stories - New Format
export const DiffEditNewFormat: Story = {
	decorators: [createStoryDecorator({ backgroundEditEnabled: true, dietcodeMessages: createNewFormatMultiFileMessages() })],
	parameters: {
		docs: {
			description: {
				story: "Shows the new diff edit format with multiple file operations (Add, Update, Delete) displayed in an organized, expandable view.",
			},
		},
	},
}

export const DiffEditNewFormatStreaming: Story = {
	decorators: [
		(Story) => {
			const [messages, setMessages] = useState<DietCodeMessage[]>([
				createMessage(5, "say", "task", "Add TypeScript types to the user module"),
				createMessage(4.7, "say", "text", "I'll add TypeScript types to improve type safety."),
			])
			const mockState = useMemo(
				() => createMockState({ backgroundEditEnabled: true, dietcodeMessages: messages }),
				[messages],
			)

			useEffect(() => {
				const { partialPatch, morePatch, completePatch } = STREAMING_NEW_FORMAT_PATCH_STAGES
				const updateLatest = (content: string, partial: boolean) => {
					setMessages((prev: DietCodeMessage[]) => {
						const msg = createSayToolMessage(4.3, { tool: "editedExistingFile", path: "src/user/profile.ts", content }, { partial })
						return prev.length === 2 ? [...prev, msg] : [...prev.slice(0, -1), msg]
					})
				}
				const timer1 = setTimeout(() => updateLatest(partialPatch, true), 500)
				const timer2 = setTimeout(() => updateLatest(morePatch, true), 1500)
				const timer3 = setTimeout(() => updateLatest(completePatch, false), 2500)
				return () => {
					clearTimeout(timer1)
					clearTimeout(timer2)
					clearTimeout(timer3)
				}
			}, [])

			return (
				<ExtensionStateProviderMock value={mockState}>
					<div className="w-full h-full flex justify-center items-center overflow-hidden">
						<div className={SIDEBAR_CLASS}>
							<Story />
						</div>
					</div>
				</ExtensionStateProviderMock>
			)
		},
	],
	parameters: {
		docs: {
			description: {
				story: "Shows the new diff edit format while streaming (incomplete patch without End Patch marker).",
			},
		},
	},
}

// Diff Edit Stories - Replace Diff Edit Format
export const DiffEditReplaceDiffFormat: Story = {
	decorators: [createStoryDecorator({ backgroundEditEnabled: true, dietcodeMessages: createReplaceDiffFormatPatchMessages() })],
	parameters: {
		docs: {
			description: {
				story: "Shows the old SEARCH/REPLACE diff format (backward compatibility) with complete markers, automatically converted to the new format display.",
			},
		},
	},
}

export const DiffEditReplaceDiffFormatStreaming: Story = {
	decorators: [
		(Story) => {
			const [messages, setMessages] = useState<DietCodeMessage[]>([
				createMessage(5, "say", "task", "Update error handling"),
				createMessage(4.7, "say", "text", "I'll improve the error handling in the API client."),
			])
			const mockState = useMemo(
				() => createMockState({ backgroundEditEnabled: true, dietcodeMessages: messages }),
				[messages],
			)

			useEffect(() => {
				const patchChunks = STREAMING_REPLACE_DIFF_PATCH.split("\n")
				let currentIndex = 0

				const intervalId = setInterval(() => {
					if (currentIndex >= patchChunks.length) {
						clearInterval(intervalId)
						return
					}

					setMessages((prev: DietCodeMessage[]) => {
						const updated = [...prev]
						updated[updated.length - 1] = createSayToolMessage(
							4.3,
							{
								tool: "editedExistingFile",
								path: "src/auth/types.ts",
								content: patchChunks.slice(0, currentIndex + 1).join("\n"),
							},
							{ partial: currentIndex !== patchChunks.length - 1 },
						)
						return updated
					})

					currentIndex++
				}, 500)

				return () => clearInterval(intervalId)
			}, [])

			return (
				<ExtensionStateProviderMock value={mockState}>
					<div className="w-full h-full flex justify-center items-center overflow-hidden">
						<div className={SIDEBAR_CLASS}>
							<Story />
						</div>
					</div>
				</ExtensionStateProviderMock>
			)
		},
	],
	parameters: {
		docs: {
			description: {
				story: "Shows the old SEARCH/REPLACE diff format while streaming (incomplete, missing REPLACE marker), demonstrating graceful handling of partial content.",
			},
		},
	},
}

// Combined example showing both formats in one conversation
export const DiffEditMixedFormats: Story = {
	decorators: [createStoryDecorator({ dietcodeMessages: createMixedFormatMessages() })],
	parameters: {
		docs: {
			description: {
				story: "Shows a conversation using both search / replace and apply patch diff formats, demonstrating seamless backward compatibility and format detection.",
			},
		},
	},
}
