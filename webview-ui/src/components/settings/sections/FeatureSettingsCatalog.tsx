/** [LAYER: UI] */
import type { UpdateSettingsRequest } from "@shared/proto/dietcode/state"
import { memo, type ReactNode, useId } from "react"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { VscIcon } from "@/components/ui/vsc-icon"

// Reusable checkbox component for feature settings
interface FeatureCheckboxProps {
	checked: boolean | undefined
	onChange: (checked: boolean) => void
	label: string
	description: ReactNode
	disabled?: boolean
	isRemoteLocked?: boolean
	remoteTooltip?: string
	isVisible?: boolean
	badgeText?: string
}

// Interface for feature toggle configuration
export interface FeatureToggle {
	id: string
	label: string
	description: ReactNode
	settingKey: keyof UpdateSettingsRequest
	stateKey: string
	/** Optional search keywords to improve discoverability */
	keywords?: string[]
	/** If set, the setting value is nested with this key (e.g., "enabled" -> { enabled: checked }) */
	nestedKey?: string
}

export const agentFeatures: FeatureToggle[] = [
	{
		id: "yolo",
		label: "Autonomous execution",
		description:
			"Run tools, edit files, and execute commands without individual approval prompts. Stop at any time. Workspace and organization policies still apply.",
		stateKey: "yoloModeToggled",
		settingKey: "yoloModeToggled",
		keywords: ["yolo", "auto", "approval", "autonomous"],
	},
	{
		id: "native-tool-call",
		label: "Direct tool calls",
		description: "Use built-in tool calling when your model supports it.",
		stateKey: "nativeToolCallSetting",
		settingKey: "nativeToolCallEnabled",
		keywords: ["native", "tool", "function calling"],
	},
	{
		id: "parallel-tool-calling",
		label: "Parallel tool execution",
		description: "Run independent tools together; wait for results when one step depends on another.",
		stateKey: "enableParallelToolCalling",
		settingKey: "enableParallelToolCalling",
		keywords: ["parallel", "concurrent", "batch"],
	},
	{
		id: "strict-plan-mode",
		label: "Planning stays read-only",
		description: "During the automatic planning phase, LUMI won't edit files until it begins implementation.",
		stateKey: "strictPlanModeEnabled",
		settingKey: "strictPlanModeEnabled",
		keywords: ["plan", "read-only", "strict"],
	},
	{
		id: "auto-compact",
		label: "Shorten long chats",
		description: "Automatically tidy up when the conversation gets very long.",
		stateKey: "useAutoCondense",
		settingKey: "useAutoCondense",
		keywords: ["condense", "compact", "context", "memory"],
	},
]

export const editorFeatures: FeatureToggle[] = [
	{
		id: "background-edit",
		label: "Background Edit",
		description: "Allow edits without stealing editor focus",
		stateKey: "backgroundEditEnabled",
		settingKey: "backgroundEditEnabled",
		keywords: ["background", "focus", "editor"],
	},
	{
		id: "checkpoints",
		label: "Checkpoints",
		description: "Save progress at key points for easy rollback",
		stateKey: "enableCheckpointsSetting",
		settingKey: "enableCheckpointsSetting",
		keywords: ["checkpoint", "rollback", "restore", "snapshot"],
	},
	{
		id: "dietcode-web-tools",
		label: "Browse the web",
		description: "Let LUMI search the web and open pages when you need outside info.",
		stateKey: "dietcodeWebToolsEnabled",
		settingKey: "dietcodeWebToolsEnabled",
		keywords: ["web", "search", "fetch", "browser"],
	},
	{
		id: "worktrees",
		label: "Worktrees",
		description: "Run a few LUMI tasks side by side with git worktrees.",
		stateKey: "worktreesEnabled",
		settingKey: "worktreesEnabled",
		keywords: ["git", "worktree", "parallel", "branch"],
	},
]

