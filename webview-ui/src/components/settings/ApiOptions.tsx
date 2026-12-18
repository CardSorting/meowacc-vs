/** [LAYER: UI] */
import { ApiProvider } from "@shared/api"
import { Mode } from "@shared/storage/types"
import { AlertCircle, ArrowRight } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { useMountedRef } from "@/components/sovereign/useMountedRef"
import { Button } from "@/components/ui/button"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { ProviderSelector } from "./ProviderSelector"
import { ClaudeSubscriptionDirectSdkProvider } from "./providers/ClaudeSubscriptionDirectSdkProvider"
import { CloudflareProvider } from "./providers/CloudflareProvider"
import { NousResearchProvider } from "./providers/NousresearchProvider"
import { OpenAiCodexProvider } from "./providers/OpenAiCodexProvider"
import { OpencodeProvider } from "./providers/OpencodeProvider"
import { OpenRouterProvider } from "./providers/OpenRouterProvider"
import { filterSettingsProviders } from "./utils/providerRegistry"
import { getUnsupportedProvider, normalizeApiConfiguration } from "./utils/providerUtils"
import { useApiConfigurationHandlers } from "./utils/useApiConfigurationHandlers"

interface ApiOptionsProps {
	showModelOptions: boolean
	apiErrorMessage?: string
	modelIdErrorMessage?: string
	isPopup?: boolean
	currentMode: Mode
}

const ApiOptions = ({ showModelOptions, apiErrorMessage, modelIdErrorMessage, isPopup, currentMode }: ApiOptionsProps) => {
	const mountedRef = useMountedRef()
	const {
		apiConfiguration,
		remoteConfigSettings,
		openAiCodexIsAuthenticated,
		openAiCodexAuthInProgress,
		opencodeIsAuthenticated,
		opencodeAuthInProgress,
	} = useExtensionState()

	const { selectedProvider } = normalizeApiConfiguration(apiConfiguration, currentMode)
	const unsupportedProvider = getUnsupportedProvider(apiConfiguration, currentMode)
	const { handleModeFieldChange } = useApiConfigurationHandlers()

	const [providerError, setProviderError] = useState("")
	const [pendingProvider, setPendingProvider] = useState<string>()
	const providerChangeInFlight = useRef(false)

	const remoteConfiguredProviders = remoteConfigSettings?.remoteConfiguredProviders
	const isRemoteManaged = Boolean(remoteConfiguredProviders && remoteConfiguredProviders.length > 0)

	const providerOptions = useMemo(
		() => filterSettingsProviders(remoteConfiguredProviders),
		[remoteConfiguredProviders],
	)

	const authSnapshot = useMemo(
		() => ({
			openAiCodexIsAuthenticated,
			openAiCodexAuthInProgress,
			opencodeIsAuthenticated,
			opencodeAuthInProgress,
		}),
		[openAiCodexAuthInProgress, openAiCodexIsAuthenticated, opencodeAuthInProgress, opencodeIsAuthenticated],
	)

	const displayedProviderLabel = useMemo(() => {
		const displayedProvider = pendingProvider || unsupportedProvider || selectedProvider
		return providerOptions.find((option) => option.value === displayedProvider)?.label || displayedProvider
	}, [pendingProvider, providerOptions, selectedProvider, unsupportedProvider])

	const fallbackProvider = providerOptions[0]

	const handleProviderChange = async (newProvider: string) => {
		if (providerChangeInFlight.current) return
		providerChangeInFlight.current = true
		setPendingProvider(newProvider)
		setProviderError("")
		try {
			await handleModeFieldChange(
				{ plan: "planModeApiProvider", act: "actModeApiProvider" },
				newProvider as ApiProvider,
				currentMode,
			)
		} catch (error) {
			if (mountedRef.current) {
				setProviderError(error instanceof Error ? error.message : "Could not save the API provider. Try again.")
			}
		} finally {
			providerChangeInFlight.current = false
			if (mountedRef.current) {
				setPendingProvider(undefined)
			}
		}
	}

	return (
		<div className="flex flex-col gap-3" style={{ marginBottom: isPopup ? -10 : 0 }}>
			<ProviderSelector
				activeProvider={pendingProvider || selectedProvider}
				apiConfiguration={apiConfiguration}
				authSnapshot={authSnapshot}
				displayedProviderLabel={displayedProviderLabel}
				isPopup={isPopup}
				isRemoteManaged={isRemoteManaged}
				onSelectProvider={handleProviderChange}
				pendingProvider={pendingProvider}
				providerOptions={providerOptions}
				unsupportedProvider={unsupportedProvider}
			/>

			{providerError && (
				<div
					className="flex items-start gap-2 rounded-md border border-error/45 bg-error/10 px-3 py-2 text-xs text-error"
					role="alert">
					<AlertCircle aria-hidden className="size-3.5 mt-0.5 shrink-0" />
					<span>{providerError}</span>
				</div>
			)}

			{unsupportedProvider && (
				<div
					className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-error/45 bg-error/10 px-3 py-2 text-xs text-foreground"
					role="alert">
					<span className="leading-snug flex-1 min-w-0">
						The configured provider “{unsupportedProvider}” is unavailable in this version. Choose a supported provider,
						or contact your administrator if your organization manages this setting.
					</span>
					{fallbackProvider && (
						<Button
							className="shrink-0"
							data-testid="provider-switch-fallback-btn"
							disabled={Boolean(pendingProvider)}
							onClick={() => void handleProviderChange(fallbackProvider.value)}
							size="xs"
							variant="secondary">
							Switch to {fallbackProvider.shortLabel}
							<ArrowRight aria-hidden className="size-3" />
						</Button>
					)}
				</div>
			)}

			{apiConfiguration && !unsupportedProvider && (
				<div className="pt-1">
					{selectedProvider === "cloudflare" && (
						<CloudflareProvider currentMode={currentMode} isPopup={isPopup} showModelOptions={showModelOptions} />
					)}
					{selectedProvider === "openai-codex" && (
						<OpenAiCodexProvider currentMode={currentMode} isPopup={isPopup} showModelOptions={showModelOptions} />
					)}
					{selectedProvider === "claude-subscription-directsdk-experimental" && (
						<ClaudeSubscriptionDirectSdkProvider
							currentMode={currentMode}
							isPopup={isPopup}
							showModelOptions={showModelOptions}
						/>
					)}
					{selectedProvider === "openrouter" && (
						<OpenRouterProvider currentMode={currentMode} isPopup={isPopup} showModelOptions={showModelOptions} />
					)}
					{selectedProvider === "nousResearch" && (
						<NousResearchProvider currentMode={currentMode} isPopup={isPopup} showModelOptions={showModelOptions} />
					)}
					{selectedProvider === "opencode" && (
						<OpencodeProvider currentMode={currentMode} isPopup={isPopup} showModelOptions={showModelOptions} />
					)}
				</div>
			)}

			{apiErrorMessage && !unsupportedProvider && (
				<p className="m-0 text-xs text-error" role="status">
					{apiErrorMessage}
				</p>
			)}
			{modelIdErrorMessage && (
				<p className="m-0 text-xs text-error" role="alert">
					{modelIdErrorMessage}
				</p>
			)}
		</div>
	)
}

export default ApiOptions
