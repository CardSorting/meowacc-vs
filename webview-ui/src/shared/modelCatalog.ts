/** [LAYER: UI] */
import type { ApiFormat } from "./proto/dietcode/models"

export type ApiProvider =
	| "openrouter"
	| "openai-codex"
	| "claude-subscription-directsdk-experimental"
	| "nousResearch"
	| "cline-pass"
	| "opencode"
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
	tokenLimit: number // Upper limit (inclusive) of *input* tokens for this price. Use Infinity for the highest tier.
	price: number // Price per million tokens for this tier.
}

export interface ModelInfo {
	name?: string
	maxTokens?: number
	contextWindow?: number
	supportsImages?: boolean
	supportsPromptCache: boolean // this value is hardcoded for now
	supportsReasoning?: boolean // Whether the model supports reasoning/thinking mode
	inputPrice?: number // Keep for non-tiered input models
	outputPrice?: number // Keep for non-tiered output models
	thinkingConfig?: {
		maxBudget?: number // Max allowed thinking budget tokens
		outputPrice?: number // Output price per million tokens when budget > 0
		outputPriceTiers?: PriceTier[] // Optional: Tiered output price when budget > 0
		geminiThinkingLevel?: "low" | "high" // Optional: preset thinking level
		supportsThinkingLevel?: boolean // Whether the model supports thinking level (low/high)
	}
	supportsGlobalEndpoint?: boolean // Whether the model supports a global endpoint with Vertex AI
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
	apiFormat?: ApiFormat // The API format used by this model
}

