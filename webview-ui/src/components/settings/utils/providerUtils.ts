/** [LAYER: UI] */
import {
	ApiConfiguration,
	ApiProvider,
	claudeSubscriptionDirectSdkDefaultModelId,
	claudeSubscriptionDirectSdkModels,
	clinePassDefaultModelId,
	clinePassModels,
	cloudflareDefaultModelId,
	cloudflareModels,
	ModelInfo,
	nousResearchDefaultModelId,
	nousResearchModels,
	opencodeDefaultModelId,
	opencodeModels,
	openRouterDefaultModelId,
	openRouterDefaultModelInfo,
} from "@shared/api"
import { Mode } from "@shared/storage/types"
import * as reasoningSupport from "@shared/utils/reasoning-support"

export function supportsReasoningEffortForModelId(modelId?: string, _allowShortOpenAiIds = false): boolean {
	return reasoningSupport.supportsReasoningEffortForModel(modelId)
}

interface NormalizedApiConfig {
	selectedProvider: ApiProvider
	selectedModelId: string
	selectedModelInfo: ModelInfo
}

/** Identify a saved provider that normalization cannot represent in the current UI. */
export function getUnsupportedProvider(apiConfiguration: ApiConfiguration | undefined, mode: Mode): string | undefined {
	const stored = mode === "plan" ? apiConfiguration?.planModeApiProvider : apiConfiguration?.actModeApiProvider
	return stored &&
		stored !== "openrouter" &&
		normalizeApiConfiguration(apiConfiguration, mode).selectedProvider === "openrouter"
		? stored
		: undefined
}

/**
 * Normalizes API configuration to ensure consistent values
 */
export function normalizeApiConfiguration(
	apiConfiguration: ApiConfiguration | undefined,
	currentMode: Mode,
): NormalizedApiConfig {
	const storedProvider =
		(currentMode === "plan" ? apiConfiguration?.planModeApiProvider : apiConfiguration?.actModeApiProvider) || "openrouter"
	const aliases: Record<string, ApiProvider> = {
		"claude-code": "claude-subscription-directsdk-experimental",
		"cline-pass": "cline-pass",
		cline: "cline-pass",
		clinepass: "cline-pass",
		nous: "nousResearch",
		nousresearch: "nousResearch",
		"nous-research": "nousResearch",
		nous_research: "nousResearch",
		"nous-portal": "nousResearch",
		opencode: "opencode",
		"opencode-go": "opencode",
		"opencode-zen": "opencode",
		"opencode-console": "opencode",
	}
	const provider = aliases[storedProvider.trim().toLowerCase()] || (storedProvider as ApiProvider)

	const modelId = currentMode === "plan" ? apiConfiguration?.planModeApiModelId : apiConfiguration?.actModeApiModelId

	const getProviderData = (models: Record<string, ModelInfo>, defaultId: string) => {
		let selectedModelId: string
		let selectedModelInfo: ModelInfo
		if (modelId && modelId in models) {
			selectedModelId = modelId
			selectedModelInfo = models[modelId]
		} else if (modelId && (provider === "openai-codex" || provider === "claude-subscription-directsdk-experimental")) {
			selectedModelId = modelId
			selectedModelInfo = models[defaultId]
		} else {
			selectedModelId = defaultId
			selectedModelInfo = models[defaultId]
		}
		return {
			selectedProvider: provider as ApiProvider,
			selectedModelId,
			selectedModelInfo,
		}
	}

	switch (provider) {
		case "openai-codex":
			return {
				selectedProvider: provider,
				selectedModelId: modelId || "",
				selectedModelInfo: {
					name: modelId || "Connect ChatGPT to load available models",
					maxTokens: 0,
					contextWindow: 0,
					supportsImages: false,
					supportsPromptCache: false,
					inputPrice: 0,
					outputPrice: 0,
				},
			}
		case "cloudflare":
			return getProviderData(cloudflareModels, cloudflareDefaultModelId)
		case "claude-subscription-directsdk-experimental":
			return getProviderData(claudeSubscriptionDirectSdkModels, claudeSubscriptionDirectSdkDefaultModelId)
		case "openrouter": {
			const openRouterModelId =
				currentMode === "plan" ? apiConfiguration?.planModeOpenRouterModelId : apiConfiguration?.actModeOpenRouterModelId
			const openRouterModelInfo =
				currentMode === "plan"
					? apiConfiguration?.planModeOpenRouterModelInfo
					: apiConfiguration?.actModeOpenRouterModelInfo
			return {
				selectedProvider: provider,
				selectedModelId: openRouterModelId || openRouterDefaultModelId,
				selectedModelInfo: openRouterModelInfo || openRouterDefaultModelInfo,
			}
		}
		case "nousResearch": {
			const nousResearchModelId =
				currentMode === "plan"
					? apiConfiguration?.planModeNousResearchModelId
					: apiConfiguration?.actModeNousResearchModelId
			return {
				selectedProvider: provider,
				selectedModelId: nousResearchModelId || nousResearchDefaultModelId,
				selectedModelInfo:
					nousResearchModelId && nousResearchModelId in nousResearchModels
						? nousResearchModels[nousResearchModelId as keyof typeof nousResearchModels]
						: nousResearchModels[nousResearchDefaultModelId],
			}
		}
		case "cline-pass": {
			const clinePassModelId =
				currentMode === "plan" ? apiConfiguration?.planModeClinePassModelId : apiConfiguration?.actModeClinePassModelId
			return {
				selectedProvider: provider,
				selectedModelId: clinePassModelId || clinePassDefaultModelId,
				selectedModelInfo:
					clinePassModelId && clinePassModelId in clinePassModels
						? clinePassModels[clinePassModelId as keyof typeof clinePassModels]
						: clinePassModels[clinePassDefaultModelId],
			}
		}
		case "opencode": {
			const opencodeModelId =
				currentMode === "plan" ? apiConfiguration?.planModeOpencodeModelId : apiConfiguration?.actModeOpencodeModelId
			return {
				selectedProvider: provider,
				selectedModelId: opencodeModelId || opencodeDefaultModelId,
				selectedModelInfo:
					opencodeModelId && opencodeModelId in opencodeModels
						? opencodeModels[opencodeModelId as keyof typeof opencodeModels]
						: opencodeModels[opencodeDefaultModelId],
			}
		}
		default:
			return {
				selectedProvider: "openrouter" as ApiProvider,
				selectedModelId: openRouterDefaultModelId,
				selectedModelInfo: openRouterDefaultModelInfo,
			}
	}
}