export const experimentalFeatures: FeatureToggle[] = [
	{
		id: "double-check-completion",
		label: "Double-check my work",
		description: "Before saying we're done, LUMI takes a second look at what you originally asked for.",
		stateKey: "doubleCheckCompletionEnabled",
		settingKey: "doubleCheckCompletionEnabled",
		keywords: ["double check", "verify", "completion"],
	},
	{
		id: "audit-completion-gate",
		label: "Require a completion audit",
		description: "Block completion when the audit fails. Off by default; enable for tasks that need a formal review.",
		stateKey: "auditCompletionGateEnabled",
		settingKey: "auditCompletionGateEnabled",
		keywords: ["audit", "gate", "score", "completion"],
	},
	{
		id: "audit-gate-critical-only",
		label: "Block only on critical audit findings",
		description: "Smaller warnings stay as gentle notes — only big problems block finishing.",
		stateKey: "auditCompletionGateCriticalOnly",
		settingKey: "auditCompletionGateCriticalOnly",
		keywords: ["critical", "blocker", "warnings"],
	},
	{
		id: "audit-advisory-escalation",
		label: "Escalate unresolved audit findings",
		description: "When completion audits are enabled, treat unresolved findings as blockers.",
		stateKey: "auditAdvisoryEscalationEnabled",
		settingKey: "auditAdvisoryEscalationEnabled",
		keywords: ["escalate", "advisory", "unresolved"],
	},
	{
		id: "audit-plan-regression-gate",
		label: "Require the planning audit score",
		description: "When completion audits are enabled, block if the score falls below the planning baseline.",
		stateKey: "auditPlanRegressionGateEnabled",
		settingKey: "auditPlanRegressionGateEnabled",
		keywords: ["planning", "baseline", "regression"],
	},
	{
		id: "audit-tool-output-advisory",
		label: "Review command output",
		description: "Glance at test or build output and suggest fixes when something looks wrong.",
		stateKey: "auditToolOutputAdvisoryEnabled",
		settingKey: "auditToolOutputAdvisoryEnabled",
		keywords: ["command", "terminal", "output", "advisory"],
	},
]

export const AGENT_SWARM_SEARCH_TERMS = [
	"agent swarm",
	"agentswarm",
	"auxiliary",
	"critical completion review",
	"adversarial review",
	"hierarchical defer",
	"defer",
	"resume",
	"suspension barrier",
	"safe_boundary",
	"before_turn",
	"immediate",
	"remediate",
	"coordinator",
	"legion",
	"specialist",
	"delegation",
	"formation",
	"tactical_strike",
	"balanced_squad",
	"full_legion",
	"verification_heavy",
	"centurion",
	"vanguard",
	"aegis",
	"sentinel",
]

export const DEFER_BOUNDARY_OPTIONS: Array<{
	value: "safe_boundary" | "before_turn" | "immediate"
	label: string
	summary: string
}> = [
	{
		value: "safe_boundary",
		label: "Safe tool boundary (Recommended)",
		summary: "Finishes any running non-idempotent tool call and checkpoints cleanly before suspending.",
	},
	{
		value: "before_turn",
		label: "Before next reasoning turn",
		summary: "Completes the current reasoning/tool round and suspends at the start of the next turn.",
	},
	{
		value: "immediate",
		label: "Immediate safe point",
		summary: "Yields immediately when the active operation is read-only/idempotent; otherwise waits for atomic completion.",
	},
]

export const LEGION_STRATEGY_OPTIONS: Array<{
	value: "adaptive" | "tactical_strike" | "balanced_squad" | "full_legion" | "verification_heavy"
	label: string
	summary: string
}> = [
	{
		value: "adaptive",
		label: "Adaptive Classification (Recommended)",
		summary:
			"Dynamically scales from a 1-agent tactical strike to a multi-specialist squad based on task intent, target files, and complexity.",
	},
	{
		value: "tactical_strike",
		label: "Tactical Strike (Single Best Specialist)",
		summary:
			"Routes the delegation to the single highest-scoring specialist agent with zero multi-stream coordination overhead.",
	},
	{
		value: "balanced_squad",
		label: "Balanced Squad (2–3 Specialists)",
		summary:
			"Pairs primary implementation/architecture specialists with domain peers and partitions target files to prevent collisions.",
	},
	{
		value: "verification_heavy",
		label: "Verification-Heavy Formation",
		summary:
			"Pairs implementation/hardening specialists with an Adversarial QA Verifier (SENTINEL-QA) for strict regression coverage.",
	},
	{
		value: "full_legion",
		label: "Full Legion Formation (Multi-Stage)",
		summary: "Deploys Lead Recon/Architect -> Parallel Implementation/UX/Hardening -> Sequential QA Verification.",
	},
]

