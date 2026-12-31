/** [LAYER: UI] */
import type { ApiFormat } from "./proto/dietcode/models"

export type ApiProvider =
	| "openrouter"
	| "openai-codex"
	| "xai-auth"
	| "claude-subscription-directsdk-experimental"
	| "cloudflare"
	| "dietcode"
	| "anthropic"
	| "bedrock"
	| "vertex"
	| "openai"
	| "gemini"
	| "openai-native"
	| "ollama"
	| "lmstudio"
	| "vscode-lm"
	| "requesty"
	| "together"
	| "deepseek"
	| "qwen"
	| "qwen-code"
	| "doubao"
	| "mistral"
	| "litellm"
	| "moonshot"
	| "nebius"
	| "fireworks"
	| "asksage"
	| "xai"
	| "sambanova"
	| "cerebras"
	| "groq"
	| "huggingface"
	| "huawei-cloud-maas"
	| "dify"
	| "baseten"
	| "vercel-ai-gateway"
	| "zai"
	| "oca"
	| "aihubmix"
	| "minimax"
	| "hicap"
	| "sapaicore"

export const DEFAULT_API_PROVIDER = "openrouter" as ApiProvider

export interface OpenAiCompatibleModelInfo extends ModelInfo {
	temperature?: number
	isR1FormatRequired?: boolean
	systemRole?: "developer" | "system"
	supportsReasoningEffort?: boolean
	supportsTools?: boolean
	supportsStreaming?: boolean
}

export interface OcaModelInfo extends OpenAiCompatibleModelInfo {
	modelName: string
	surveyId?: string
	banner?: string
	surveyContent?: string
	supportsReasoning?: boolean
	reasoningEffortOptions: string[]
}

export interface LiteLLMModelInfo extends ModelInfo {
	temperature?: number
}

interface PriceTier {
	tokenLimit: number
	price: number
}

export interface ModelInfo {
	name?: string
	maxTokens?: number
	contextWindow?: number
	supportsImages?: boolean
	supportsPromptCache: boolean
	supportsReasoning?: boolean
	inputPrice?: number
	outputPrice?: number
	thinkingConfig?: {
		maxBudget?: number
		outputPrice?: number
		outputPriceTiers?: PriceTier[]
		geminiThinkingLevel?: "low" | "high"
		supportsThinkingLevel?: boolean
	}
	supportsGlobalEndpoint?: boolean
	cacheWritesPrice?: number
	cacheReadsPrice?: number
	description?: string
	tiers?: {
		contextWindow: number
		inputPrice?: number
		outputPrice?: number
		cacheWritesPrice?: number
		cacheReadsPrice?: number
	}[]
	temperature?: number
	apiFormat?: ApiFormat
}

export type XaiAuthModelId = keyof typeof xaiAuthModels
export const xaiAuthDefaultModelId: XaiAuthModelId = "grok-4.6"
export const xaiAuthModels = {
	"grok-4.6": {
		name: "Grok 4.6 (OAuth)",
		maxTokens: 128_000,
		contextWindow: 500_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "SuperGrok OAuth Responses transport with xhigh reasoning & vision.",
	},
	"grok-4.7": {
		name: "Grok 4.7 (OAuth)",
		maxTokens: 128_000,
		contextWindow: 500_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Latest xAI frontier coding & computer-use reasoning over Grok OAuth.",
	},
	"grok-4.7-build-fast": {
		name: "Grok 4.7 Fast (OAuth)",
		maxTokens: 128_000,
		contextWindow: 500_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Low-latency Grok 4.7 infrastructure via Grok OAuth proxy.",
	},
	"grok-4.5": {
		name: "Grok 4.5 (OAuth)",
		maxTokens: 128_000,
		contextWindow: 500_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Responsive Grok 4.5 reasoning & tool execution via Grok OAuth.",
	},
	"grok-build": {
		name: "Grok Build (OAuth)",
		maxTokens: 128_000,
		contextWindow: 512_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Dedicated Grok Build subscription slug on cli-chat-proxy.grok.com.",
	},
	"grok-composer-2.5-fast": {
		name: "Composer 2.5 Fast (OAuth)",
		maxTokens: 128_000,
		contextWindow: 500_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Compatibility alias of entitled Grok 4.5 over Grok OAuth.",
	},
	"grok-4.3": {
		name: "Grok 4.3 (OAuth)",
		maxTokens: 128_000,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "1M-context Grok 4.3 route via Grok OAuth.",
	},
	"grok-4.20-0309-reasoning": {
		name: "Grok 4.20 Reasoning (OAuth)",
		maxTokens: 128_000,
		contextWindow: 2_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "2M-context reasoning Grok 4.20 tier.",
	},
	"grok-4.20-0309-non-reasoning": {
		name: "Grok 4.20 Non-Reasoning (OAuth)",
		maxTokens: 128_000,
		contextWindow: 2_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: false,
		inputPrice: 0,
		outputPrice: 0,
		description: "2M-context non-reasoning Grok 4.20 tier.",
	},
	"grok-4.20-multi-agent-0309": {
		name: "Grok 4.20 Multi-Agent (OAuth)",
		maxTokens: 128_000,
		contextWindow: 2_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "2M-context multi-agent Grok 4.20 tier.",
	},
} as const satisfies Record<string, ModelInfo>
