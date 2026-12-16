/** [LAYER: UI] */
import { X } from "lucide-react"
import { useEffect, useState } from "react"
import { SovereignAutomationTab } from "./SovereignAutomationTab"
import { SovereignCheckpointsTab } from "./SovereignCheckpointsTab"
import { SovereignGitTab } from "./SovereignGitTab"
import { SovereignJoyTab } from "./SovereignJoyTab"
import { SovereignMemoryTab } from "./SovereignMemoryTab"
import { SovereignOverviewTab } from "./SovereignOverviewTab"
import { SovereignProjectTab } from "./SovereignProjectTab"
import { SovereignSideQueryTab } from "./SovereignSideQueryTab"
import { SovereignSwarmTab } from "./SovereignSwarmTab"
import { SovereignTelemetryTab } from "./SovereignTelemetryTab"
import { SovereignWalkthroughTab } from "./SovereignWalkthroughTab"
import type { SovereignStudioTab } from "./types"

const TABS: Array<{ id: SovereignStudioTab; label: string }> = [
	{ id: "overview", label: "Overview" },
	{ id: "walkthrough", label: "Walkthrough" },
	{ id: "telemetry", label: "Telemetry" },
	{ id: "joy", label: "MEOW-JOY" },
	{ id: "automation", label: "Automation" },
	{ id: "checkpoints", label: "REWIND" },
	{ id: "memory", label: "Memory" },
	{ id: "swarm", label: "Swarm" },
	{ id: "project", label: "Project" },
	{ id: "git", label: "Git" },
	{ id: "sidequery", label: "Side Query" },
]

interface SovereignStudioPanelProps {
	initialTab?: SovereignStudioTab
	onClose: () => void
}

export const SovereignStudioPanel = ({ initialTab = "overview", onClose }: SovereignStudioPanelProps) => {
	const [activeTab, setActiveTab] = useState<SovereignStudioTab>(initialTab)

	useEffect(() => {
		setActiveTab(initialTab)
	}, [initialTab])

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				onClose()
			}
		}
		window.addEventListener("keydown", onKeyDown)
		return () => window.removeEventListener("keydown", onKeyDown)
	}, [onClose])

	return (
		<div className="flex flex-col flex-1 min-h-0 bg-background" data-testid="sovereign-studio-panel">
			<div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-border/30">
				<div className="flex items-center gap-1 overflow-x-auto">
					{TABS.map((tab) => (
						<button
							className={`rounded px-2 py-1 text-[11px] border-0 cursor-pointer whitespace-nowrap ${
								activeTab === tab.id
									? "bg-accent text-foreground font-medium"
									: "bg-transparent text-muted-foreground hover:text-foreground hover:bg-accent/20"
							}`}
							data-testid={`studio-tab-${tab.id}`}
							key={tab.id}
							onClick={() => setActiveTab(tab.id)}
							type="button">
							{tab.label}
						</button>
					))}
				</div>
				<button
					aria-label="Close Sovereign Studio"
					className="rounded p-1 bg-transparent border-0 text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer"
					data-testid="studio-close-btn"
					onClick={onClose}
					type="button">
					<X className="size-3.5" />
				</button>
			</div>

			<div className="flex-1 overflow-y-auto p-3">
				{activeTab === "overview" && <SovereignOverviewTab />}
				{activeTab === "walkthrough" && <SovereignWalkthroughTab />}
				{activeTab === "telemetry" && <SovereignTelemetryTab />}
				{activeTab === "joy" && <SovereignJoyTab />}
				{activeTab === "automation" && <SovereignAutomationTab />}
				{activeTab === "checkpoints" && <SovereignCheckpointsTab />}
				{activeTab === "memory" && <SovereignMemoryTab />}
				{activeTab === "swarm" && <SovereignSwarmTab />}
				{activeTab === "project" && <SovereignProjectTab />}
				{activeTab === "git" && <SovereignGitTab />}
				{activeTab === "sidequery" && <SovereignSideQueryTab />}
			</div>
		</div>
	)
}
