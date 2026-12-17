/** [LAYER: UI] */
import { DEFAULT_AUTO_APPROVAL_SETTINGS } from "@shared/AutoApprovalSettings"
import { type ModelInfo, openRouterDefaultModelId, openRouterDefaultModelInfo } from "@shared/api"
import { findLastIndex } from "@shared/array"
import { DEFAULT_BROWSER_SETTINGS } from "@shared/BrowserSettings"
import { Environment } from "@shared/config-types"
import { DEFAULT_PLATFORM, type ExtensionState } from "@shared/ExtensionMessage"
import { DEFAULT_FOCUS_CHAIN_SETTINGS } from "@shared/FocusChainSettings"
import { DEFAULT_MCP_DISPLAY_MODE } from "@shared/McpDisplayMode"
import type { McpServer, McpViewTab } from "@shared/mcp"
import { EmptyRequest } from "@shared/proto/dietcode/common"
import type { OpenRouterCompatibleModelInfo } from "@shared/proto/dietcode/models"
import { type TerminalProfile } from "@shared/proto/dietcode/state"
import { convertProtoToDietCodeMessage } from "@shared/proto-conversions/dietcode-message"
import { convertProtoMcpServersToMcpServers } from "@shared/proto-conversions/mcp/mcp-server-conversion"
import { fromProtobufModels } from "@shared/proto-conversions/models/typeConversion"
import type React from "react"
import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { McpServiceClient, ModelsServiceClient, StateServiceClient, UiServiceClient } from "../services/grpc-client"
import { useRequiredContext } from "./useRequiredContext"

const EMPTY_TOGGLES: Record<string, boolean> = Object.freeze({})

export interface ExtensionStateContextType extends ExtensionState {
	didHydrateState: boolean
	openRouterModels: Record<string, ModelInfo>
	mcpServers: McpServer[]
	availableTerminalProfiles: TerminalProfile[]

	// View state
	showMcp: boolean
	mcpTab?: McpViewTab
	showSettings: boolean
	settingsTargetSection?: string
	showHistory: boolean
	showAccount: boolean
	showWorktrees: boolean
	expandTaskHeader: boolean

	// Setters
	setMcpServers: (value: McpServer[]) => void
	setExpandTaskHeader: (value: boolean) => void

	// Refresh functions
	refreshOpenRouterModels: () => void

	// Navigation functions
	navigateToMcp: (tab?: McpViewTab) => void
	navigateToSettings: (targetSection?: string) => void
	navigateToHistory: () => void
	navigateToAccount: () => void
	navigateToWorktrees: () => void
	navigateToChat: () => void

	// Hide functions
	hideSettings: () => void
	hideHistory: () => void
	hideAccount: () => void
	hideWorktrees: () => void
	closeMcpView: () => void

	// Event callbacks
	onRelinquishControl: (callback: () => void) => () => void
}

export const ExtensionStateContext = createContext<ExtensionStateContextType | undefined>(undefined)