export type NousResearchModelId = keyof typeof nousResearchModels
export const nousResearchDefaultModelId: NousResearchModelId = "Hermes-4-405B"
export const nousResearchModels = {
	"~x-ai/grok-4.5": {
		name: "Grok 4.5",
		maxTokens: 128_000,
		contextWindow: 500_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 2.0,
		outputPrice: 10.0,
		description: "xAI's Grok 4.5 via Nous Portal subscription",
	},
	"~xai/grok-4.5": {
		name: "Grok 4.5",
		maxTokens: 128_000,
		contextWindow: 500_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 2.0,
		outputPrice: 10.0,
		description: "xAI's Grok 4.5 via Nous Portal subscription (alternate mapping)",
	},
	"Hermes-4-405B": {
		name: "Hermes 4 (405B)",
		maxTokens: 8192,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0.09,
		outputPrice: 0.37,
		description:
			"This is the largest model in the Hermes 4 family, and it is the fullest expression of our design, focused on advanced reasoning and creative depth rather than optimizing inference speed or cost.",
	},
	"Hermes-4-70B": {
		name: "Hermes 4 (70B)",
		maxTokens: 8192,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0.05,
		outputPrice: 0.2,
		description:
			"This incarnation of Hermes 4 balances scale and size. It handles complex reasoning tasks, while staying fast and cost effective. A versatile choice for many use cases.",
	},
	"~anthropic/claude-opus-latest": {
		name: "Claude Opus 4.8",
		maxTokens: 128_000,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 5.0,
		outputPrice: 25.0,
		cacheWritesPrice: 6.25,
		cacheReadsPrice: 0.5,
		description: "Always routes to the latest model in the Claude Opus family. Currently resolves to Claude Opus 4.8.",
	},
	"~google/gemini-flash-latest": {
		name: "Gemini 3.5 Flash",
		maxTokens: 65_536,
		contextWindow: 1_048_576,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 1.5,
		outputPrice: 9.0,
		cacheReadsPrice: 0.15,
		description:
			"Always routes to the latest model in the Google Gemini Flash family. Currently resolves to Gemini 3.5 Flash.",
	},
	"~openai/gpt-latest": {
		name: "GPT-5.5",
		maxTokens: 128_000,
		contextWindow: 1_050_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 5.0,
		outputPrice: 30.0,
		cacheReadsPrice: 0.5,
		description: "Always routes to the latest model in the OpenAI GPT family. Currently resolves to GPT-5.5.",
	},
	"xiaomi/mimo-v2-pro": {
		name: "Xiaomi MiMo-v2 Pro",
		maxTokens: 64_000,
		contextWindow: 1_000_000,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 1.0,
		outputPrice: 3.0,
		description:
			"Xiaomi's flagship foundation model designed primarily for agentic workloads, complex reasoning, and production engineering tasks.",
	},
	"xiaomi/mimo-v2-omni": {
		name: "Xiaomi MiMo-v2 Omni",
		maxTokens: 66_000,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		inputPrice: 0.4,
		outputPrice: 2.0,
		description:
			"Multimodal foundation model designed for agentic tasks requiring simultaneous processing of text, images, video, and audio.",
	},
	"moonshotai/kimi-k2.6": {
		name: "Kimi K2.6",
		maxTokens: 32_768,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.95,
		outputPrice: 4.0,
		description:
			"Kimi K2.6 is a frontier-scale open-source 1T parameter model with a 262.1k context window, vision inputs, and structured outputs for agentic workloads.",
	},
	"arcee-ai/trinity-large-thinking": {
		name: "Trinity Large Thinking",
		maxTokens: 64_000,
		contextWindow: 262_144,
		supportsImages: false,
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0.22,
		outputPrice: 0.85,
		description:
			"Trinity Large Thinking is a reasoning-optimized, sparse Mixture-of-Experts (MoE) model developed by Arcee AI. It is designed for complex, long-horizon agentic workflows, multi-turn tool calling, and structured outputs.",
	},
	"deepseek/deepseek-v4-flash": {
		name: "DeepSeek-V4 Flash",
		maxTokens: 65_536,
		contextWindow: 1_000_000,
		supportsImages: false,
		supportsPromptCache: true,
		inputPrice: 0.14,
		outputPrice: 0.28,
		description:
			"DeepSeek-V4-Flash is an efficiency-optimized Mixture-of-Experts (MoE) model designed for fast, cost-effective inference with a 1M token context window.",
	},
	"deepseek/deepseek-v4-pro": {
		name: "DeepSeek-V4 Pro",
		maxTokens: 65_536,
		contextWindow: 1_000_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.435,
		outputPrice: 0.87,
		description:
			"DeepSeek-V4-Pro is a flagship MoE model with 1M context, designed for advanced reasoning, coding, and long-horizon agent workflows.",
	},
	"qwen/qwen3.7-max": {
		name: "Qwen3.7-Max",
		maxTokens: 65_536,
		contextWindow: 1_000_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 1.25,
		outputPrice: 3.75,
		description:
			"Qwen3.7-Max is Alibaba's flagship model for agent-centric workloads, with strengths in coding, productivity tasks, and long-horizon autonomous execution.",
	},
	"minimax/minimax-m3": {
		name: "MiniMax-M3",
		maxTokens: 524_288,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0.3,
		outputPrice: 1.2,
		description:
			"MiniMax-M3 is a multimodal foundation model with a 1M context window, built for long-horizon agentic work, coding, and tool use.",
	},
	"moonshotai/kimi-k2.7-code": {
		name: "Kimi K2.7 Code",
		maxTokens: 32_768,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.75,
		outputPrice: 3.5,
		description:
			"Kimi K2.7 Code is a coding-focused model with 262K context, multimodal inputs, and always-on thinking mode for long-horizon agentic programming tasks.",
	},
	"z-ai/glm-5.2": {
		name: "GLM-5.2",
		maxTokens: 131_072,
		contextWindow: 1_000_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 1.4,
		outputPrice: 4.4,
		cacheReadsPrice: 0.26,
		description:
			"GLM-5.2 is Z.ai's flagship model for long-horizon tasks with a 1M-token context window, configurable reasoning effort, and strong agentic coding capabilities.",
	},
} as const satisfies Record<string, ModelInfo>

