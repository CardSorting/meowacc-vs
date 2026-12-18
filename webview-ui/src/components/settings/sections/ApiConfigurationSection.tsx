/** [LAYER: UI] */
import { UpdateSettingsRequest } from "@shared/proto/dietcode/state"
import { Mode } from "@shared/storage/types"
import { VSCodeCheckbox } from "@vscode/webview-ui-toolkit/react"
import { useState } from "react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { StateServiceClient } from "@/services/grpc-client"
import { validateApiConfiguration } from "@/utils/validate"
import ApiOptions from "../ApiOptions"
import Section from "../Section"
import { getProviderEntry } from "../utils/providerRegistry"
import { normalizeApiConfiguration, syncModeConfigurations } from "../utils/providerUtils"
import { useApiConfigurationHandlers } from "../utils/useApiConfigurationHandlers"

interface ApiConfigurationSectionProps {
	renderSectionHeader?: (tabId: string) => JSX.Element | null
}

const ApiConfigurationSection = ({ renderSectionHeader }: ApiConfigurationSectionProps) => {
	const { planActSeparateModelsSetting, mode, apiConfiguration } = useExtensionState()
	const [currentTab, setCurrentTab] = useState<Mode>(mode)
	const { handleFieldsChange } = useApiConfigurationHandlers()
	const activeMode = planActSeparateModelsSetting ? currentTab : mode
	const apiErrorMessage = validateApiConfiguration(activeMode, apiConfiguration)

	const planSummary = normalizeApiConfiguration(apiConfiguration, "plan")
	const actSummary = normalizeApiConfiguration(apiConfiguration, "act")
	const planProviderLabel = getProviderEntry(planSummary.selectedProvider)?.shortLabel ?? planSummary.selectedProvider
	const actProviderLabel = getProviderEntry(actSummary.selectedProvider)?.shortLabel ?? actSummary.selectedProvider

	return (
		<div>
			{renderSectionHeader?.("api-config")}
			<Section>
				{planActSeparateModelsSetting ? (
					<div className="flex flex-col gap-3 mb-4">
						<div
							aria-label="Model phase configuration"
							className="grid grid-cols-2 gap-1.5"
							role="tablist">
							{(
								[
									{
										id: "plan" as const,
										title: "Plan",
										provider: planProviderLabel,
										model: planSummary.selectedModelId || "Default",
									},
									{
										id: "act" as const,
										title: "Act",
										provider: actProviderLabel,
										model: actSummary.selectedModelId || "Default",
									},
								] as const
							).map((phase) => {
								const active = currentTab === phase.id
								return (
									<button
										aria-selected={active}
										className={`flex flex-col gap-0.5 rounded-md border px-2.5 py-2 text-left transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border ${
											active
												? "border-lumi bg-lumi/12 text-foreground"
												: "border-border-panel bg-input-background/25 text-description hover:text-foreground hover:bg-list-hover"
										}`}
										data-testid={`mode-tab-${phase.id}`}
										key={phase.id}
										onClick={() => setCurrentTab(phase.id)}
										role="tab"
										type="button">
										<div className="flex items-center justify-between gap-1.5">
											<span className="text-xs font-medium text-foreground">{phase.title}</span>
											<span className="text-[10px] text-description truncate">{phase.provider}</span>
										</div>
										<span className="text-[10px] font-mono text-description truncate">{phase.model}</span>
									</button>
								)
							})}
						</div>

						<ApiOptions apiErrorMessage={apiErrorMessage} currentMode={currentTab} showModelOptions={true} />
					</div>
				) : (
					<div className="mb-4">
						<ApiOptions apiErrorMessage={apiErrorMessage} currentMode={mode} showModelOptions={true} />
					</div>
				)}

				<div className="rounded-md border border-border-panel/80 bg-input-background/20 px-3 py-2">
					<VSCodeCheckbox
						checked={planActSeparateModelsSetting}
						onChange={async (e: any) => {
							const checked = e.target.checked === true
							try {
								if (!checked) {
									await syncModeConfigurations(apiConfiguration, currentTab, handleFieldsChange)
								}
								await StateServiceClient.updateSettings(
									UpdateSettingsRequest.create({
										planActSeparateModelsSetting: checked,
									}),
								)
							} catch (error) {
								console.error("Failed to update separate models setting:", error)
							}
						}}>
						Use different models for Plan and Act modes
					</VSCodeCheckbox>
					<p className="text-[11px] m-0 mt-1 text-description">
						Pair a reasoning model for planning with a fast coding model for edits.
					</p>
				</div>
			</Section>
		</div>
	)
}

export default ApiConfigurationSection
