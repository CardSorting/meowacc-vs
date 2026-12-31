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
export const cloudflareDefaultModelId: CloudflareModelId = "@cf/zai-org/glm-5.3"
export const cloudflareModels = {
	"@cf/zai-org/glm-5.3": {
		name: "GLM-5.3",
		maxTokens: 131_072,
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 1.4,
		outputPrice: 4.4,
		cacheReadsPrice: 0.26,
		description:
			"GLM-5.3 is Z.ai's flagship agentic coding model, pairing a 1M-token context window with reasoning, function calling, and structured outputs to power multi-step, tool-driven development workflows.",
	},
	"@cf/deepseek-ai/deepseek-v4.1-flash-1214": {
		name: "DeepSeek-V4.1-Flash",
		maxTokens: 65_536,
		contextWindow: 1_048_576,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.3,
		outputPrice: 1.2,
		cacheReadsPrice: 0.006,
		description:
			"DeepSeek-V4.1-Flash is a multimodal Mixture-of-Experts (MoE) model with 552B backbone parameters, 1M context window, native vision, reasoning, and function calling.",
	},
	"@cf/thinkingmachines/inkling-2-small": {
		name: "Inkling 2 Small",
		maxTokens: 65_536,
		contextWindow: 1_048_576,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.3,
		outputPrice: 1.0,
		cacheReadsPrice: 0.1,
		description:
			"Inkling 2 Small is a multimodal Mixture-of-Experts model from Thinking Machines Lab (594B total / 18B active) with up to 1M tokens of context, built-in reasoning, vision, and tool calling.",
	},
	"@cf/qwen/qwen3.8-27b": {
		name: "Qwen 3.8 27B",
		maxTokens: 32_768,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.45,
		outputPrice: 3.2,
		cacheReadsPrice: 0.05,
		description:
			"Qwen 3.8 27B is a 27-billion-parameter instruction-tuned language model from Alibaba's Qwen family, designed for vision, efficient general-purpose text generation, reasoning, and agentic workloads.",
	},
	"@cf/google/gemma-4-26b-a4b-it": {
		name: "Gemma 4 26B A4B",
		maxTokens: 32_768,
		contextWindow: 256_000,
		supportsImages: true,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0.1,
		outputPrice: 0.3,
		cacheReadsPrice: 0.05,
		description:
			"Gemma 4 is Google's most intelligent family of open models, built from Gemini 3 research with 256K context, vision, reasoning, and function calling.",
	},
	"@cf/openai/gpt-oss-120b": {
		name: "GPT-OSS 120B",
		maxTokens: 32_768,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0.35,
		outputPrice: 0.75,
		description:
			"OpenAI's open-weight 120B model designed for production, general-purpose, high-reasoning, and agentic developer use cases.",
	},
	"@cf/openai/gpt-oss-20b": {
		name: "GPT-OSS 20B",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0.2,
		outputPrice: 0.3,
		description:
			"OpenAI's open-weight 20B reasoning model tuned for lower-latency agentic tasks and specialized developer workflows.",
	},
	"@cf/zai-org/glm-4.7-flash": {
		name: "GLM-4.7-Flash",
		maxTokens: 32_768,
		contextWindow: 131_072,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.0605,
		outputPrice: 0.4,
		description:
			"GLM-4.7-Flash is a fast, efficient multilingual text generation model with a 131K token context window and function calling.",
	},
	"@cf/meta/llama-4-scout-17b-16e-instruct": {
		name: "Llama 4 Scout 17B 16E",
		maxTokens: 16_384,
		contextWindow: 131_000,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.27,
		outputPrice: 0.85,
		description:
			"Meta's Llama 4 Scout is a natively multimodal 17B-active, 16-expert MoE model for text, image understanding, and tool calling.",
	},
	"@cf/meta/llama-3.3-70b-instruct-fp8-fast": {
		name: "Llama 3.3 70B Instruct FP8 Fast",
		maxTokens: 8_192,
		contextWindow: 24_000,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.293,
		outputPrice: 2.253,
		description:
			"Quantized FP8 Llama 3.3 70B Instruct optimized for high-speed inference and function calling on Cloudflare Workers AI.",
	},
	"@cf/qwen/qwen2.5-coder-32b-instruct": {
		name: "Qwen 2.5 Coder 32B Instruct",
		maxTokens: 8_192,
		contextWindow: 32_768,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.66,
		outputPrice: 1.0,
		description:
			"Code-specific 32B Qwen 2.5 model focused on code generation, refactoring, and multi-language reasoning.",
	},
	"@cf/mistralai/mistral-small-3.1-24b-instruct": {
		name: "Mistral Small 3.1 24B Instruct",
		maxTokens: 16_384,
		contextWindow: 128_000,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.351,
		outputPrice: 0.555,
		description:
			"Mistral Small 3.1 (24B) combines vision understanding, function calling, and 128K context length.",
	},
	"@cf/ibm-granite/granite-4.0-h-micro": {
		name: "IBM Granite 4.0 H Micro",
		maxTokens: 16_384,
		contextWindow: 131_000,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.017,
		outputPrice: 0.112,
		description:
			"Ultra-low-cost IBM Granite 4.0 hybrid micro model with 131K context and tool calling.",
	},
	"@cf/swiss-ai/apertus-v1.5-8b": {
		name: "Apertus v1.5 8B",
		maxTokens: 16_384,
		contextWindow: 262_144,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0,
		outputPrice: 0,
		description:
			"Open Swiss AI 8B multimodal model with 262K context, vision, and function calling.",
	},
	"@cf/aisingapore/gemma-sea-lion-v4-27b-it": {
		name: "Gemma SEA-LION v4 27B",
		maxTokens: 8_192,
		contextWindow: 128_000,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.351,
		outputPrice: 0.555,
		description:
			"AI Singapore's 27B Gemma-based multilingual model tailored for Southeast Asian languages with 128K context.",
	},
	"@cf/meta/llama-3.2-11b-vision-instruct": {
		name: "Llama 3.2 11B Vision Instruct",
		maxTokens: 8_192,
		contextWindow: 128_000,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.0485,
		outputPrice: 0.676,
		description:
			"Llama 3.2 11B Vision instruction-tuned model optimized for visual recognition, image reasoning, and captioning.",
	},
	"@cf/utter-project/eurollm-9b-it": {
		name: "EuroLLM 9B Instruct",
		maxTokens: 8_192,
		contextWindow: 32_000,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0,
		outputPrice: 0,
		description:
			"Multilingual European 9B instruction-tuned model with function calling support.",
	},
	"@cf/daily-co/phonellm-mini-alpha-2": {
		name: "PhoneLLM Mini Alpha 2",
		maxTokens: 8_192,
		contextWindow: 262_140,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.0011,
		outputPrice: 0.0011,
		description:
			"Open model tuned for ultra-low-latency voice agents based on Nemotron Nano 30B with 262K context and function calling.",
	},
	"@cf/meta/llama-guard-3-8b": {
		name: "Llama Guard 3 8B",
		maxTokens: 4_096,
		contextWindow: 131_072,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.484,
		outputPrice: 0.03,
		description:
			"Llama-3.1-8B model fine-tuned for prompt and response content safety classification.",
	},
	"@cf/mistral/mistral-7b-instruct-v0.2-lora": {
		name: "Mistral 7B Instruct v0.2 (LoRA)",
		maxTokens: 4_096,
		contextWindow: 15_000,
		supportsImages: false,
		supportsPromptCache: false,
		inputPrice: 0.000011,
		outputPrice: 0.00011,
		description: "Mistral-7B-Instruct-v0.2 with LoRA adapter support on Workers AI.",
	},
	"@cf/cloudflare/clef-2": {
		name: "Cloudflare Clef 2",
		maxTokens: 4_096,
		contextWindow: 65_536,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.24,
		outputPrice: 0,
		description: "Cloudflare multimodal structured decision & classification model (v2, 65K context).",
	},
	"@cf/cloudflare/clef-omni": {
		name: "Cloudflare Clef Omni",
		maxTokens: 4_096,
		contextWindow: 65_536,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.15,
		outputPrice: 0,
		description: "Cloudflare omnidirectional multimodal decision model with 65K context.",
	},
	"@cf/cloudflare/clef": {
		name: "Cloudflare Clef",
		maxTokens: 4_096,
		contextWindow: 65_536,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.24,
		outputPrice: 0,
		description: "Cloudflare multimodal structured decision model with 65K context.",
	},
	"@cf/cloudflare/clef-flash": {
		name: "Cloudflare Clef Flash",
		maxTokens: 4_096,
		contextWindow: 24_576,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.038,
		outputPrice: 0,
		description:
			"Fast 9B multimodal decision model that turns a state and schema of typed questions into probability-scored decisions.",
	},
	"@cf/cloudflare/clairic": {
		name: "Cloudflare Clairic",
		maxTokens: 4_096,
		contextWindow: 65_536,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.1,
		outputPrice: 0,
		description:
			"System One-style Workers AI model that extracts, computes, estimates, and forecasts typed values with confidence scores.",
	},
	"@cf/cloudflare/clairic-flash": {
		name: "Cloudflare Clairic Flash",
		maxTokens: 4_096,
		contextWindow: 65_536,
		supportsImages: true,
		supportsPromptCache: false,
		inputPrice: 0.1,
		outputPrice: 0,
		description:
			"Fast research-preview System One-style model from Cloudflare Workers AI for typed extraction and forecasting.",
	},
} as const satisfies Record<string, ModelInfo>

export * from "./modelCatalog"
