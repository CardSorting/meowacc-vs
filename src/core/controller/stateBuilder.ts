/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index"
import * as path from "node:path"
import { resolvePreferredLanguage } from "@plumbing/locale"
import { ExtensionRegistryInfo } from "@plumbing/registry"
import type { DietCodeMessage, ExtensionStateData, HistoryItem, WorkspaceRootInfo } from "@domain/messages-dietcode"
import {
	DietCodeAsk,
	DietCodeMessageType,
	DietCodeSay,
	DietCodeMessage as ProtoDietCodeMessage,
} from "@shared/proto/dietcode/ui"
import { ZERO_KEY_LOCAL_PROVIDERS } from "@domain/runtime-types"
import type { IStorageContext } from "@domain/interfaces/index"
import { normalizeWebviewProviderId, SECRET_FIELD_KEYS } from "./providerMapping"
import { listTaskHistoryFromStorage } from "./taskHistory"

const SAY_TO_PROTO: Record<string, DietCodeSay> = {
	task: DietCodeSay.TASK,
	error: DietCodeSay.ERROR,
	api_req_started: DietCodeSay.API_REQ_STARTED,
	api_req_finished: DietCodeSay.API_REQ_FINISHED,
	text: DietCodeSay.TEXT,
	reasoning: DietCodeSay.REASONING,
	completion_result: DietCodeSay.COMPLETION_RESULT_SAY,
	user_feedback: DietCodeSay.USER_FEEDBACK,
	command: DietCodeSay.COMMAND_SAY,
	command_output: DietCodeSay.COMMAND_OUTPUT_SAY,
	tool: DietCodeSay.TOOL_SAY,
	info: DietCodeSay.INFO,
}

const ASK_TO_PROTO: Record<string, DietCodeAsk> = {
	followup: DietCodeAsk.FOLLOWUP,
	plan_mode_respond: DietCodeAsk.PLAN_MODE_RESPOND,
	command: DietCodeAsk.COMMAND,
	command_output: DietCodeAsk.COMMAND_OUTPUT,
	completion_result: DietCodeAsk.COMPLETION_RESULT,
	tool: DietCodeAsk.TOOL,
	api_req_failed: DietCodeAsk.API_REQ_FAILED,
	resume_task: DietCodeAsk.RESUME_TASK,
	resume_completed_task: DietCodeAsk.RESUME_COMPLETED_TASK,
}

export function toProtoDietCodeMessage(msg: DietCodeMessage): ProtoDietCodeMessage {
	return ProtoDietCodeMessage.create({
		ts: msg.ts,
		type: msg.type === "ask" ? DietCodeMessageType.ASK : DietCodeMessageType.SAY,
		ask: msg.ask ? (ASK_TO_PROTO[msg.ask] ?? DietCodeAsk.FOLLOWUP) : DietCodeAsk.FOLLOWUP,
		say: msg.say ? (SAY_TO_PROTO[msg.say] ?? DietCodeSay.TEXT) : DietCodeSay.TEXT,
		text: msg.text ?? "",
		reasoning: msg.reasoning ?? "",
		images: msg.images ?? [],
		files: msg.files ?? [],
		partial: msg.partial ?? false,
		lastCheckpointHash: msg.lastCheckpointHash ?? "",
		commandCompleted: msg.commandCompleted,
		commandOutput: msg.commandOutput,
		commandExecution: msg.commandExecution,
		modelInfo: msg.modelInfo,
	})
}

interface StateBuilderInput {
	storage: IStorageContext
	dietcodeMessages: DietCodeMessage[]
	currentTaskItem?: HistoryItem
}