type LegionStageId = "lead" | "parallel" | "verify"

/** Mirrors the backend execution DAG: leadAndRecon -> parallelExecution -> verificationAndHardening. */
export const LEGION_STAGES: Array<{ id: LegionStageId; label: string; summary: string }> = [
	{ id: "lead", label: "1 · Lead & Recon", summary: "Architect / Forensics map the work first and hand context downstream." },
	{
		id: "parallel",
		label: "2 · Parallel Execution",
		summary: "Implementers, UX, hardeners and data stewards work side by side.",
	},
	{ id: "verify", label: "3 · Verification", summary: "QA verifies only after every earlier stage has completed." },
]

export const LEGION_SPECIALIST_ARCHETYPES: Array<{
	codename: string
	title: string
	role: string
	focus: string
	stage: LegionStageId
}> = [
	{
		codename: "CENTURION-ARCH",
		title: "Architect",
		role: "legion_architect",
		focus: "Contracts, protos & layer boundaries",
		stage: "lead",
	},
	{
		codename: "ORACLE-RECON",
		title: "Forensics Recon",
		role: "legion_researcher",
		focus: "Deep codebase tracing & blast radius",
		stage: "lead",
	},
	{
		codename: "VANGUARD-IMPL",
		title: "Implementer",
		role: "legion_implementer",
		focus: "Core runtime & service execution",
		stage: "parallel",
	},
	{
		codename: "AESTHETE-UX",
		title: "UX & Ergonomics",
		role: "legion_ux_ergonomics",
		focus: "Webview React UI, presets & a11y",
		stage: "parallel",
	},
	{
		codename: "AEGIS-HARDEN",
		title: "Hardener",
		role: "legion_hardener",
		focus: "Concurrency locks, security & edge cases",
		stage: "parallel",
	},
	{
		codename: "KEEPER-STATE",
		title: "Data Steward",
		role: "legion_data_steward",
		focus: "SQLite pool, checkpoints & state-keys",
		stage: "parallel",
	},
	{
		codename: "SENTINEL-QA",
		title: "QA Verifier",
		role: "legion_verifier",
		focus: "Unit/integration suites & defect proofs",
		stage: "verify",
	},
]

export const FeatureRow = memo(
	({
		checked = false,
		onChange,
		label,
		description,
		disabled,
		isRemoteLocked,
		isVisible = true,
		remoteTooltip,
		badgeText,
	}: FeatureCheckboxProps) => {
		const id = useId()
		if (!isVisible) {
			return null
		}

		const checkbox = (
			<div className="flex items-center justify-between gap-3 w-full">
				<div className="flex items-center gap-2 min-w-0">
					<Label className="cursor-pointer" htmlFor={id}>
						{label}
					</Label>
					{badgeText && (
						<Badge className="text-[10px] px-1.5 py-0 h-4 shrink-0" variant="outline">
							{badgeText}
						</Badge>
					)}
				</div>
				<div className="flex shrink-0 items-center gap-2">
					<Switch
						aria-describedby={`${id}-description`}
						checked={checked}
						className="shrink-0"
						disabled={disabled || isRemoteLocked}
						id={id}
						onCheckedChange={onChange}
						size="lg"
					/>
					{isRemoteLocked && <VscIcon className="text-description text-sm" name="lock" />}
				</div>
			</div>
		)

		return (
			<div className="flex flex-col items-start justify-between gap-2 py-3 w-full">
				<div className="space-y-0.5 flex-1 w-full">
					{isRemoteLocked ? (
						<Tooltip>
							<TooltipTrigger asChild>{checkbox}</TooltipTrigger>
							<TooltipContent className="max-w-xs" side="top">
								{remoteTooltip}
							</TooltipContent>
						</Tooltip>
					) : (
						checkbox
					)}
				</div>
				<div className="text-xs text-description" id={`${id}-description`}>
					{description}
				</div>
			</div>
		)
	},
)
