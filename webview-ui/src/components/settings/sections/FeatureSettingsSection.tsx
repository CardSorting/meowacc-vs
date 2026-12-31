/** [LAYER: UI] */
import { Sparkles } from "lucide-react"
import { memo, useCallback } from "react"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useExtensionState } from "@/context/ExtensionStateContext"
import PreferredLanguageSetting from "../PreferredLanguageSetting"
import Section from "../Section"
import { updateSetting } from "../utils/settingsHandlers"
import { agentFeatures, editorFeatures, FeatureRow, type FeatureToggle } from "./FeatureSettingsCatalog"

interface FeatureSettingsSectionProps {
	renderSectionHeader: (tabId: string) => JSX.Element | null
}

const FeatureSettingsSection = ({ renderSectionHeader }: FeatureSettingsSectionProps) => {
	const {
		enableCheckpointsSetting,
		mcpDisplayMode,
		yoloModeToggled,
		dietcodeWebToolsEnabled,
		worktreesEnabled,
		remoteConfigSettings,
		backgroundEditEnabled,
		auditCompletionGateEnabled,
	} = useExtensionState()

	const isYoloRemoteLocked = remoteConfigSettings?.yoloModeToggled !== undefined

	const featureState: Record<string, boolean | undefined> = {
		enableCheckpointsSetting,
		dietcodeWebToolsEnabled: dietcodeWebToolsEnabled?.user,
		worktreesEnabled: worktreesEnabled?.user,
		backgroundEditEnabled,
		auditCompletionGateEnabled,
		yoloModeToggled: isYoloRemoteLocked ? remoteConfigSettings?.yoloModeToggled : yoloModeToggled,
	}

	const featureVisibility: Record<string, boolean | undefined> = {
		dietcodeWebToolsEnabled: dietcodeWebToolsEnabled?.featureFlag,
		worktreesEnabled: worktreesEnabled?.featureFlag,
	}

	const handleFeatureChange = useCallback((feature: FeatureToggle, checked: boolean) => {
		updateSetting(feature.settingKey, checked)
	}, [])

	return (
		<div>
			{renderSectionHeader("features")}
			<Section className="flex flex-col gap-5">
				{/* Execution */}
				<div className="space-y-3" id="agent-features">
					<h3 className="text-xs font-semibold uppercase tracking-wider text-description m-0">Execution</h3>
					<div className="space-y-3">
						{agentFeatures.map((feature) => (
							<FeatureRow
								checked={featureState[feature.stateKey]}
								description={feature.description}
								disabled={feature.id === "yolo" && isYoloRemoteLocked}
								isRemoteLocked={feature.id === "yolo" && isYoloRemoteLocked}
								key={feature.id}
								label={feature.label}
								onChange={(checked) => handleFeatureChange(feature, checked)}
								remoteTooltip="Managed by your organization policy."
							/>
						))}
					</div>
				</div>

				{/* Editor */}
				<div className="space-y-3 border-t border-editor-group-border pt-4" id="optional-features">
					<h3 className="text-xs font-semibold uppercase tracking-wider text-description m-0">In your editor</h3>
					<div className="space-y-3">
						{editorFeatures.map((feature) => {
							const isVisible =
								feature.stateKey in featureVisibility ? featureVisibility[feature.stateKey] !== false : true
							return (
								<FeatureRow
									checked={featureState[feature.stateKey]}
									description={feature.description}
									isVisible={isVisible}
									key={feature.id}
									label={feature.label}
									onChange={(checked) => handleFeatureChange(feature, checked)}
								/>
							)
						})}
					</div>
				</div>

				{/* Language & Display */}
				<div className="space-y-3 border-t border-editor-group-border pt-4" id="advanced-features">
					<h3 className="text-xs font-semibold uppercase tracking-wider text-description m-0">Language &amp; display</h3>
					<PreferredLanguageSetting />
					<div className="space-y-1.5">
						<Label className="text-xs font-medium text-foreground" htmlFor="mcp-display-mode">
							Tool reply style
						</Label>
						<Select
							onValueChange={(value) => updateSetting("mcpDisplayMode", value)}
							value={mcpDisplayMode || "rich"}>
							<SelectTrigger className="w-full" id="mcp-display-mode">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="plain">Plain text</SelectItem>
								<SelectItem value="rich">Rich display with previews</SelectItem>
								<SelectItem value="markdown">Markdown</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</div>

				{/* Operationalized Runtime Note */}
				<div
					className="rounded-md border border-editor-group-border/70 bg-editor-background/40 px-3 py-2.5 text-xs text-description leading-relaxed flex items-start gap-2.5"
					data-testid="dynamic-engine-note">
					<Sparkles aria-hidden className="size-3.5 mt-0.5 shrink-0 text-link" />
					<p className="m-0">
						<strong className="text-foreground font-medium">Managed dynamically by HEAV3NS-MICRO:</strong> native &amp;
						parallel tool execution, read-only planning, context compaction, adaptive Legion specialist delegation,
						critical completion review, and safe-boundary defer/resume activate automatically whenever a task needs them.
					</p>
				</div>
			</Section>
		</div>
	)
}

export default memo(FeatureSettingsSection)
