/** [LAYER: UI] */
import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TooltipProvider } from "@/components/ui/tooltip"
import FeatureSettingsSection from "./FeatureSettingsSection"

const fixture = vi.hoisted(() => ({
	state: {} as Record<string, unknown>,
	update: vi.fn(),
}))
vi.mock("@/context/ExtensionStateContext", () => ({ useExtensionState: () => fixture.state }))
vi.mock("../utils/settingsHandlers", () => ({
	updateSetting: (...args: unknown[]) => fixture.update(...args),
}))

function show() {
	return render(
		<TooltipProvider>
			<FeatureSettingsSection renderSectionHeader={() => null} />
		</TooltipProvider>,
	)
}

describe("compressed preferences settings", () => {
	beforeEach(() => {
		fixture.state = {
			yoloModeToggled: true,
			auditCompletionGateEnabled: false,
			backgroundEditEnabled: false,
			enableCheckpointsSetting: true,
			worktreesEnabled: { user: true, featureFlag: true },
			dietcodeWebToolsEnabled: { user: false, featureFlag: false },
			mcpDisplayMode: "rich",
		}
		fixture.update.mockReset()
		vi.stubGlobal(
			"ResizeObserver",
			class {
				observe() {}
				unobserve() {}
				disconnect() {}
			},
		)
	})
	afterEach(() => vi.unstubAllGlobals())

	it("exposes autonomous execution in the primary group with an accessible switch", () => {
		show()
		const control = screen.getByRole("switch", { name: "Autonomous execution" })
		expect(control).toBeChecked()
		expect(control.closest("#agent-features")).not.toBeNull()
		expect(control).toHaveAccessibleDescription(/without individual approval prompts/)
		fireEvent.click(control)
		expect(fixture.update).toHaveBeenCalledWith("yoloModeToggled", false)
	})

	it("preserves managed policy locks on autonomous execution", () => {
		fixture.state.remoteConfigSettings = { yoloModeToggled: false }
		show()
		const control = screen.getByRole("switch", { name: "Autonomous execution" })
		expect(control).not.toBeChecked()
		expect(control).toBeDisabled()
		fireEvent.click(control)
		expect(fixture.update).not.toHaveBeenCalled()
	})

	it("keeps editor preferences and single strict completion gate while operationalizing dynamic runtime internals", () => {
		show()
		expect(screen.getByRole("switch", { name: "Strict completion gate" })).not.toBeChecked()
		expect(screen.getByRole("switch", { name: "Background Edit" })).not.toBeChecked()
		expect(screen.getByRole("switch", { name: "Checkpoints" })).toBeChecked()
		expect(screen.getByRole("switch", { name: "Worktrees" })).toBeChecked()
		expect(screen.getByTestId("dynamic-engine-note")).toHaveTextContent(/Managed dynamically by HEAV3NS-MICRO/)

		// Feature-roulette internals are no longer exposed as manual switches
		expect(screen.queryByRole("switch", { name: "Direct tool calls" })).not.toBeInTheDocument()
		expect(screen.queryByRole("switch", { name: "Parallel tool execution" })).not.toBeInTheDocument()
		expect(screen.queryByRole("switch", { name: "Agent Swarm auxiliary suite" })).not.toBeInTheDocument()
		expect(screen.queryByRole("switch", { name: "Block only on critical audit findings" })).not.toBeInTheDocument()
	})
})
