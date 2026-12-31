/** [LAYER: CORE] */
import {
	normalizeProviderId,
	resolveExecutionPosture,
	SECRET_KEY_TO_RUNTIME_PROVIDER,
} from "@core/controller/providerMapping"
import { listTaskHistoryFromStorage } from "@core/controller/taskHistory"
import type { IController } from "@core/controller/types"
import { clampPosture } from "@core/runtime/meowaccSession"
import { type ExecutionPostureSlug, type MeowAccPermissionsPayload, ZERO_KEY_LOCAL_PROVIDERS } from "@domain/runtime-types"

export const RUNTIME_PROVIDER_TO_SECRET_KEY: Record<string, string> = {
	anthropic: "apiKey",
	openai: "openAiNativeApiKey",
	openrouter: "openRouterApiKey",
	gemini: "geminiApiKey",
	deepseek: "deepSeekApiKey",
	xai: "xaiApiKey",
	mistral: "mistralApiKey",
	groq: "groqApiKey",
	ollama: "ollamaApiKey",
	dietcode: "dietcodeApiKey",
}

export function hasStoredKeyForProvider(controller: IController, runtimeProvider: string | undefined): boolean {
	if (!runtimeProvider) {
		for (const key of Object.keys(SECRET_KEY_TO_RUNTIME_PROVIDER)) {
			if (controller.storage.secrets.get(key)) return true
		}
		return false
	}
	for (const [secretKey, prov] of Object.entries(SECRET_KEY_TO_RUNTIME_PROVIDER)) {
		if (prov === runtimeProvider && controller.storage.secrets.get(secretKey)) {
			return true
		}
	}
	return false
}

export function isZeroKeyLocalProvider(provider: string | undefined): boolean {
	if (!provider) return false
	return (ZERO_KEY_LOCAL_PROVIDERS as readonly string[]).includes(provider.toLowerCase())
}

export function getRetiredProviderNotice(provider: string | undefined): string | null {
	const p = (provider ?? "").trim().toLowerCase()
	if (p === "bard" || p === "palm") {
		return `Provider '${p}' is retired. Switch to 'gemini' with a Google Gemini API key.`
	}
	if (p === "codex-cli") {
		return "Provider 'codex-cli' is retired. Use 'openai-codex' (ChatGPT OAuth) or 'openai' instead."
	}
	if (p === "cline-pass" || p === "clinepass" || p === "cline") {
		return "Provider 'cline-pass' has been removed. Switch to xAI Grok (OAuth), OpenRouter, OpenAI Codex, Claude Code, or Cloudflare Workers AI."
	}
	if (p === "nousresearch" || p === "nous-research" || p === "nous" || p === "nous-portal") {
		return "Provider 'nous-research' has been removed. Switch to xAI Grok (OAuth), OpenRouter, OpenAI Codex, Claude Code, or Cloudflare Workers AI."
	}
	if (p === "opencode" || p === "opencode-go" || p === "opencode-zen" || p === "opencode-console") {
		return "Provider 'opencode' has been removed. Switch to xAI Grok (OAuth), OpenRouter, OpenAI Codex, Claude Code, or Cloudflare Workers AI."
	}
	return null
}

export function validateOnboardingBaseUrl(rawUrl: string): { ok: true; value: string } | { ok: false; error: string } {
	const trimmed = rawUrl.trim()
	if (!trimmed) {
		return { ok: true, value: "" }
	}
	try {
		const parsed = new URL(trimmed)
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			return {
				ok: false,
				error: "Endpoint URL must use http:// or https://.",
			}
		}
		if (parsed.username || parsed.password) {
			return {
				ok: false,
				error: "Endpoint URL must not include embedded credentials.",
			}
		}
		if (!parsed.hostname) {
			return {
				ok: false,
				error: "Endpoint URL must include a valid hostname.",
			}
		}
		return { ok: true, value: trimmed }
	} catch {
		return {
			ok: false,
			error: "Invalid endpoint URL. Enter a full http:// or https:// address (for example http://127.0.0.1:11434).",
		}
	}
}

