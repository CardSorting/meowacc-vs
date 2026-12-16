/** [LAYER: UI] */
import { LiteLLMModelInfo, ModelInfo, OcaModelInfo, OpenAiCompatibleModelInfo } from "@shared/api"
import {
	OpenRouterModelInfo,
	LiteLLMModelInfo as ProtoLiteLLMModelInfo,
	OcaModelInfo as ProtoOcaModelInfo,
	OpenAiCompatibleModelInfo as ProtoOpenAiCompatibleModelInfo,
	ThinkingConfig,
} from "@shared/proto/dietcode/models"

/**
 * Convert protobuf ThinkingConfig to application ThinkingConfig
 * Converts empty arrays to undefined for optional fields
 */
function convertThinkingConfig(protoConfig: ThinkingConfig | undefined): ModelInfo["thinkingConfig"] | undefined {
	if (!protoConfig) {
		return undefined
	}

	return {
		maxBudget: protoConfig.maxBudget,
		outputPrice: protoConfig.outputPrice,
		outputPriceTiers: protoConfig.outputPriceTiers.length > 0 ? protoConfig.outputPriceTiers : undefined,
	}
}

/**
 * Convert protobuf OpenRouterModelInfo to application ModelInfo
 */
function fromProtobufModelInfo(protoInfo: OpenRouterModelInfo): ModelInfo {
	return {
		maxTokens: protoInfo.maxTokens,
		contextWindow: protoInfo.contextWindow,
		supportsImages: protoInfo.supportsImages,
		supportsPromptCache: protoInfo.supportsPromptCache,
		supportsReasoning: protoInfo.supportsReasoning,
		inputPrice: protoInfo.inputPrice,
		outputPrice: protoInfo.outputPrice,
		cacheWritesPrice: protoInfo.cacheWritesPrice,
		cacheReadsPrice: protoInfo.cacheReadsPrice,
		description: protoInfo.description,
		thinkingConfig: convertThinkingConfig(protoInfo.thinkingConfig),
		supportsGlobalEndpoint: protoInfo.supportsGlobalEndpoint,
		tiers: protoInfo.tiers.length > 0 ? protoInfo.tiers : undefined,
	}
}

/**
 * Convert a record of protobuf models to application models
 */
export function fromProtobufModels(protoModels: Record<string, OpenRouterModelInfo>): Record<string, ModelInfo> {
	const result: Record<string, ModelInfo> = {}
	for (const [key, value] of Object.entries(protoModels)) {
		result[key] = fromProtobufModelInfo(value)
	}
	return result
}