/**
 * Gets mode-specific field values from API configuration for the active providers
 */
export function getModeSpecificFields(apiConfiguration: ApiConfiguration | undefined, mode: Mode) {
	return {
		apiModelId: mode === "plan" ? apiConfiguration?.planModeApiModelId : apiConfiguration?.actModeApiModelId,
		apiProvider: mode === "plan" ? apiConfiguration?.planModeApiProvider : apiConfiguration?.actModeApiProvider,
		clinePassModelId:
			mode === "plan" ? apiConfiguration?.planModeClinePassModelId : apiConfiguration?.actModeClinePassModelId,
		clinePassModelInfo:
			mode === "plan" ? apiConfiguration?.planModeClinePassModelInfo : apiConfiguration?.actModeClinePassModelInfo,
		opencodeModelId: mode === "plan" ? apiConfiguration?.planModeOpencodeModelId : apiConfiguration?.actModeOpencodeModelId,
		opencodeModelInfo:
			mode === "plan" ? apiConfiguration?.planModeOpencodeModelInfo : apiConfiguration?.actModeOpencodeModelInfo,
		nousResearchModelId:
			mode === "plan" ? apiConfiguration?.planModeNousResearchModelId : apiConfiguration?.actModeNousResearchModelId,
		openRouterModelId:
			mode === "plan" ? apiConfiguration?.planModeOpenRouterModelId : apiConfiguration?.actModeOpenRouterModelId,
		openRouterModelInfo:
			mode === "plan" ? apiConfiguration?.planModeOpenRouterModelInfo : apiConfiguration?.actModeOpenRouterModelInfo,
		reasoningEffort: mode === "plan" ? apiConfiguration?.planModeReasoningEffort : apiConfiguration?.actModeReasoningEffort,
		thinkingBudgetTokens:
			mode === "plan" ? apiConfiguration?.planModeThinkingBudgetTokens : apiConfiguration?.actModeThinkingBudgetTokens,
	}
}

/**
 * Synchronizes mode configurations by copying the source mode's settings to both modes
 * when "Use different models for Plan and Act modes" is unchecked.
 */
export async function syncModeConfigurations(
	apiConfiguration: ApiConfiguration | undefined,
	sourceMode: Mode,
	handleFieldsChange: (updates: Partial<ApiConfiguration>) => Promise<void>,
): Promise<void> {
	if (!apiConfiguration) {
		return
	}

	const sourceFields = getModeSpecificFields(apiConfiguration, sourceMode)
	const { apiProvider } = sourceFields

	if (!apiProvider) {
		return
	}

	const updates: Partial<ApiConfiguration> = {
		planModeApiProvider: sourceFields.apiProvider,
		actModeApiProvider: sourceFields.apiProvider,
		planModeThinkingBudgetTokens: sourceFields.thinkingBudgetTokens,
		actModeThinkingBudgetTokens: sourceFields.thinkingBudgetTokens,
		planModeReasoningEffort: sourceFields.reasoningEffort,
		actModeReasoningEffort: sourceFields.reasoningEffort,
	}

	switch (apiProvider) {
		case "openrouter":
			updates.planModeOpenRouterModelId = sourceFields.openRouterModelId
			updates.actModeOpenRouterModelId = sourceFields.openRouterModelId
			updates.planModeOpenRouterModelInfo = sourceFields.openRouterModelInfo
			updates.actModeOpenRouterModelInfo = sourceFields.openRouterModelInfo
			break
		case "nousResearch":
			updates.planModeNousResearchModelId = sourceFields.nousResearchModelId
			updates.actModeNousResearchModelId = sourceFields.nousResearchModelId
			break
		case "cline-pass":
			updates.planModeClinePassModelId = sourceFields.clinePassModelId
			updates.actModeClinePassModelId = sourceFields.clinePassModelId
			break
		case "opencode":
			updates.planModeOpencodeModelId = sourceFields.opencodeModelId
			updates.actModeOpencodeModelId = sourceFields.opencodeModelId
			updates.planModeOpencodeModelInfo = sourceFields.opencodeModelInfo
			updates.actModeOpencodeModelInfo = sourceFields.opencodeModelInfo
			break
		default:
			updates.planModeApiModelId = sourceFields.apiModelId
			updates.actModeApiModelId = sourceFields.apiModelId
			break
	}

	await handleFieldsChange(updates)
}

export { filterOpenRouterModelIds } from "@shared/utils/model-filters"
