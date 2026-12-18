/** [LAYER: UI] */
import type { ApiConfiguration, ApiProvider } from "@shared/api"
import PROVIDERS from "@shared/providers/providers.json"

type ProviderReadinessState = "ready" | "connecting" | "needs_setup"

export interface ProviderReadiness {
	state: ProviderReadinessState
	label: string
}

export interface ProviderAuthSnapshot {
	openAiCodexIsAuthenticated?: boolean
	openAiCodexAuthInProgress?: boolean
	opencodeIsAuthenticated?: boolean
	opencodeAuthInProgress?: boolean
}

export interface SettingsProviderEntry {
	value: ApiProvider
	label: string
	shortLabel: string
	authMethod: string
	keywords: string
}

const PROVIDER_ALIASES: Readonly<Record<string, ApiProvider>> = {
	"claude-code": "claude-subscription-directsdk-experimental",
	"claude-subscription-directsdk-experimental": "claude-subscription-directsdk-experimental",
	openrouter: "openrouter",
	"openai-codex": "openai-codex",
	nous: "nousResearch",
	nousresearch: "nousResearch",
	"nous-research": "nousResearch",
	nous_research: "nousResearch",
	"nous-portal": "nousResearch",
	opencode: "opencode",
	"opencode-go": "opencode",
	"opencode-zen": "opencode",
	"opencode-console": "opencode",
	cloudflare: "cloudflare",
}

const PROVIDER_METADATA: Readonly<
	Record<string, { shortLabel: string; authMethod: string; keywords: string }>
> = {
	openrouter: {
		shortLabel: "OpenRouter",
		authMethod: "API Key",
		keywords: "openrouter multi model aggregator claude gpt gemini deepseek key byok",
	},
	"openai-codex": {
		shortLabel: "OpenAI Codex",
		authMethod: "ChatGPT OAuth",
		keywords: "openai codex chatgpt plus pro team subscription oauth browser",
	},
	"claude-subscription-directsdk-experimental": {
		shortLabel: "Claude Code",
		authMethod: "Subscription CLI",
		keywords: "claude anthropic subscription direct sdk local cli",
	},
	nousResearch: {
		shortLabel: "NousResearch",
		authMethod: "API Key",
		keywords: "nous research portal hermes key",
	},
	opencode: {
		shortLabel: "OpenCode",
		authMethod: "Console OAuth",
		keywords: "opencode console login free zen go oauth device",
	},
	cloudflare: {
		shortLabel: "Cloudflare AI",
		authMethod: "Account Token",
		keywords: "cloudflare workers ai token edge account",
	},
}

const ALL_SETTINGS_PROVIDERS: readonly SettingsProviderEntry[] = PROVIDERS.list.map((item) => {
	const meta = PROVIDER_METADATA[item.value]
	return {
		value: item.value as ApiProvider,
		label: item.label,
		shortLabel: meta?.shortLabel ?? item.label,
		authMethod: meta?.authMethod ?? "API Key",
		keywords: meta?.keywords ?? item.label.toLowerCase(),
	}
})

function normalizeSettingsProviderId(raw: string | undefined): ApiProvider | undefined {
	if (!raw) return undefined
	const normalized = PROVIDER_ALIASES[raw.trim().toLowerCase()]
	return normalized
}

export function filterSettingsProviders(remoteConfiguredProviders?: readonly string[]): SettingsProviderEntry[] {
	if (!remoteConfiguredProviders || remoteConfiguredProviders.length === 0) {
		return [...ALL_SETTINGS_PROVIDERS]
	}
	const allowed = new Set<string>()
	for (const entry of remoteConfiguredProviders) {
		const canonical = normalizeSettingsProviderId(entry) ?? entry.trim()
		if (canonical) allowed.add(canonical)
	}
	return ALL_SETTINGS_PROVIDERS.filter((option) => allowed.has(option.value))
}

export function resolveProviderReadiness(
	provider: string,
	apiConfiguration: ApiConfiguration | undefined,
	auth: ProviderAuthSnapshot,
): ProviderReadiness {
	switch (provider) {
		case "openrouter":
			return apiConfiguration?.openRouterApiKey?.trim()
				? { state: "ready", label: "Key set" }
				: { state: "needs_setup", label: "Needs key" }
		case "openai-codex":
			if (auth.openAiCodexAuthInProgress) return { state: "connecting", label: "Signing in…" }
			return auth.openAiCodexIsAuthenticated
				? { state: "ready", label: "Connected" }
				: { state: "needs_setup", label: "Sign in" }
		case "claude-subscription-directsdk-experimental":
			return apiConfiguration?.claudeSubscriptionDirectSdkCommand?.trim() ||
				apiConfiguration?.claudeSubscriptionDirectSdkPythonPath?.trim()
				? { state: "ready", label: "Configured" }
				: { state: "needs_setup", label: "Local CLI" }
		case "nousResearch":
			return apiConfiguration?.nousResearchApiKey?.trim()
				? { state: "ready", label: "Key set" }
				: { state: "needs_setup", label: "Needs key" }
		case "opencode":
			if (auth.opencodeAuthInProgress) return { state: "connecting", label: "Signing in…" }
			return auth.opencodeIsAuthenticated
				? { state: "ready", label: "Connected" }
				: { state: "needs_setup", label: "Sign in" }
		case "cloudflare":
			return apiConfiguration?.cloudflareAccountId?.trim() && apiConfiguration?.cloudflareApiToken?.trim()
				? { state: "ready", label: "Token set" }
				: { state: "needs_setup", label: "Needs token" }
		default:
			return { state: "needs_setup", label: "Setup" }
	}
}

export function getProviderEntry(provider: string | undefined): SettingsProviderEntry | undefined {
	if (!provider) return undefined
	const canonical = normalizeSettingsProviderId(provider) ?? provider
	return ALL_SETTINGS_PROVIDERS.find((p) => p.value === canonical)
}
