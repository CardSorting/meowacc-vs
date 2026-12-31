/** [LAYER: UI] */
import type { ApiConfiguration } from "@shared/api"
import { describe, expect, it } from "vitest"
import { validateApiConfiguration } from "@/utils/validate"
import { normalizeApiConfiguration } from "../utils/providerUtils"

describe("API provider configuration", () => {
	it("defaults a missing provider to OpenRouter", () => {
		expect(normalizeApiConfiguration({}, "act").selectedProvider).toBe("openrouter")
	})

	it.each([
		["claude-code", "claude-subscription-directsdk-experimental"],
		["grok-oauth", "xai-auth"],
		["supergrok", "xai-auth"],
	])("recognizes the supported legacy alias %s", (saved, expected) => {
		const config = { planModeApiProvider: saved } as ApiConfiguration
		expect(normalizeApiConfiguration(config, "plan").selectedProvider).toBe(expected)
	})

	it("uses the provider for the requested mode", () => {
		const config = { planModeApiProvider: "cloudflare", actModeApiProvider: "xai-auth" } as ApiConfiguration
		expect(normalizeApiConfiguration(config, "plan").selectedProvider).toBe("cloudflare")
		expect(normalizeApiConfiguration(config, "act").selectedProvider).toBe("xai-auth")
	})

	it.each(["openai", "cline-pass", "clinepass", "nousResearch", "nous-research", "opencode", "opencode-zen"])(
		"rejects unavailable or removed provider %s during configuration validation",
		(provider) => {
			const config = { actModeApiProvider: provider, openRouterApiKey: "other-provider-key" } as ApiConfiguration
			expect(validateApiConfiguration("act", config)).toContain(`API provider "${provider}" is not supported`)
		},
	)
})
