/** [LAYER: UI] */
import { DEFAULT_AUTO_APPROVAL_SETTINGS } from "@shared/AutoApprovalSettings"
import { DEFAULT_BROWSER_SETTINGS } from "@shared/BrowserSettings"
import { DEFAULT_MCP_DISPLAY_MODE } from "@shared/McpDisplayMode"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TooltipProvider } from "@/components/ui/tooltip"
import SettingsView, { SETTINGS_TABS } from "./SettingsView"

const mockState = vi.hoisted(() => ({
	state: {} as Record<string, unknown>,
	update: vi.fn(),
	updateBatch: vi.fn(),
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => mockState.state,
}))

vi.mock("./utils/settingsHandlers", () => ({
	updateSetting: (...args: unknown[]) => mockState.update(...args),
	updateSettingsBatch: (...args: unknown[]) => mockState.updateBatch(...args),
}))

vi.mock("@/services/grpc-client", () => ({
	StateServiceClient: {
		resetState: vi.fn().mockResolvedValue({}),
		updateSettings: vi.fn().mockResolvedValue({}),
		updateTerminalConnectionTimeout: vi.fn().mockResolvedValue({ timeoutMs: 4000 }),
	},
	BrowserServiceClient: {
		getDetectedChromePath: vi.fn().mockResolvedValue({ path: "", isBundled: false }),
		getBrowserConnectionInfo: vi.fn().mockResolvedValue({ isConnected: false, isRemote: false }),
		testBrowserConnection: vi.fn().mockResolvedValue({ success: false, message: "" }),
		discoverBrowser: vi.fn().mockResolvedValue({ success: false, message: "" }),
		relaunchChromeDebugMode: vi.fn().mockResolvedValue({ value: "" }),
	},
	ModelsServiceClient: {
		updateApiConfigurationPartial: vi.fn().mockResolvedValue({}),
	},
	UiServiceClient: {
		openUrl: vi.fn().mockResolvedValue({}),
	},
}))

function renderSettings(targetSection?: string) {
	return render(
		<TooltipProvider>
			<SettingsView onDone={vi.fn()} targetSection={targetSection} />
		</TooltipProvider>,
	)
}

