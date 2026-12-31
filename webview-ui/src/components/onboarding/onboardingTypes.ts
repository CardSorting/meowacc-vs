/** [LAYER: UI] */
export type OnboardingStep = 1 | 2 | 3
export type IntelligenceRoute = "apikey" | "codex" | "local" | "meowacc"
export type FeedbackTone = "info" | "success" | "warning" | "error"

export interface OnboardingFeedback {
	tone: FeedbackTone
	text: string
}

interface MeowAccWorkspace {
	orgId: string
	name: string
	tier: string
	active: boolean
}

export interface MeowAccStatusView {
	authenticated?: boolean
	legalAccepted?: boolean
	isOperationalAccessUnlocked?: boolean
	displayName?: string
	orgId?: string
	orgName?: string
	planTier?: string
	seatStatus?: string
	telemetryOptIn?: boolean
	permissionsSummaryLine?: string
	effectivePermissions?: {
		tierLabel?: string
		allowedPostures?: string[]
		agentSwarmEnabled?: boolean
		criticalReviewEnabled?: boolean
		studioProjectsEnabled?: boolean
		studioBotsEnabled?: boolean
		overlayEnabled?: boolean
	}
	legalConsent?: {
		termsVersion?: string
		privacyVersion?: string
		telemetryPolicyVersion?: string
	}
	workspaces?: MeowAccWorkspace[]
}

export interface DeviceFlowView {
	userCode?: string
	verificationUri?: string
	authProvider?: string
	status?: string
	expiresAtMs?: number
}

export interface OnboardingStatusPayload {
	welcomeViewCompleted?: boolean
	isNewUser?: boolean
	telemetryOptIn?: boolean
	legalAccepted?: boolean
	activePosture?: string
	retiredProviderNotice?: string | null
	runtimeHealth?: {
		running?: boolean
		version?: string
		workspacePath?: string
	}
	providerReadiness?: {
		provider?: string
		model?: string
		baseUrl?: string
		hasApiKey?: boolean
		localZeroKey?: boolean
		codexAuthenticated?: boolean
		meowAuthenticated?: boolean
		ready?: boolean
	}
	meowacc?: MeowAccStatusView | null
	deviceFlow?: DeviceFlowView | null
}

interface ApiKeyProviderOption {
	id: string
	label: string
	portal: string
	portalLabel: string
	keyPlaceholder: string
	recommendedModels: readonly string[]
}

export const API_KEY_PROVIDERS: readonly ApiKeyProviderOption[] = [
	{
		id: "anthropic",
		label: "Anthropic (Claude)",
		portal: "https://console.anthropic.com/settings/keys",
		portalLabel: "Anthropic Console",
		keyPlaceholder: "sk-ant-...",
		recommendedModels: ["claude-sonnet-4-5", "claude-opus-4-1", "claude-3-7-sonnet-latest"],
	},
	{
		id: "openai",
		label: "OpenAI",
		portal: "https://platform.openai.com/api-keys",
		portalLabel: "OpenAI Platform",
		keyPlaceholder: "sk-proj-...",
		recommendedModels: ["gpt-5", "gpt-4.1", "o4-mini"],
	},
	{
		id: "openrouter",
		label: "OpenRouter",
		portal: "https://openrouter.ai/keys",
		portalLabel: "OpenRouter Keys",
		keyPlaceholder: "sk-or-v1-...",
		recommendedModels: ["anthropic/claude-sonnet-4", "openai/gpt-4.1", "google/gemini-2.5-pro"],
	},
	{
		id: "gemini",
		label: "Google Gemini",
		portal: "https://aistudio.google.com/apikey",
		portalLabel: "Google AI Studio",
		keyPlaceholder: "AIza...",
		recommendedModels: ["gemini-2.5-pro", "gemini-2.5-flash"],
	},
	{
		id: "deepseek",
		label: "DeepSeek",
		portal: "https://platform.deepseek.com/api_keys",
		portalLabel: "DeepSeek Platform",
		keyPlaceholder: "sk-...",
		recommendedModels: ["deepseek-chat", "deepseek-reasoner"],
	},
	{
		id: "xai",
		label: "xAI (Grok)",
		portal: "https://console.x.ai/",
		portalLabel: "xAI Console",
		keyPlaceholder: "xai-...",
		recommendedModels: ["grok-3", "grok-3-mini"],
	},
	{
		id: "mistral",
		label: "Mistral",
		portal: "https://console.mistral.ai/api-keys/",
		portalLabel: "Mistral Console",
		keyPlaceholder: "mistral-...",
		recommendedModels: ["codestral-latest", "mistral-large-latest"],
	},
	{
		id: "groq",
		label: "Groq",
		portal: "https://console.groq.com/keys",
		portalLabel: "Groq Console",
		keyPlaceholder: "gsk_...",
		recommendedModels: ["llama-3.3-70b-versatile", "qwen-qwq-32b"],
	},
]