export async function buildExtensionStateData(input: StateBuilderInput): Promise<ExtensionStateData> {
	const { storage, dietcodeMessages, currentTaskItem } = input
	const globalAll = storage.globalState.getAll()
	const taskHistory = listTaskHistoryFromStorage(storage)
	const persistedApi = (storage.globalState.get<Record<string, unknown>>("apiConfiguration") ?? {}) as Record<
		string,
		unknown
	>
	const apiConfiguration: Record<string, unknown> = { ...persistedApi }
	if (apiConfiguration.planModeApiProvider !== undefined) {
		apiConfiguration.planModeApiProvider = normalizeWebviewProviderId(apiConfiguration.planModeApiProvider)
	}
	if (apiConfiguration.actModeApiProvider !== undefined) {
		apiConfiguration.actModeApiProvider = normalizeWebviewProviderId(apiConfiguration.actModeApiProvider)
	}
	for (const key of SECRET_FIELD_KEYS) {
		const val = storage.secrets.get(key)
		if (val) {
			apiConfiguration[key] = val
		}
	}

	let workspaceRoots: WorkspaceRootInfo[] = []
	try {
		const ws = await getHostProvider().hostBridge.workspaceClient.getWorkspacePaths({})
		workspaceRoots = (ws.paths ?? []).map((p) => ({
			path: p,
			name: path.basename(p) || p,
			vcs: "git" as const,
		}))
	} catch {
		workspaceRoots = []
	}

	const autoApproval = (globalAll.autoApprovalSettings as ExtensionStateData["autoApprovalSettings"] | undefined) ?? {
		version: 1,
		actions: {
			readFiles: true,
			readFilesExternally: false,
			editFiles: false,
			editFilesExternally: false,
			executeSafeCommands: true,
			executeAllCommands: false,
			useBrowser: false,
			useMcp: false,
		},
		enableNotifications: false,
	}

	const rawBrowserSettings = globalAll.browserSettings as Partial<ExtensionStateData["browserSettings"]> | undefined
	const browserSettings: ExtensionStateData["browserSettings"] = {
		...rawBrowserSettings,
		viewport: {
			width: rawBrowserSettings?.viewport?.width ?? 900,
			height: rawBrowserSettings?.viewport?.height ?? 600,
		},
	}

	const focusChainSettings =
		(globalAll.focusChainSettings as ExtensionStateData["focusChainSettings"] | undefined) ?? {
			enabled: true,
			remindDietCodeInterval: 6,
		}

	const hasStoredSecret = Array.from(SECRET_FIELD_KEYS).some((k) => Boolean(storage.secrets.get(k)))
	const actProv = String(apiConfiguration.actModeApiProvider ?? "").toLowerCase()
	const planProv = String(apiConfiguration.planModeApiProvider ?? "").toLowerCase()
	const hasLocalZeroKey =
		(ZERO_KEY_LOCAL_PROVIDERS as readonly string[]).includes(actProv) ||
		(ZERO_KEY_LOCAL_PROVIDERS as readonly string[]).includes(planProv)
	const hasConfiguredProvider =
		hasStoredSecret ||
		hasLocalZeroKey ||
		Boolean(globalAll.openAiCodexIsAuthenticated) ||
		Boolean(globalAll.xaiAuthIsAuthenticated) ||
		Boolean(globalAll.meowaccAuthenticated) ||
		taskHistory.length > 0

	const welcomeViewCompleted =
		globalAll.welcomeViewCompleted !== undefined ? Boolean(globalAll.welcomeViewCompleted) : hasConfiguredProvider
	const isNewUser =
		globalAll.isNewUser !== undefined
			? Boolean(globalAll.isNewUser)
			: !hasConfiguredProvider && taskHistory.length === 0

	return {
		isNewUser,
		welcomeViewCompleted,
		telemetryOptIn: Boolean(globalAll.telemetryOptIn ?? false),
		legalAccepted: Boolean(globalAll.legalAccepted ?? false),
		apiConfiguration,
		autoApprovalSettings: autoApproval,
		browserSettings,
		preferredLanguage: resolvePreferredLanguage(globalAll.preferredLanguage),
		mode: globalAll.mode === "plan" ? "plan" : "act",
		dietcodeMessages,
		currentTaskItem,
		currentFocusChainChecklist: null,
		mcpDisplayMode: (globalAll.mcpDisplayMode as ExtensionStateData["mcpDisplayMode"]) ?? "rich",
		planActSeparateModelsSetting: Boolean(globalAll.planActSeparateModelsSetting ?? true),
		enableCheckpointsSetting: Boolean(globalAll.enableCheckpointsSetting ?? true),
		platform: process.platform,
		environment: "production",
		shouldShowAnnouncement: false,
		taskHistory,
		shellIntegrationTimeout: Number(globalAll.shellIntegrationTimeout ?? 4000),
		terminalReuseEnabled: Boolean(globalAll.terminalReuseEnabled ?? true),
		terminalOutputLineLimit: Number(globalAll.terminalOutputLineLimit ?? 500),
		maxConsecutiveMistakes: Number(globalAll.maxConsecutiveMistakes ?? 3),
		defaultTerminalProfile: String(globalAll.defaultTerminalProfile ?? "default"),
		vscodeTerminalExecutionMode: String(globalAll.vscodeTerminalExecutionMode ?? "vscodeTerminal"),
		backgroundCommandRunning: false,
		version: ExtensionRegistryInfo.version,
		globalDietCodeRulesToggles: (globalAll.globalDietCodeRulesToggles as Record<string, boolean>) ?? {},
		localDietCodeRulesToggles: (globalAll.localDietCodeRulesToggles as Record<string, boolean>) ?? {},
		localWorkflowToggles: (globalAll.localWorkflowToggles as Record<string, boolean>) ?? {},
		globalWorkflowToggles: (globalAll.globalWorkflowToggles as Record<string, boolean>) ?? {},
		localCursorRulesToggles: (globalAll.localCursorRulesToggles as Record<string, boolean>) ?? {},
		localWindsurfRulesToggles: (globalAll.localWindsurfRulesToggles as Record<string, boolean>) ?? {},
		localAgentsRulesToggles: (globalAll.localAgentsRulesToggles as Record<string, boolean>) ?? {},
		mcpResponsesCollapsed: Boolean(globalAll.mcpResponsesCollapsed ?? false),
		strictPlanModeEnabled: Boolean(globalAll.strictPlanModeEnabled ?? true),
		yoloModeToggled: Boolean(globalAll.yoloModeToggled ?? false),
		customPrompt: typeof globalAll.customPrompt === "string" ? globalAll.customPrompt : undefined,
		useAutoCondense: Boolean(globalAll.useAutoCondense ?? true),
		dietcodeWebToolsEnabled: { user: true, featureFlag: false },
		worktreesEnabled: { user: true, featureFlag: true },
		focusChainSettings,
		favoritedModelIds: (globalAll.favoritedModelIds as string[]) ?? [],
		workspaceRoots,
		primaryRootIndex: 0,
		isMultiRootWorkspace: workspaceRoots.length > 1,
		multiRootSetting: { user: false, featureFlag: false },
		lastDismissedInfoBannerVersion: Number(globalAll.lastDismissedInfoBannerVersion ?? 0),
		lastDismissedModelBannerVersion: Number(globalAll.lastDismissedModelBannerVersion ?? 0),
		lastDismissedCliBannerVersion: Number(globalAll.lastDismissedCliBannerVersion ?? 0),
		optOutOfRemoteConfig: Boolean(globalAll.optOutOfRemoteConfig ?? false),
		remoteConfigSettings: {},
		backgroundEditEnabled: Boolean(globalAll.backgroundEditEnabled ?? false),
		doubleCheckCompletionEnabled: Boolean(globalAll.doubleCheckCompletionEnabled ?? true),
		auditCompletionGateEnabled: Boolean(globalAll.auditCompletionGateEnabled ?? false),
		auditCompletionGateThreshold: Number(globalAll.auditCompletionGateThreshold ?? 50),
		auditCompletionGateCriticalOnly: Boolean(globalAll.auditCompletionGateCriticalOnly ?? true),
		auditAdvisoryEscalationEnabled: Boolean(globalAll.auditAdvisoryEscalationEnabled ?? false),
		auditAdvisoryAutoScrollMode:
			(globalAll.auditAdvisoryAutoScrollMode as ExtensionStateData["auditAdvisoryAutoScrollMode"]) ?? "critical",
		auditPlanRegressionGateEnabled: Boolean(globalAll.auditPlanRegressionGateEnabled ?? false),
		auditToolOutputAdvisoryEnabled: Boolean(globalAll.auditToolOutputAdvisoryEnabled ?? true),
		agentSwarmEnabled: Boolean(globalAll.agentSwarmEnabled ?? true),
		agentSwarmCriticalCompletionReviewEnabled: Boolean(globalAll.agentSwarmCriticalCompletionReviewEnabled ?? true),
		agentSwarmHierarchicalDeferEnabled: Boolean(globalAll.agentSwarmHierarchicalDeferEnabled ?? true),
		agentSwarmDefaultDeferBoundary:
			(globalAll.agentSwarmDefaultDeferBoundary as ExtensionStateData["agentSwarmDefaultDeferBoundary"]) ??
			"safe_boundary",
		agentSwarmAutoDeferOnCompletionReview: Boolean(globalAll.agentSwarmAutoDeferOnCompletionReview ?? true),
		agentSwarmMaxInitialCompletionReviews: Number(globalAll.agentSwarmMaxInitialCompletionReviews ?? 1),
		agentSwarmMaxCorrectiveVerificationPasses: Number(globalAll.agentSwarmMaxCorrectiveVerificationPasses ?? 1),
		agentSwarmLegionEnabled: Boolean(globalAll.agentSwarmLegionEnabled ?? true),
		agentSwarmLegionStrategy: String(globalAll.agentSwarmLegionStrategy ?? "adaptive"),
		agentSwarmLegionMaxSpecialists: Number(globalAll.agentSwarmLegionMaxSpecialists ?? 4),
		globalSkillsToggles: (globalAll.globalSkillsToggles as Record<string, boolean>) ?? {},
		localSkillsToggles: (globalAll.localSkillsToggles as Record<string, boolean>) ?? {},
		hooksEnabled: Boolean(globalAll.hooksEnabled ?? false),
		nativeToolCallSetting: Boolean(globalAll.nativeToolCallSetting ?? true),
		enableParallelToolCalling: Boolean(globalAll.enableParallelToolCalling ?? true),
		openAiCodexIsAuthenticated: Boolean(globalAll.openAiCodexIsAuthenticated ?? false),
		openAiCodexAuthInProgress: Boolean(globalAll.openAiCodexAuthInProgress ?? false),
		xaiAuthIsAuthenticated: Boolean(globalAll.xaiAuthIsAuthenticated ?? false),
		xaiAuthInProgress: Boolean(globalAll.xaiAuthInProgress ?? false),
	}
}
