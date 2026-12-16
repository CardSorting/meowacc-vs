/** [LAYER: UI] */
import type {
	ApiProvider,
	LiteLLMModelInfo,
	ModelInfo,
	OcaModelInfo,
	OpenAiCompatibleModelInfo,
} from "./modelCatalog"
import { ApiFormat } from "./proto/dietcode/models"
import type { ApiHandlerSettings } from "./storage/state-keys"

export type {
	ApiProvider,
	LiteLLMModelInfo,
	OcaModelInfo,
	OpenAiCompatibleModelInfo,
}
export { DEFAULT_API_PROVIDER } from "./modelCatalog"

export interface ApiHandlerOptions extends Partial<ApiHandlerSettings> {
	ulid?: string // Used to identify the task in API requests
	onRetryAttempt?: (attempt: number, maxRetries: number, delay: number, error: unknown) => void // Callback function
	/** Runtime-only cancellation; never persisted as provider configuration. */
	getRetrySignal?: () => AbortSignal
	vertexApiKey?: string
}

export type ApiConfiguration = ApiHandlerOptions
export const CLAUDE_SONNET_1M_SUFFIX = ":1m"
export const ANTHROPIC_MIN_THINKING_BUDGET = 1_024
export const ANTHROPIC_MAX_THINKING_BUDGET = 6_000

export const claudeSubscriptionDirectSdkDefaultModelId = "claude-sonnet-5[1m]"
export const claudeSubscriptionDirectSdkModels: Record<string, ModelInfo> = Object.fromEntries(
	[
		claudeSubscriptionDirectSdkDefaultModelId,
		"claude-haiku-4-5-20251001",
		"claude-opus-5[1m]",
		"claude-opus-4-8[1m]",
		"claude-fable-5-1[1m]",
	].map((id) => [
		id,
		{
			name: id,
			maxTokens: id.toLowerCase().includes("haiku") ? 64_000 : 128_000,
			contextWindow: id.includes("[1m]") ? 1_000_000 : 200_000,
			supportsImages: true,
			supportsPromptCache: false,
			supportsReasoning: true,
			inputPrice: 0,
			outputPrice: 0,
			apiFormat: ApiFormat.OPENAI_CHAT,
			description: "Claude Code account route. Access and usage are managed by your Claude subscription.",
		},
	]),
)

export const openRouterDefaultModelId = "anthropic/claude-sonnet-4.5" // will always exist in openRouterModels
const openRouterClaudeSonnet41mModelId = `anthropic/claude-sonnet-4${CLAUDE_SONNET_1M_SUFFIX}`
const openRouterClaudeSonnet451mModelId = `anthropic/claude-sonnet-4.5${CLAUDE_SONNET_1M_SUFFIX}`
const openRouterClaudeSonnet461mModelId = `anthropic/claude-sonnet-4.6${CLAUDE_SONNET_1M_SUFFIX}`
const openRouterClaudeOpus471mModelId = `anthropic/claude-opus-4.7${CLAUDE_SONNET_1M_SUFFIX}`
const openRouterClaudeOpus461mModelId = `anthropic/claude-opus-4.6${CLAUDE_SONNET_1M_SUFFIX}`
export const openRouterDefaultModelInfo: ModelInfo = {
	maxTokens: 64_000,
	contextWindow: 200_000,
	supportsImages: true,
	supportsPromptCache: true,
	inputPrice: 3.0,
	outputPrice: 15.0,
	cacheWritesPrice: 3.75,
	cacheReadsPrice: 0.3,
	description:
		"Claude Sonnet 4.5 delivers superior intelligence across coding, agentic search, and AI agent capabilities. It's a powerful choice for agentic coding, and can complete tasks across the entire software development lifecycle, from initial planning to bug fixes, maintenance to large refactors. It offers strong performance in both planning and solving for complex coding tasks, making it an ideal choice to power end-to-end software development processes.\n\nRead more in the [blog post here](https://www.anthropic.com/claude/sonnet)",
}

