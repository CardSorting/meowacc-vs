/** [LAYER: UI] */
import type { Environment } from "@shared/config-types"
import { ArrowLeft } from "lucide-react"
import type React from "react"
import { Button } from "@/components/ui/button"
import { getEnvironmentColor } from "@/utils/environmentColors"

const ENV_DISPLAY_NAMES: Record<Environment, string> = {
	production: "Production",
	staging: "Staging",
	local: "Local",
	selfHosted: "Self-hosted",
}

type ViewHeaderProps = {
	title: string
	onDone: () => void
	showEnvironmentSuffix?: boolean
	environment?: Environment
	actions?: React.ReactNode
}

/**
 * Standard back-navigation header for overlay views (Settings, MCP, Account, Worktrees).
 * Uses a back arrow with Escape shortcut hint — familiar from desktop and mobile apps.
 */
const ViewHeader = ({ title, onDone, showEnvironmentSuffix, environment, actions }: ViewHeaderProps) => {
	const showSubtext = showEnvironmentSuffix && environment && environment !== "production"
	const capitalizedEnv = environment ? ENV_DISPLAY_NAMES[environment] : ""
	const titleColor = getEnvironmentColor(environment)

	return (
		<header className="flex items-center gap-1.5 py-1.5 px-2 mb-2 border-b border-border/30 shrink-0">
			<Button
				aria-label="Back to chat"
				className="h-7 w-7 shrink-0 rounded-md"
				onClick={onDone}
				size="icon"
				title="Back to chat (Esc)"
				variant="ghost">
				<ArrowLeft aria-hidden className="size-4" />
			</Button>
			<div className="flex-1 min-w-0">
				<h1 className="m-0 text-sm font-medium truncate" style={{ color: titleColor }}>
					{title}
				</h1>
				{showSubtext && <p className="m-0 text-xs text-muted-foreground truncate">{capitalizedEnv} environment</p>}
			</div>
			{actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
		</header>
	)
}

export default ViewHeader
