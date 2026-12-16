/** [LAYER: UI] */
import { ApiConfiguration } from "@shared/api"
import { Mode } from "@shared/storage/types"
import { getModeSpecificFields, getUnsupportedProvider } from "@/components/settings/utils/providerUtils"

export function validateApiConfiguration(currentMode: Mode, apiConfiguration?: ApiConfiguration): string | undefined {
	if (!apiConfiguration) {
		return undefined
	}

	const unsupportedProvider = getUnsupportedProvider(apiConfiguration, currentMode)
	if (unsupportedProvider) {
		return `API provider "${unsupportedProvider}" is not supported in this version. Choose a supported provider or contact your administrator.`
	}

	const { apiProvider } = getModeSpecificFields(apiConfiguration, currentMode)

	switch (apiProvider) {
		case "openrouter":
			if (!apiConfiguration.openRouterApiKey) {
				return "You must provide a valid API key or choose a different provider."
			}
			break
		case "nousResearch":
			if (!apiConfiguration.nousResearchApiKey) {
				return "You must provide a valid API key or choose a different provider."
			}
			break
		case "cline-pass":
			if (!apiConfiguration.clineApiKey) {
				return "You must provide a valid API key or choose a different provider."
			}
			break
		case "cloudflare":
			if (!apiConfiguration.cloudflareAccountId || !apiConfiguration.cloudflareApiToken) {
				return "You must provide a valid Cloudflare Account ID and API Token."
			}
			break
		case "openai-codex":
		case "claude-subscription-directsdk-experimental":
		case "opencode":
			// Account and session checks run in the selected provider.
			break
	}

	return undefined
}