export type OpencodeModelId = keyof typeof opencodeModels
export const opencodeDefaultModelId: OpencodeModelId = "kimi-k2.6"
export const opencodeModelInfoSaneDefaults: ModelInfo = {
	maxTokens: 16_384,
	contextWindow: 128_000,
	supportsImages: true,
	supportsPromptCache: false,
	supportsReasoning: true,
	inputPrice: 0,
	outputPrice: 0,
	description: "OpenCode model available via OpenCode Console account.",
}
export const opencodeModels = {
	"kimi-k2.6": {
		name: "Kimi K2.6",
		maxTokens: 32_768,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Moonshot's Kimi K2.6 with long context and agentic reasoning.",
	},
	"kimi-k2.7-code": {
		name: "Kimi K2.7 Code",
		maxTokens: 32_768,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Moonshot's specialized coding model with enhanced tool and repo reasoning.",
	},
	"kimi-k3": {
		name: "Kimi K3",
		maxTokens: 65_536,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Moonshot's next-generation flagship reasoning model.",
	},
	"glm-5.1": {
		name: "GLM-5.1",
		maxTokens: 32_768,
		contextWindow: 128_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Zhipu AI GLM-5.1 flagship reasoning model.",
	},
	"glm-5.2": {
		name: "GLM-5.2",
		maxTokens: 65_536,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Zhipu AI GLM-5.2 with 1M context and advanced agentic capabilities.",
	},
	"glm-5.3": {
		name: "GLM-5.3",
		maxTokens: 65_536,
		contextWindow: 200_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Latest GLM-5.3 high-performance coding model.",
	},
	"glm-5.3-flash": {
		name: "GLM-5.3 Flash",
		maxTokens: 32_768,
		contextWindow: 200_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Low-latency GLM-5.3 variant optimized for rapid edit loops.",
	},
	"mimo-v2.6-flash": {
		name: "MiMo-V2.6-Flash",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Ultra-fast low-latency coding model.",
	},
	"mimo-v2.6-pro": {
		name: "MiMo-V2.6-Pro",
		maxTokens: 65_536,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "High-capacity MiMo model with 1M context window.",
	},
	"minimax-m3": {
		name: "MiniMax-M3",
		maxTokens: 131_072,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "MiniMax-M3 1M context agentic coding model.",
	},
	"qwen3.8-max": {
		name: "Qwen3.8 Max",
		maxTokens: 65_536,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Alibaba's flagship open model for coding.",
	},
	"qwen3.8-flash": {
		name: "Qwen3.8 Flash",
		maxTokens: 32_768,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Fast high-throughput Qwen3.8 variant.",
	},
	"deepseek-v4-pro": {
		name: "DeepSeek V4 Pro",
		maxTokens: 32_768,
		contextWindow: 1_000_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "DeepSeek V4 Pro with advanced mathematical and code reasoning.",
	},
	"deepseek-v4.1-flash": {
		name: "DeepSeek V4.1 Flash",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "DeepSeek V4.1 high throughput model.",
	},
	"grok-4.7": {
		name: "Grok 4.7",
		maxTokens: 32_768,
		contextWindow: 128_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "xAI Grok 4.7 reasoning model via OpenCode Console.",
	},
	"gpt-5.6-luna": {
		name: "GPT 5.6 Luna",
		maxTokens: 32_768,
		contextWindow: 200_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "OpenAI GPT 5.6 Luna high reasoning model via OpenCode Console.",
	},
	"beam-free": {
		name: "Beam",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Beam free tier model via OpenCode Console.",
	},
	"deepseek-v4.1-flash-free": {
		name: "DeepSeek V4.1 Flash",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "DeepSeek V4.1 Flash free tier model via OpenCode Console.",
	},
	"glm-5.3-flash-free": {
		name: "GLM-5.3-Flash",
		maxTokens: 32_768,
		contextWindow: 200_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "GLM-5.3-Flash free tier model via OpenCode Console.",
	},
	"jev-1.13-free": {
		name: "Jev 1.13",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Jev 1.13 free tier model via OpenCode Console.",
	},
	"ll-alpha-free": {
		name: "LL Alpha",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "LL Alpha free tier model via OpenCode Console.",
	},
	"longcat-2.5-preview-free": {
		name: "LongCat 2.5 Preview",
		maxTokens: 32_768,
		contextWindow: 256_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "LongCat 2.5 Preview free tier model with long context via OpenCode Console.",
	},
	"mimo-v2.6-flash-free": {
		name: "MiMo-V2.6-Flash",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "MiMo-V2.6-Flash free tier low-latency model via OpenCode Console.",
	},
	"muse-spark-1.3-contributor-free": {
		name: "Muse Spark 1.3",
		maxTokens: 32_768,
		contextWindow: 128_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Muse Spark 1.3 Contributor free model via OpenCode Console.",
	},
	"nemotron-3-ultra-free": {
		name: "Nemotron 3 Ultra",
		maxTokens: 32_768,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "NVIDIA Nemotron 3 Ultra free tier model via OpenCode Console.",
	},
	"nemotron-3.5-lightning-free": {
		name: "Nemotron 3.5 Lightning",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "NVIDIA Nemotron 3.5 Lightning free tier model via OpenCode Console.",
	},
	"nemotron-3.5-super-vl-free": {
		name: "Nemotron 3.5 Super VL",
		maxTokens: 32_768,
		contextWindow: 128_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "NVIDIA Nemotron 3.5 Super Vision-Language free model via OpenCode Console.",
	},
	"space-bunny-free": {
		name: "Space Bunny",
		maxTokens: 32_768,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		outputPrice: 0,
		description: "Space Bunny free tier model via OpenCode Console.",
	},
} as const satisfies Record<string, ModelInfo>