describe("SettingsView QA", () => {
	beforeEach(() => {
		mockState.state = {
			version: "27.0.0",
			environment: "production",
			mode: "act",
			apiConfiguration: { actModeApiProvider: "openrouter", planModeApiProvider: "openrouter" },
			openRouterModels: {},
			planActSeparateModelsSetting: false,
			preferredLanguage: "English",
			mcpDisplayMode: DEFAULT_MCP_DISPLAY_MODE,
			autoApprovalSettings: DEFAULT_AUTO_APPROVAL_SETTINGS,
			browserSettings: DEFAULT_BROWSER_SETTINGS,
			availableTerminalProfiles: [],
			shellIntegrationTimeout: 4000,
			terminalReuseEnabled: true,
			terminalOutputLineLimit: 500,
			defaultTerminalProfile: "default",
			vscodeTerminalExecutionMode: "vscodeTerminal",
			yoloModeToggled: true,
			agentSwarmEnabled: false,
			agentSwarmCriticalCompletionReviewEnabled: false,
			agentSwarmHierarchicalDeferEnabled: false,
			agentSwarmDefaultDeferBoundary: "safe_boundary",
			agentSwarmAutoDeferOnCompletionReview: true,
			agentSwarmMaxInitialCompletionReviews: 1,
			agentSwarmMaxCorrectiveVerificationPasses: 1,
			agentSwarmLegionEnabled: false,
			agentSwarmLegionStrategy: "adaptive",
			agentSwarmLegionMaxSpecialists: 4,
			remoteConfigSettings: {},
			refreshOpenRouterModels: vi.fn(),
		}
		mockState.update.mockReset()
		mockState.updateBatch.mockReset()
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

	it("does not expose removed duplicate, embedding, or telemetry-only tabs", () => {
		renderSettings()
		const tabIds = SETTINGS_TABS.map((tab) => tab.id)
		expect(tabIds).not.toContain("remote-config")
		expect(tabIds).not.toContain("general")
		expect(tabIds).not.toContain("embedding")
		expect(screen.queryByTestId("tab-remote-config")).not.toBeInTheDocument()
		expect(screen.queryByTestId("tab-general")).not.toBeInTheDocument()
		expect(screen.queryByTestId("tab-embedding")).not.toBeInTheDocument()
	})

	it("renders a valid section header for every visible tab and avoids nested buttons", () => {
		const { container } = renderSettings()
		expect(container.querySelector("button button")).toBeNull()

		const visibleTabs = SETTINGS_TABS.filter((tab) => !tab.hidden?.())
		const tabList = screen.getByRole("tablist")
		const contentPane = tabList.nextElementSibling as HTMLElement
		expect(contentPane).not.toBeNull()

		for (const tab of visibleTabs) {
			fireEvent.click(screen.getByTestId(`tab-${tab.id}`))
			expect(contentPane.textContent).toContain(tab.headerText)
		}
	})

	it("routes legacy 'general' deep-link to Preferences and exposes Preferred Language with zero telemetry UI", () => {
		renderSettings("general")
		expect(screen.getByText("Preferred Language")).toBeInTheDocument()
		expect(screen.queryByText(/telemetry/i)).not.toBeInTheDocument()
		expect(screen.queryByText(/anonymous error/i)).not.toBeInTheDocument()

		const filterInput = screen.getByTestId("preferences-search-input")
		fireEvent.change(filterInput, { target: { value: "language" } })
		expect(screen.getByText("Preferred Language")).toBeInTheDocument()
	})

	it("supports Cmd+K unified cross-tab quick jump search", async () => {
		renderSettings()
		const globalSearch = screen.getByTestId("settings-global-search")
		fireEvent.keyDown(window, { key: "k", metaKey: true })
		expect(document.activeElement).toBe(globalSearch)

		fireEvent.change(globalSearch, { target: { value: "chrome" } })
		expect(screen.getByTestId("settings-quick-jump-results")).toHaveTextContent("Browser, Chrome path & viewport")

		fireEvent.keyDown(globalSearch, { key: "Enter" })
		await waitFor(() => {
			expect(screen.getByRole("tabpanel")).toHaveTextContent("Browser Settings")
		})
		expect(globalSearch).toHaveValue("")
	})

	it("dismisses quick-jump combobox on outside click and updates aria-expanded", () => {
		renderSettings()
		const globalSearch = screen.getByTestId("settings-global-search")
		expect(globalSearch).toHaveAttribute("role", "combobox")
		expect(globalSearch).toHaveAttribute("aria-expanded", "false")

		fireEvent.change(globalSearch, { target: { value: "terminal" } })
		expect(globalSearch).toHaveAttribute("aria-expanded", "true")
		expect(screen.getByTestId("settings-quick-jump-results")).toBeInTheDocument()

		fireEvent.mouseDown(document.body)
		expect(globalSearch).toHaveAttribute("aria-expanded", "false")
		expect(screen.queryByTestId("settings-quick-jump-results")).not.toBeInTheDocument()
	})

	it("renders Browser Settings without crashing when browserSettings or viewport is missing", () => {
		mockState.state.browserSettings = { disableToolUse: false }
		renderSettings("browser")
		expect(screen.getByRole("tabpanel")).toHaveTextContent("Browser Settings")

		mockState.state.browserSettings = undefined
		renderSettings("browser")
		expect(screen.getAllByRole("tabpanel")[1]).toHaveTextContent("Browser Settings")
	})

	it("renders About MEOWACC with Classic/Native PR positioning and routes CTAs to meowacc.com", async () => {
		const { UiServiceClient } = await import("@/services/grpc-client")
		const openUrlSpy = vi.mocked(UiServiceClient.openUrl)
		openUrlSpy.mockClear()

		renderSettings("about")
		expect(screen.getByTestId("about-classic-card")).toHaveTextContent("MEOWACC-VS Classic")
		expect(screen.getByTestId("about-native-upsell-card")).toHaveTextContent("Step up to MEOWACC Native")

		fireEvent.click(screen.getByTestId("about-explore-native-btn"))
		expect(openUrlSpy).toHaveBeenCalledWith(expect.objectContaining({ value: "https://meowacc.com/code" }))

		fireEvent.click(screen.getByTestId("about-compare-pricing-btn"))
		expect(openUrlSpy).toHaveBeenCalledWith(expect.objectContaining({ value: "https://meowacc.com/pricing" }))
	})
})
