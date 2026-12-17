/** [LAYER: DOMAIN] */
export interface CommandExecutionStateData {
	status:
		| "running"
		| "background"
		| "completed"
		| "failed"
		| "cancelled"
		| "stopping"
		| "stop_failed"
		| "unconfirmed"
		| "unknown"
		| "not_started"
	detail?: string
	exitCode?: number
	signal?: string
	terminalClosed?: boolean
	executionId?: string
	taskId?: string
	terminalId?: number
}

export interface DietCodeMessage {
	ts: number
	type: "ask" | "say"
	ask?: string
	say?: string
	text?: string
	reasoning?: string
	images?: string[]
	files?: string[]
	partial?: boolean
	commandCompleted?: boolean
	commandOutput?: string
	commandExecution?: CommandExecutionStateData
	lastCheckpointHash?: string
	isCheckpointCheckedOut?: boolean
	isOperationOutsideWorkspace?: boolean
	conversationHistoryIndex?: number
	conversationHistoryDeletedRange?: [number, number]
	modelInfo?: {
		providerId: string
		modelId: string
	}
}

export interface HistoryItem {
	id: string
	ulid?: string
	ts: number
	task: string
	tokensIn: number
	tokensOut: number
	cacheWrites?: number
	cacheReads?: number
	totalCost: number
	size?: number
	shadowGitConfigWorkTree?: string
	conversationHistoryDeletedRange?: [number, number]
	isFavorited?: boolean
	checkpointManagerErrorMessage?: string
	modelId?: string
}

export interface WorkspaceRootInfo {
	path: string
	name: string
	vcs: "git" | "none"
	commitHash?: string
}

interface AutoApprovalSettingsData {
	version: number
	actions: {
		readFiles: boolean
		readFilesExternally: boolean
		editFiles: boolean
		editFilesExternally: boolean
		executeSafeCommands: boolean
		executeAllCommands: boolean
		useBrowser: boolean
		useMcp: boolean
	}
	enableNotifications: boolean
}

interface BrowserSettingsData {
	viewport: {
		width: number
		height: number
	}
	remoteBrowserHost?: string
	remoteBrowserEnabled?: boolean
	chromeExecutablePath?: string
	disableToolUse?: boolean
	customArgs?: string
}

interface FocusChainSettingsData {
	enabled: boolean
	remindDietCodeInterval: number
}

export interface ExtensionStateData {
	isNewUser: boolean
	welcomeViewCompleted: boolean
	telemetryOptIn: boolean
	legalAccepted: boolean
	apiConfiguration: Record<string, unknown>
	autoApprovalSettings: AutoApprovalSettingsData
	browserSettings: BrowserSettingsData
	preferredLanguage: string
	mode: "plan" | "act"
	dietcodeMessages: DietCodeMessage[]
	currentTaskItem?: HistoryItem
	currentFocusChainChecklist?: string | null
	mcpDisplayMode: "rich" | "plain" | "markdown"
	planActSeparateModelsSetting: boolean
	enableCheckpointsSetting: boolean
	platform: string
	environment: string
	shouldShowAnnouncement: boolean
	taskHistory: HistoryItem[]
	shellIntegrationTimeout: number
	terminalReuseEnabled: boolean
	terminalOutputLineLimit: number
	maxConsecutiveMistakes: number
	defaultTerminalProfile: string
	vscodeTerminalExecutionMode: string
	backgroundCommandRunning: boolean
	backgroundCommandTaskId?: string
	version: string
	globalDietCodeRulesToggles: Record<string, boolean>
	localDietCodeRulesToggles: Record<string, boolean>
	localWorkflowToggles: Record<string, boolean>
	globalWorkflowToggles: Record<string, boolean>
	localCursorRulesToggles: Record<string, boolean>
	localWindsurfRulesToggles: Record<string, boolean>
	localAgentsRulesToggles: Record<string, boolean>
	mcpResponsesCollapsed: boolean
	strictPlanModeEnabled: boolean
	yoloModeToggled: boolean
	customPrompt?: string
	useAutoCondense: boolean
	dietcodeWebToolsEnabled: { user: boolean; featureFlag: boolean }
	worktreesEnabled: { user: boolean; featureFlag: boolean }
	focusChainSettings: FocusChainSettingsData
	favoritedModelIds: string[]
	workspaceRoots: WorkspaceRootInfo[]
	primaryRootIndex: number
	isMultiRootWorkspace: boolean
	multiRootSetting: { user: boolean; featureFlag: boolean }
	lastDismissedInfoBannerVersion: number
	lastDismissedModelBannerVersion: number
	lastDismissedCliBannerVersion: number
	optOutOfRemoteConfig: boolean
	remoteConfigSettings: Record<string, unknown>
	backgroundEditEnabled: boolean
	doubleCheckCompletionEnabled: boolean
	auditCompletionGateEnabled: boolean
	auditCompletionGateThreshold: number
	auditCompletionGateCriticalOnly: boolean
	auditAdvisoryEscalationEnabled: boolean
	auditAdvisoryAutoScrollMode: "never" | "critical" | "all"
	auditPlanRegressionGateEnabled: boolean
	auditToolOutputAdvisoryEnabled: boolean
	agentSwarmEnabled: boolean
	agentSwarmCriticalCompletionReviewEnabled: boolean
	agentSwarmHierarchicalDeferEnabled: boolean
	agentSwarmDefaultDeferBoundary: "before_turn" | "safe_boundary" | "immediate"
	agentSwarmAutoDeferOnCompletionReview: boolean
	agentSwarmMaxInitialCompletionReviews: number
	agentSwarmMaxCorrectiveVerificationPasses: number
	agentSwarmLegionEnabled: boolean
	agentSwarmLegionStrategy: string
	agentSwarmLegionMaxSpecialists: number
	globalSkillsToggles: Record<string, boolean>
	localSkillsToggles: Record<string, boolean>
	hooksEnabled: boolean
	nativeToolCallSetting: boolean
	enableParallelToolCalling: boolean
	openAiCodexIsAuthenticated?: boolean
	openAiCodexAuthInProgress?: boolean
	opencodeIsAuthenticated?: boolean
	opencodeAuthInProgress?: boolean
}