export function resolveEnforcedPosture(
	requestedPosture: string,
	effectivePermissions?: MeowAccPermissionsPayload,
): { posture: ExecutionPostureSlug; adjusted: boolean } {
	const requested = resolveExecutionPosture("act", false, false, requestedPosture)
	if (!effectivePermissions || !Array.isArray(effectivePermissions.allowedPostures) || effectivePermissions.allowedPostures.length === 0) {
		return { posture: requested, adjusted: false }
	}
	const clamped = clampPosture(effectivePermissions, requested)
	return { posture: clamped, adjusted: clamped !== requested }
}

function extractConfiguredBaseUrl(
	apiConfig: Record<string, unknown>,
	runtimeProvider: string | undefined,
): string {
	if (runtimeProvider === "ollama" && typeof apiConfig.ollamaBaseUrl === "string") {
		return apiConfig.ollamaBaseUrl
	}
	if (runtimeProvider === "lmstudio" && typeof apiConfig.lmStudioBaseUrl === "string") {
		return apiConfig.lmStudioBaseUrl
	}
	if (typeof apiConfig.openAiBaseUrl === "string") {
		return apiConfig.openAiBaseUrl
	}
	return ""
}

export function readActiveProviderSelection(globalAll: Record<string, unknown>): {
	rawProviderStr: string
	runtimeProvider: string | undefined
	activeModel: string
	baseUrl: string
} {
	const apiConfig = (globalAll.apiConfiguration as Record<string, unknown> | undefined) ?? {}
	const mode = globalAll.mode === "plan" ? "plan" : "act"
	const rawProvider =
		(mode === "plan" ? apiConfig.planModeApiProvider : apiConfig.actModeApiProvider) ?? apiConfig.actModeApiProvider
	const runtimeProvider = normalizeProviderId(rawProvider)
	const activeModelRaw =
		(mode === "plan" ? apiConfig.planModeApiModelId : apiConfig.actModeApiModelId) ?? apiConfig.actModeApiModelId
	return {
		rawProviderStr: typeof rawProvider === "string" ? rawProvider : "",
		runtimeProvider,
		activeModel: typeof activeModelRaw === "string" ? activeModelRaw : "",
		baseUrl: extractConfiguredBaseUrl(apiConfig, runtimeProvider),
	}
}

export function buildEmptyRuntimeHealth(): {
	running: boolean
	binaryPath: string
	workspacePath: string
	version?: string
	uptimeMs: number
	crashCount: number
	restartEpoch: number
	stderrTail: string[]
	capabilities: string[]
} {
	return {
		running: false,
		binaryPath: "",
		workspacePath: "",
		version: undefined,
		uptimeMs: 0,
		crashCount: 0,
		restartEpoch: 0,
		stderrTail: [],
		capabilities: [],
	}
}

export function aggregateSessionMetrics(controller: IController, globalAll: Record<string, unknown>) {
	const taskHistory = listTaskHistoryFromStorage(controller.storage)
	let tokensIn = 0
	let tokensOut = 0
	let cacheReads = 0
	let cacheWrites = 0
	let totalCostUsd = 0
	for (const item of taskHistory) {
		tokensIn += item.tokensIn ?? 0
		tokensOut += item.tokensOut ?? 0
		cacheReads += item.cacheReads ?? 0
		cacheWrites += item.cacheWrites ?? 0
		totalCostUsd += item.totalCost ?? 0
	}
	const { runtimeProvider, activeModel } = readActiveProviderSelection(globalAll)
	return {
		turns: taskHistory.length,
		tokensIn,
		tokensOut,
		cacheReads,
		cacheWrites,
		totalCostUsd,
		provider: runtimeProvider ?? "",
		model: activeModel,
	}
}