interface LocalProviderOption {
	id: string
	label: string
	defaultUrl: string
	startHint: string
	modelHint: string
}

export const LOCAL_PROVIDERS: readonly LocalProviderOption[] = [
	{
		id: "ollama",
		label: "Ollama",
		defaultUrl: "http://127.0.0.1:11434",
		startHint: "ollama serve && ollama pull qwen2.5-coder:7b",
		modelHint: "qwen2.5-coder:32b",
	},
	{
		id: "lmstudio",
		label: "LM Studio",
		defaultUrl: "http://127.0.0.1:1234/v1",
		startHint: "Open LM Studio → Local Server → Start Server",
		modelHint: "qwen2.5-coder-14b-instruct",
	},
	{
		id: "vllm",
		label: "vLLM",
		defaultUrl: "http://127.0.0.1:8000/v1",
		startHint: "vllm serve Qwen/Qwen2.5-Coder-32B-Instruct",
		modelHint: "Qwen/Qwen2.5-Coder-32B-Instruct",
	},
	{
		id: "sglang",
		label: "SGLang",
		defaultUrl: "http://127.0.0.1:30000/v1",
		startHint: "python -m sglang.launch_server --model-path Qwen/Qwen2.5-Coder-32B-Instruct",
		modelHint: "Qwen/Qwen2.5-Coder-32B-Instruct",
	},
]

interface PostureOption {
	id: string
	label: string
	badge: string
	desc: string
	recommended?: boolean
}

export const POSTURE_OPTIONS: readonly PostureOption[] = [
	{
		id: "ask",
		label: "Ask",
		badge: "Strict",
		desc: "Confirm every file edit and shell command before it runs.",
	},
	{
		id: "accept_edits",
		label: "Accept Edits",
		badge: "Recommended",
		recommended: true,
		desc: "Auto-apply workspace file edits; ask before running shell commands.",
	},
	{
		id: "plan",
		label: "Plan",
		badge: "Read-only",
		desc: "Explore code and draft plans without mutating files until you switch modes.",
	},
	{
		id: "auto_review",
		label: "Auto-Review",
		badge: "Verified",
		desc: "Apply edits automatically with Spider architecture & verification checks.",
	},
	{
		id: "full_access",
		label: "Full Access",
		badge: "Autonomous",
		desc: "Autonomous edits and commands inside workspace security boundaries.",
	},
]

export function getPostureLabel(postureId: string): string {
	return POSTURE_OPTIONS.find((opt) => opt.id === postureId)?.label ?? postureId
}

export function getApiProviderOption(providerId: string): ApiKeyProviderOption {
	return API_KEY_PROVIDERS.find((p) => p.id === providerId) ?? API_KEY_PROVIDERS[0]!
}

export function getLocalProviderOption(providerId: string): LocalProviderOption {
	return LOCAL_PROVIDERS.find((p) => p.id === providerId) ?? LOCAL_PROVIDERS[0]!
}

export function validateHttpEndpointUrl(rawUrl: string): string | null {
	const trimmed = rawUrl.trim()
	if (!trimmed) {
		return null
	}
	try {
		const parsed = new URL(trimmed)
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			return "URL must start with http:// or https://."
		}
		if (parsed.username || parsed.password) {
			return "Remove embedded credentials from the endpoint URL."
		}
		if (!parsed.hostname) {
			return "Enter a valid hostname (for example 127.0.0.1:11434)."
		}
		return null
	} catch {
		return "Enter a valid http:// or https:// URL."
	}
}

export function formatRemainingSeconds(seconds: number): string {
	const clamped = Math.max(0, Math.floor(seconds))
	const mins = Math.floor(clamped / 60)
	const secs = clamped % 60
	return `${mins}:${secs.toString().padStart(2, "0")}`
}

export function toOnboardingErrorMessage(err: unknown, fallback: string): string {
	return err instanceof Error && err.message.trim() ? err.message.trim() : fallback
}