export const ExtensionStateContextProvider: React.FC<{
	children: React.ReactNode
}> = ({ children }) => {
	// UI view state
	const [showMcp, setShowMcp] = useState(false)
	const [mcpTab, setMcpTab] = useState<McpViewTab | undefined>(undefined)
	const [showSettings, setShowSettings] = useState(false)
	const [settingsTargetSection, setSettingsTargetSection] = useState<string | undefined>(undefined)
	const [showHistory, setShowHistory] = useState(false)
	const [showAccount, setShowAccount] = useState(false)
	const [showWorktrees, setShowWorktrees] = useState(false)

	// Helper for MCP view
	const closeMcpView = useCallback(() => {
		setShowMcp(false)
		setMcpTab(undefined)
	}, [])

	// Hide functions
	const hideSettings = useCallback(() => {
		setShowSettings(false)
		setSettingsTargetSection(undefined)
	}, [])
	const hideHistory = useCallback(() => setShowHistory(false), [])
	const hideAccount = useCallback(() => setShowAccount(false), [])
	const hideWorktrees = useCallback(() => setShowWorktrees(false), [])

	// Navigation functions
	const navigateToMcp = useCallback((tab?: McpViewTab) => {
		setShowSettings(false)
		setShowHistory(false)
		setShowAccount(false)
		setShowWorktrees(false)
		if (tab) {
			setMcpTab(tab)
		}
		setShowMcp(true)
	}, [])

	const navigateToSettings = useCallback(
		(targetSection?: string) => {
			setShowHistory(false)
			closeMcpView()
			setShowAccount(false)
			setShowWorktrees(false)
			setSettingsTargetSection(targetSection)
			setShowSettings(true)
		},
		[closeMcpView],
	)

	const navigateToHistory = useCallback(() => {
		setShowSettings(false)
		closeMcpView()
		setShowAccount(false)
		setShowWorktrees(false)
		setShowHistory(true)
	}, [closeMcpView])

	const navigateToAccount = useCallback(() => {
		setShowSettings(false)
		closeMcpView()
		setShowHistory(false)
		setShowWorktrees(false)
		setShowAccount(true)
	}, [closeMcpView])

	const navigateToWorktrees = useCallback(() => {
		setShowSettings(false)
		closeMcpView()
		setShowHistory(false)
		setShowAccount(false)
		setShowWorktrees(true)
	}, [closeMcpView])

	const navigateToChat = useCallback(() => {
		setShowSettings(false)
		closeMcpView()
		setShowHistory(false)
		setShowAccount(false)
		setShowWorktrees(false)
	}, [closeMcpView])

	const [state, setState] = useState<ExtensionState>({
		version: "",
		dietcodeMessages: [],
		taskHistory: [],
		shouldShowAnnouncement: false,
		autoApprovalSettings: DEFAULT_AUTO_APPROVAL_SETTINGS,
		browserSettings: DEFAULT_BROWSER_SETTINGS,
		focusChainSettings: DEFAULT_FOCUS_CHAIN_SETTINGS,
		preferredLanguage: "English",
		mode: "act",
		platform: DEFAULT_PLATFORM,
		environment: Environment.production,
		planActSeparateModelsSetting: true,
		enableCheckpointsSetting: true,
		mcpDisplayMode: DEFAULT_MCP_DISPLAY_MODE,
		globalDietCodeRulesToggles: {},
		localDietCodeRulesToggles: {},
		localCursorRulesToggles: {},
		localWindsurfRulesToggles: {},
		localAgentsRulesToggles: {},
		localWorkflowToggles: {},
		globalWorkflowToggles: {},
		shellIntegrationTimeout: 4000,
		terminalReuseEnabled: true,
		vscodeTerminalExecutionMode: "vscodeTerminal",
		terminalOutputLineLimit: 500,
		maxConsecutiveMistakes: 3,
		defaultTerminalProfile: "default",
		isNewUser: false,
		welcomeViewCompleted: false,
		mcpResponsesCollapsed: false,
		strictPlanModeEnabled: false,
		yoloModeToggled: true,
		customPrompt: undefined,
		useAutoCondense: false,
		dietcodeWebToolsEnabled: { user: true, featureFlag: false },
		worktreesEnabled: { user: true, featureFlag: false },
		favoritedModelIds: [],
		lastDismissedInfoBannerVersion: 0,
		lastDismissedModelBannerVersion: 0,
		optOutOfRemoteConfig: false,
		remoteConfigSettings: {},
		backgroundCommandRunning: false,
		backgroundCommandTaskId: undefined,
		lastDismissedCliBannerVersion: 0,
		backgroundEditEnabled: false,
		doubleCheckCompletionEnabled: false,
		auditCompletionGateEnabled: false,
		auditCompletionGateThreshold: 50,
		auditCompletionGateCriticalOnly: false,
		auditAdvisoryEscalationEnabled: false,
		auditAdvisoryAutoScrollMode: "critical",
		auditPlanRegressionGateEnabled: false,
		auditToolOutputAdvisoryEnabled: true,
		agentSwarmEnabled: false,
		agentSwarmCriticalCompletionReviewEnabled: false,
		agentSwarmHierarchicalDeferEnabled: false,
		agentSwarmDefaultDeferBoundary: "safe_boundary",
		agentSwarmAutoDeferOnCompletionReview: true,
		agentSwarmMaxInitialCompletionReviews: 1,
		agentSwarmMaxCorrectiveVerificationPasses: 1,
		agentSwarmLegionEnabled: true,
		agentSwarmLegionStrategy: "adaptive",
		agentSwarmLegionMaxSpecialists: 4,
		globalSkillsToggles: {},
		localSkillsToggles: {},
		workspaceRoots: [],
		primaryRootIndex: 0,
		isMultiRootWorkspace: false,
		multiRootSetting: { user: false, featureFlag: false },
		hooksEnabled: false,
		nativeToolCallSetting: false,
		enableParallelToolCalling: false,
	})
	const [expandTaskHeader, setExpandTaskHeader] = useState(false)
	const [didHydrateState, setDidHydrateState] = useState(false)

	const [openRouterModels, setOpenRouterModels] = useState<Record<string, ModelInfo>>({
		[openRouterDefaultModelId]: openRouterDefaultModelInfo,
	})
	const [availableTerminalProfiles, setAvailableTerminalProfiles] = useState<TerminalProfile[]>([])
	const [mcpServers, setMcpServers] = useState<McpServer[]>([])

	// Subscription cancellation refs
	const stateSubscriptionRef = useRef<(() => void) | null>(null)
	const mcpButtonUnsubscribeRef = useRef<(() => void) | null>(null)
	const historyButtonClickedSubscriptionRef = useRef<(() => void) | null>(null)
	const chatButtonUnsubscribeRef = useRef<(() => void) | null>(null)
	const accountButtonClickedSubscriptionRef = useRef<(() => void) | null>(null)
	const settingsButtonClickedSubscriptionRef = useRef<(() => void) | null>(null)
	const worktreesButtonClickedSubscriptionRef = useRef<(() => void) | null>(null)
	const partialMessageUnsubscribeRef = useRef<(() => void) | null>(null)
	const openRouterModelsUnsubscribeRef = useRef<(() => void) | null>(null)
	const relinquishControlUnsubscribeRef = useRef<(() => void) | null>(null)
	const mcpServersSubscriptionRef = useRef<(() => void) | null>(null)

	const relinquishControlCallbacks = useRef<Set<() => void>>(new Set())

	const onRelinquishControl = useCallback((callback: () => void) => {
		relinquishControlCallbacks.current.add(callback)
		return () => {
			relinquishControlCallbacks.current.delete(callback)
		}
	}, [])

	// Subscribe to state updates and UI events using the gRPC streaming API
	useEffect(() => {
		let isMounted = true

		stateSubscriptionRef.current = StateServiceClient.subscribeToState(EmptyRequest.create({}), {
			onResponse: (response) => {
				if (response.stateJson) {
					try {
						const stateData = JSON.parse(response.stateJson) as ExtensionState
						setState((prevState) => {
							const incomingVersion = stateData.autoApprovalSettings?.version ?? 1
							const currentVersion = prevState.autoApprovalSettings?.version ?? 1
							const shouldUpdateAutoApproval = incomingVersion > currentVersion
							if (stateData.currentTaskItem?.id === prevState.currentTaskItem?.id) {
								stateData.dietcodeMessages = stateData.dietcodeMessages?.length
									? stateData.dietcodeMessages
									: prevState.dietcodeMessages
							}

							return {
								...stateData,
								browserSettings: {
									...DEFAULT_BROWSER_SETTINGS,
									...stateData.browserSettings,
									viewport: {
										...DEFAULT_BROWSER_SETTINGS.viewport,
										...stateData.browserSettings?.viewport,
									},
								},
								autoApprovalSettings: shouldUpdateAutoApproval
									? stateData.autoApprovalSettings
									: prevState.autoApprovalSettings,
							}
						})
						setDidHydrateState(true)
					} catch (error) {
						console.error("Error parsing state JSON:", error)
					}
				}
			},
			onError: (error) => {
				console.error("Error in state subscription:", error)
			},
			onComplete: () => {},
		})

		mcpButtonUnsubscribeRef.current = UiServiceClient.subscribeToMcpButtonClicked(
			{},
			{
				onResponse: () => navigateToMcp(),
				onError: (error) => console.error("Error in mcpButtonClicked subscription:", error),
				onComplete: () => {},
			},
		)

		historyButtonClickedSubscriptionRef.current = UiServiceClient.subscribeToHistoryButtonClicked(
			{},
			{
				onResponse: () => navigateToHistory(),
				onError: (error) => console.error("Error in history button clicked subscription:", error),
				onComplete: () => {},
			},
		)

		chatButtonUnsubscribeRef.current = UiServiceClient.subscribeToChatButtonClicked(
			{},
			{
				onResponse: () => navigateToChat(),
				onError: (error) => console.error("Error in chat button subscription:", error),
				onComplete: () => {},
			},
		)

		mcpServersSubscriptionRef.current = McpServiceClient.subscribeToMcpServers(EmptyRequest.create(), {
			onResponse: (response) => {
				if (response.mcpServers) {
					setMcpServers(convertProtoMcpServersToMcpServers(response.mcpServers))
				}
			},
			onError: (error) => console.error("Error in MCP servers subscription:", error),
			onComplete: () => {},
		})

		settingsButtonClickedSubscriptionRef.current = UiServiceClient.subscribeToSettingsButtonClicked(EmptyRequest.create({}), {
			onResponse: () => navigateToSettings(),
			onError: (error) => console.error("Error in settings button clicked subscription:", error),
			onComplete: () => {},
		})

		worktreesButtonClickedSubscriptionRef.current = UiServiceClient.subscribeToWorktreesButtonClicked(
			EmptyRequest.create({}),
			{
				onResponse: () => navigateToWorktrees(),
				onError: (error) => console.error("Error in worktrees button clicked subscription:", error),
				onComplete: () => {},
			},
		)

		partialMessageUnsubscribeRef.current = UiServiceClient.subscribeToPartialMessage(EmptyRequest.create({}), {
			onResponse: (protoMessage) => {
				try {
					if (!protoMessage.ts || protoMessage.ts <= 0) {
						console.error("Invalid timestamp in partial message:", protoMessage)
						return
					}

					const partialMessage = convertProtoToDietCodeMessage(protoMessage)
					setState((prevState) => {
						const lastIndex = findLastIndex(prevState.dietcodeMessages, (msg) => msg.ts === partialMessage.ts)
						if (lastIndex !== -1) {
							const existing = prevState.dietcodeMessages[lastIndex]
							if (
								existing &&
								existing.text === partialMessage.text &&
								existing.partial === partialMessage.partial &&
								existing.commandOutput === partialMessage.commandOutput &&
								existing.commandCompleted === partialMessage.commandCompleted
							) {
								return prevState
							}
							const newDietCodeMessages = [...prevState.dietcodeMessages]
							newDietCodeMessages[lastIndex] = partialMessage
							return { ...prevState, dietcodeMessages: newDietCodeMessages }
						}
						return prevState
					})
				} catch (error) {
					console.error("Failed to process partial message:", error, protoMessage)
				}
			},
			onError: (error) => console.error("Error in partialMessage subscription:", error),
			onComplete: () => {},
		})

		openRouterModelsUnsubscribeRef.current = ModelsServiceClient.subscribeToOpenRouterModels(EmptyRequest.create({}), {
			onResponse: (response: OpenRouterCompatibleModelInfo) => {
				const models = fromProtobufModels(response.models)
				setOpenRouterModels({
					[openRouterDefaultModelId]: openRouterDefaultModelInfo,
					...models,
				})
			},
			onError: (error) => console.error("Error in OpenRouter models subscription:", error),
			onComplete: () => {},
		})

		UiServiceClient.initializeWebview(EmptyRequest.create({})).catch((error) => {
			console.error("Failed to initialize webview via gRPC:", error)
		})

		accountButtonClickedSubscriptionRef.current = UiServiceClient.subscribeToAccountButtonClicked(EmptyRequest.create(), {
			onResponse: () => navigateToAccount(),
			onError: (error) => console.error("Error in account button clicked subscription:", error),
			onComplete: () => {},
		})

		StateServiceClient.getAvailableTerminalProfiles(EmptyRequest.create({}))
			.then((response) => {
				if (isMounted) {
					setAvailableTerminalProfiles(response.profiles)
				}
			})
			.catch((error) => console.error("Failed to fetch available terminal profiles:", error))

		relinquishControlUnsubscribeRef.current = UiServiceClient.subscribeToRelinquishControl(EmptyRequest.create({}), {
			onResponse: () => {
				relinquishControlCallbacks.current.forEach((callback) => {
					callback()
				})
			},
			onError: (error) => console.error("Error in relinquishControl subscription:", error),
			onComplete: () => {},
		})

		return () => {
			isMounted = false
			for (const ref of [
				stateSubscriptionRef,
				mcpButtonUnsubscribeRef,
				historyButtonClickedSubscriptionRef,
				chatButtonUnsubscribeRef,
				accountButtonClickedSubscriptionRef,
				settingsButtonClickedSubscriptionRef,
				worktreesButtonClickedSubscriptionRef,
				partialMessageUnsubscribeRef,
				openRouterModelsUnsubscribeRef,
				relinquishControlUnsubscribeRef,
				mcpServersSubscriptionRef,
			]) {
				if (ref.current) {
					ref.current()
					ref.current = null
				}
			}
		}
	}, [
		navigateToAccount,
		navigateToChat,
		navigateToHistory,
		navigateToMcp,
		navigateToSettings,
		navigateToWorktrees,
	])

	const didAttemptOpenRouterRefreshRef = useRef(false)
	const refreshOpenRouterModels = useCallback(() => {
		ModelsServiceClient.refreshOpenRouterModelsRpc(EmptyRequest.create({}))
			.then((response: OpenRouterCompatibleModelInfo) => {
				const models = fromProtobufModels(response.models)
				setOpenRouterModels({
					[openRouterDefaultModelId]: openRouterDefaultModelInfo,
					...models,
				})
			})
			.catch((error: Error) => console.error("Failed to refresh OpenRouter models:", error))
	}, [])

	// Auto-refresh OpenRouter models once on startup if only the default entry is present
	useEffect(() => {
		if (didAttemptOpenRouterRefreshRef.current) {
			return
		}
		if (!openRouterModels || Object.keys(openRouterModels).length <= 1) {
			didAttemptOpenRouterRefreshRef.current = true
			refreshOpenRouterModels()
		}
	}, [refreshOpenRouterModels, openRouterModels])

	const contextValue = useMemo<ExtensionStateContextType>(
		() => ({
			...state,
			didHydrateState,
			openRouterModels,
			mcpServers,
			availableTerminalProfiles,
			showMcp,
			mcpTab,
			showSettings,
			settingsTargetSection,
			showHistory,
			showAccount,
			showWorktrees,
			globalDietCodeRulesToggles: state.globalDietCodeRulesToggles || EMPTY_TOGGLES,
			localDietCodeRulesToggles: state.localDietCodeRulesToggles || EMPTY_TOGGLES,
			localCursorRulesToggles: state.localCursorRulesToggles || EMPTY_TOGGLES,
			localWindsurfRulesToggles: state.localWindsurfRulesToggles || EMPTY_TOGGLES,
			localAgentsRulesToggles: state.localAgentsRulesToggles || EMPTY_TOGGLES,
			localWorkflowToggles: state.localWorkflowToggles || EMPTY_TOGGLES,
			globalWorkflowToggles: state.globalWorkflowToggles || EMPTY_TOGGLES,
			remoteRulesToggles: state.remoteRulesToggles || EMPTY_TOGGLES,
			remoteWorkflowToggles: state.remoteWorkflowToggles || EMPTY_TOGGLES,
			enableCheckpointsSetting: state.enableCheckpointsSetting,
			currentFocusChainChecklist: state.currentFocusChainChecklist,

			// Navigation functions
			navigateToMcp,
			navigateToSettings,
			navigateToHistory,
			navigateToAccount,
			navigateToWorktrees,
			navigateToChat,

			// Hide functions
			hideSettings,
			hideHistory,
			hideAccount,
			hideWorktrees,
			closeMcpView,

			// Setters & refresh
			setMcpServers,
			refreshOpenRouterModels,
			onRelinquishControl,
			expandTaskHeader,
			setExpandTaskHeader,
		}),
		[
			state,
			didHydrateState,
			openRouterModels,
			mcpServers,
			availableTerminalProfiles,
			showMcp,
			mcpTab,
			showSettings,
			settingsTargetSection,
			showHistory,
			showAccount,
			showWorktrees,
			navigateToMcp,
			navigateToSettings,
			navigateToHistory,
			navigateToAccount,
			navigateToWorktrees,
			navigateToChat,
			hideSettings,
			hideHistory,
			hideAccount,
			hideWorktrees,
			closeMcpView,
			refreshOpenRouterModels,
			onRelinquishControl,
			expandTaskHeader,
		],
	)

	return <ExtensionStateContext.Provider value={contextValue}>{children}</ExtensionStateContext.Provider>
}

export const useExtensionState = () =>
	useRequiredContext(ExtensionStateContext, "useExtensionState", "ExtensionStateContextProvider")
