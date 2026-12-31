// [LAYER: PLUMBING]
import * as os from "node:os"
import { name, version } from "../../package.json"

export function detectOsFamily(): string {
	const p = os.platform()
	if (p === "darwin") return "macos"
	if (p === "win32") return "windows"
	return p
}

export function detectArch(): string {
	const a = os.arch()
	if (a === "x64") return "x86_64"
	return a
}

const prefix = "meowacc"

/**
 * Central registry for extension identifiers, commands, and view IDs.
 * Keep in sync with `contributes` in `package.json`.
 */
export const ExtensionRegistryInfo = {
	name,
	version,
	views: {
		Sidebar: `${prefix}.SidebarProvider`,
	},
	commands: {
		OpenSidebar: `${prefix}.openSidebar`,
		PlusButtonClicked: `${prefix}.plusButtonClicked`,
		HistoryButtonClicked: `${prefix}.historyButtonClicked`,
		McpButtonClicked: `${prefix}.mcpButtonClicked`,
		WorktreesButtonClicked: `${prefix}.worktreesButtonClicked`,
		AccountButtonClicked: `${prefix}.accountButtonClicked`,
		SettingsButtonClicked: `${prefix}.settingsButtonClicked`,
		AddToChat: `${prefix}.addToChat`,
		ResetState: `${prefix}.resetState`,
		CyclePosture: `${prefix}.cyclePosture`,
		UndoLastTurn: `${prefix}.undoLastTurn`,
		RunSpiderCheck: `${prefix}.runSpiderCheck`,
		RunDoctor: `${prefix}.runDoctor`,
		RunHygieneSweep: `${prefix}.runHygieneSweep`,
		InspectContext: `${prefix}.inspectContext`,
		SideQuery: `${prefix}.sideQuery`,
		StartProject: `${prefix}.startProject`,
		StopProject: `${prefix}.stopProject`,
		ShowTurnReceipts: `${prefix}.showTurnReceipts`,
		SignInMeowAcc: `${prefix}.signInMeowAcc`,
		RestartRuntime: `${prefix}.restartRuntime`,
		OpenStudio: `${prefix}.openStudio`,
		SwitchProfile: `${prefix}.switchProfile`,
		ManageCheckpoints: `${prefix}.manageCheckpoints`,
		RunSwarmFormation: `${prefix}.runSwarmFormation`,
		RunCiGate: `${prefix}.runCiGate`,
		GenerateCommitMessage: `${prefix}.generateCommitMessage`,
		OpenOnboarding: `${prefix}.openOnboarding`,
		ShowTelemetry: `${prefix}.showTelemetry`,
		JoyCheckWorkspace: `${prefix}.joyCheckWorkspace`,
		JoyHealWorkspace: `${prefix}.joyHealWorkspace`,
		JoyTrustScan: `${prefix}.joyTrustScan`,
		JoyExplainCode: `${prefix}.joyExplainCode`,
		JoyInitWorkspace: `${prefix}.joyInitWorkspace`,
		ShowJoyStudio: `${prefix}.showJoyStudio`,
		OpenAutomationStudio: `${prefix}.openAutomationStudio`,
		RunFlightTest: `${prefix}.runFlightTest`,
		ForgeSkill: `${prefix}.forgeSkill`,
		InspectRuntimeState: `${prefix}.inspectRuntimeState`,
		RepairProject: `${prefix}.repairProject`,
		PublishGitHub: `${prefix}.publishGitHub`,
	},
	/** Allowlist of VS Code commands that the webview is permitted to trigger via `execute_command`. */
	webviewExecutableCommands: new Set<string>([
		`${prefix}.resetState`,
		`${prefix}.openSidebar`,
		`${prefix}.cyclePosture`,
		`${prefix}.undoLastTurn`,
		`${prefix}.runSpiderCheck`,
		`${prefix}.runDoctor`,
		`${prefix}.showTurnReceipts`,
		`${prefix}.restartRuntime`,
		`${prefix}.openStudio`,
		`${prefix}.runCiGate`,
		`${prefix}.generateCommitMessage`,
		`${prefix}.openOnboarding`,
		`${prefix}.showTelemetry`,
		`${prefix}.joyCheckWorkspace`,
		`${prefix}.joyHealWorkspace`,
		`${prefix}.joyTrustScan`,
		`${prefix}.joyExplainCode`,
		`${prefix}.joyInitWorkspace`,
		`${prefix}.showJoyStudio`,
		`${prefix}.openAutomationStudio`,
		`${prefix}.runFlightTest`,
		`${prefix}.forgeSkill`,
		`${prefix}.inspectRuntimeState`,
		`${prefix}.repairProject`,
		`${prefix}.publishGitHub`,
	]),
} as const