type CloudflareModelId = keyof typeof cloudflareModels
export const cloudflareDefaultModelId: CloudflareModelId = "@cf/zai-org/glm-4.7-flash"
export const cloudflareModels = {
	"@cf/zai-org/glm-4.7-flash": {
		maxTokens: 131_072,
		contextWindow: 131_072,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.06,
		outputPrice: 0.4,
		description:
			"GLM-4.7-Flash is a fast and efficient multilingual text generation model with a 131,072 token context window.",
	},
	"@cf/meta/llama-3.3-70b-instruct-fp8-v2": {
		maxTokens: 8192,
		contextWindow: 131_072,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.6,
		outputPrice: 0.8,
		description: "Llama 3.3 70B is a powerful, high-performance model for complex reasoning and general-purpose tasks.",
	},
	"@cf/deepseek-ai/deepseek-r1-distill-qwen-32b": {
		maxTokens: 8192,
		contextWindow: 131_072,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.3,
		outputPrice: 0.5,
		description: "DeepSeek R1 Distill Qwen 32B model, optimized for reasoning and efficiency.",
	},
	"@cf/moonshotai/kimi-k2.5": {
		maxTokens: 32_768,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.6,
		outputPrice: 3.0,
		cacheReadsPrice: 0.1,
		description:
			"Kimi K2.5 is a frontier-scale open-source model with a 256k context window, vision inputs, and structured outputs for agentic workloads.",
	},
	"@cf/anthropic/claude-opus-4.7": {
		maxTokens: 128_000,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 5.0,
		outputPrice: 25.0,
		cacheReadsPrice: 0.5,
		cacheWritesPrice: 6.25,
		description:
			"Claude Opus 4.7 is Anthropic's most capable generally available model to date. It is highly autonomous and performs exceptionally well on long-horizon agentic work, knowledge work, vision tasks, and memory tasks.",
	},
	"@cf/alibaba/qwen3-max": {
		maxTokens: 32_768,
		contextWindow: 131_072,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 2.4,
		outputPrice: 9.6,
		description:
			"Alibaba's Qwen 3 Max is a large language model with strong coding, reasoning, and multilingual capabilities.",
	},
	"@cf/google/gemini-3-flash": {
		maxTokens: 65_536,
		contextWindow: 1_048_576,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.5,
		outputPrice: 3.0,
		description:
			"Gemini 3 Flash is Google's fast multimodal model with frontier intelligence, superior search, and grounding capabilities.",
	},
	"@cf/anthropic/claude-sonnet-4.6": {
		maxTokens: 64_000,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 3.0,
		outputPrice: 15.0,
		cacheReadsPrice: 0.3,
		cacheWritesPrice: 3.75,
		description:
			"Claude Sonnet 4.6 is Anthropic's latest balanced model offering strong coding, reasoning, and agentic capabilities with improved instruction following.",
	},
	"@cf/moonshotai/kimi-k2.6": {
		maxTokens: 32_768,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.95,
		outputPrice: 4.0,
		cacheReadsPrice: 0.16,
		description:
			"Kimi K2.6 is a frontier-scale open-source 1T parameter model with a 262.1k context window, vision inputs, and structured outputs for agentic workloads.",
	},
	"@cf/openai/gpt-5.4": {
		maxTokens: 16_384,
		contextWindow: 272_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 1.75,
		outputPrice: 14.0,
		description: "GPT-5.4 is OpenAI's flagship model with strong coding, reasoning, and multimodal capabilities.",
	},
} as const satisfies Record<string, ModelInfo>

export type ClinePassModelId = keyof typeof clinePassModels
export const clinePassDefaultModelId = "cline-pass/qwen3.7-max"
const clinePassModelInfoSaneDefaults: ModelInfo = {
	maxTokens: 8_192,
	contextWindow: 128_000,
	supportsImages: false,
	supportsPromptCache: false,
	supportsReasoning: true,
	inputPrice: 0,
	outputPrice: 0,
	cacheReadsPrice: 0,
	cacheWritesPrice: 0,
	description: "",
}
export const clinePassModels = {
	"cline-pass/qwen3.7-max": {
		name: "Qwen3.7 Max",
		maxTokens: 65_536,
		contextWindow: 1_000_000,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 1.25,
		outputPrice: 3.75,
		cacheReadsPrice: 0.25,
		cacheWritesPrice: 1.5625,
		description: "",
	},
	"cline-pass/qwen3.7-plus": {
		name: "Qwen3.7 Plus",
		maxTokens: 65_536,
		contextWindow: 1_000_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.32,
		outputPrice: 1.28,
		cacheReadsPrice: 0.064,
		cacheWritesPrice: 0.4,
		description: "",
	},
	"cline-pass/minimax-m3": {
		name: "MiniMax-M3",
		maxTokens: 512_000,
		contextWindow: 524_288,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.3,
		outputPrice: 1.2,
		cacheReadsPrice: 0.06,
		cacheWritesPrice: 0,
		description: "",
	},
	"cline-pass/mimo-v2.5-pro": {
		name: "MiMo-V2.5-Pro",
		maxTokens: 131_072,
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.435,
		outputPrice: 0.87,
		cacheReadsPrice: 0.0036,
		cacheWritesPrice: 0,
		description: "",
	},
	"cline-pass/glm-5.2": {
		name: "GLM-5.2",
		maxTokens: 32_768,
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.93,
		outputPrice: 3.0,
		cacheReadsPrice: 0.18,
		cacheWritesPrice: 0,
		description: "",
	},
	"cline-pass/mimo-v2.5": {
		name: "MiMo-V2.5",
		maxTokens: 131_072,
		contextWindow: 32_000,
		supportsImages: true,
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0.105,
		outputPrice: 0.28,
		cacheReadsPrice: 0,
		cacheWritesPrice: 0,
		description: "",
	},
	"cline-pass/kimi-k2.7-code": {
		name: "Kimi K2.7 Code",
		maxTokens: 16_384,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.74,
		outputPrice: 3.5,
		cacheReadsPrice: 0.15,
		cacheWritesPrice: 0,
		description: "",
	},
	"cline-pass/deepseek-v4-flash": {
		name: "DeepSeek V4 Flash",
		maxTokens: 16_384,
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.09,
		outputPrice: 0.18,
		cacheReadsPrice: 0.018,
		cacheWritesPrice: 0,
		description: "",
	},
	"cline-pass/deepseek-v4-pro": {
		name: "DeepSeek V4 Pro",
		maxTokens: 384_000,
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.435,
		outputPrice: 0.87,
		cacheReadsPrice: 0.003625,
		cacheWritesPrice: 0,
		description: "",
	},
	"cline-pass/kimi-k2.6": {
		name: "Kimi K2.6",
		maxTokens: 262_144,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.66,
		outputPrice: 3.41,
		cacheReadsPrice: 0.14,
		cacheWritesPrice: 0,
		description: "",
	},
	"cline-pass/glm-5.1": {
		name: "cline-pass/glm-5.1",
		maxTokens: 131_072,
		contextWindow: 202_752,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.98,
		outputPrice: 3.08,
		cacheReadsPrice: 0.182,
		cacheWritesPrice: 0,
		description: "",
	},
} as const satisfies Record<string, ModelInfo>

export * from "./modelCatalog"
