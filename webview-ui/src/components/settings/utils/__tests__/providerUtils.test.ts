/** [LAYER: UI] */
import type { ApiConfiguration, ModelInfo } from "@shared/api"
import { describe, expect, it } from "vitest"
import { getModeSpecificFields } from "../providerUtils"

describe("provider mode settings", () => {
	it("preserves distinct saved model selections and capabilities in each mode", () => {
		const planModelInfo: ModelInfo = { contextWindow: 128000, supportsImages: true, supportsPromptCache: false }
		const config: ApiConfiguration = {
			planModeApiProvider: "openrouter",
			actModeApiProvider: "opencode",
			planModeOpenRouterModelId: "anthropic/claude-sonnet-4",
			actModeOpenRouterModelId: "openai/gpt-4.1",
			planModeOpenRouterModelInfo: planModelInfo,
			planModeOpencodeModelId: "opencode-plan",
			actModeOpencodeModelId: "opencode-act",
			planModeNousResearchModelId: "hermes-plan",
			actModeNousResearchModelId: "hermes-act",
			planModeClinePassModelId: "pass-plan",
			actModeClinePassModelId: "pass-act",
			planModeThinkingBudgetTokens: 4096,
			actModeThinkingBudgetTokens: 1024,
		}
		expect(getModeSpecificFields(config, "plan")).toMatchObject({
			apiProvider: "openrouter",
			openRouterModelId: "anthropic/claude-sonnet-4",
			openRouterModelInfo: planModelInfo,
			opencodeModelId: "opencode-plan",
			nousResearchModelId: "hermes-plan",
			clinePassModelId: "pass-plan",
			thinkingBudgetTokens: 4096,
		})
		expect(getModeSpecificFields(config, "act")).toMatchObject({
			apiProvider: "opencode",
			openRouterModelId: "openai/gpt-4.1",
			openRouterModelInfo: undefined,
			opencodeModelId: "opencode-act",
			nousResearchModelId: "hermes-act",
			clinePassModelId: "pass-act",
			thinkingBudgetTokens: 1024,
		})
	})

	it("keeps missing configuration empty without inventing a provider selection", () => {
		expect(Object.values(getModeSpecificFields(undefined, "act")).every((value) => value === undefined)).toBe(true)
	})
})
