/** [LAYER: UI] */
import type { UpdateSettingsRequest } from "@shared/proto/dietcode/state"
import { memo, type ReactNode, useId } from "react"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { VscIcon } from "@/components/ui/vsc-icon"

interface FeatureCheckboxProps {
	checked: boolean | undefined
	onChange: (checked: boolean) => void
	label: string
	description: ReactNode
	disabled?: boolean
	isRemoteLocked?: boolean
	remoteTooltip?: string
	isVisible?: boolean
}

export interface FeatureToggle {
	id: string
	label: string
	description: ReactNode
	settingKey: keyof UpdateSettingsRequest
	stateKey: string
}

export const agentFeatures: FeatureToggle[] = [
	{
		id: "yolo",
		label: "Autonomous execution",
		description:
			"Run tools, edit files, and execute commands without individual approval prompts. Stop at any time. Workspace and organization policies still apply.",
		stateKey: "yoloModeToggled",
		settingKey: "yoloModeToggled",
	},
	{
		id: "audit-completion-gate",
		label: "Strict completion gate",
		description: "Require formal completion verification before finishing high-stakes tasks.",
		stateKey: "auditCompletionGateEnabled",
		settingKey: "auditCompletionGateEnabled",
	},
]

export const editorFeatures: FeatureToggle[] = [
	{
		id: "background-edit",
		label: "Background Edit",
		description: "Allow edits without stealing editor focus.",
		stateKey: "backgroundEditEnabled",
		settingKey: "backgroundEditEnabled",
	},
	{
		id: "checkpoints",
		label: "Checkpoints",
		description: "Save progress snapshots at key steps for REWIND rollback.",
		stateKey: "enableCheckpointsSetting",
		settingKey: "enableCheckpointsSetting",
	},
	{
		id: "dietcode-web-tools",
		label: "Browse the web",
		description: "Let LUMI search the web and read pages when outside context is needed.",
		stateKey: "dietcodeWebToolsEnabled",
		settingKey: "dietcodeWebToolsEnabled",
	},
	{
		id: "worktrees",
		label: "Worktrees",
		description: "Run parallel tasks side by side in isolated git worktrees.",
		stateKey: "worktreesEnabled",
		settingKey: "worktreesEnabled",
	},
]

export const FeatureRow = memo(
	({
		checked = false,
		onChange,
		label,
		description,
		disabled = false,
		isRemoteLocked = false,
		remoteTooltip,
		isVisible = true,
	}: FeatureCheckboxProps) => {
		const switchId = useId()
		const descId = useId()

		if (!isVisible) {
			return null
		}

		const control = (
			<div className="flex items-start justify-between gap-4 py-1">
				<div className="min-w-0 flex-1 space-y-0.5">
					<Label className="text-xs font-medium text-foreground cursor-pointer" htmlFor={switchId}>
						{label}
					</Label>
					<p className="text-xs text-description leading-relaxed m-0" id={descId}>
						{description}
					</p>
				</div>
				<div className="flex items-center gap-1.5 pt-0.5 shrink-0">
					{isRemoteLocked && <VscIcon name="lock" />}
					<Switch
						aria-describedby={descId}
						checked={checked}
						disabled={disabled}
						id={switchId}
						onCheckedChange={onChange}
					/>
				</div>
			</div>
		)

		if (isRemoteLocked && remoteTooltip) {
			return (
				<Tooltip>
					<TooltipTrigger asChild>{control}</TooltipTrigger>
					<TooltipContent>{remoteTooltip}</TooltipContent>
				</Tooltip>
			)
		}

		return control
	},
)
