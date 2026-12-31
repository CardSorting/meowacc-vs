/** [LAYER: UI] */
import "@testing-library/jest-dom"
import { act, fireEvent, render, screen } from "@testing-library/react"
import type { InputHTMLAttributes } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useExtensionState } from "../../../context/ExtensionStateContext"
import ApiOptions from "../ApiOptions"
import { useApiConfigurationHandlers } from "../utils/useApiConfigurationHandlers"

vi.mock("../../../context/ExtensionStateContext", () => ({ useExtensionState: vi.fn() }))
vi.mock("../utils/useApiConfigurationHandlers", () => ({ useApiConfigurationHandlers: vi.fn() }))
vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeTextField: ({ children: _children, ...props }: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}))
vi.mock("../providers/OpenAiCodexProvider", () => ({ OpenAiCodexProvider: () => null }))
vi.mock("../providers/XaiAuthProvider", () => ({ XaiAuthProvider: () => null }))
vi.mock("../providers/OpenRouterProvider", () => ({ OpenRouterProvider: () => null }))
vi.mock("../providers/ClaudeSubscriptionDirectSdkProvider", () => ({ ClaudeSubscriptionDirectSdkProvider: () => null }))
vi.mock("../providers/CloudflareProvider", () => ({ CloudflareProvider: () => null }))

function renderApiOptions(props: Partial<Parameters<typeof ApiOptions>[0]> = {}) {
	return render(
		<TooltipProvider>
			<ApiOptions currentMode="act" showModelOptions {...props} />
		</TooltipProvider>,
	)
}

describe("API provider selection", () => {
	const handleModeFieldChange = vi.fn()

	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(useExtensionState).mockReturnValue({
			apiConfiguration: { actModeApiProvider: "openai-codex" },
			openAiCodexIsAuthenticated: false,
			xaiAuthIsAuthenticated: false,
		} as unknown as ReturnType<typeof useExtensionState>)
		vi.mocked(useApiConfigurationHandlers).mockReturnValue({ handleModeFieldChange } as unknown as ReturnType<
			typeof useApiConfigurationHandlers
		>)
		Element.prototype.scrollIntoView = vi.fn()
	})

	it("displays the saved provider without selecting the first available option", () => {
		renderApiOptions()
		expect(screen.getByRole("combobox")).toHaveValue("OpenAI Codex (ChatGPT subscription)")
		fireEvent.focus(screen.getByRole("combobox"))
		fireEvent.mouseDown(document.body)
		expect(screen.getByRole("combobox")).toHaveValue("OpenAI Codex (ChatGPT subscription)")
		expect(handleModeFieldChange).not.toHaveBeenCalled()
	})

	it("does not expose removed cline-pass, nousResearch, or opencode providers", () => {
		renderApiOptions()
		expect(screen.queryByTestId("provider-card-cline-pass")).not.toBeInTheDocument()
		expect(screen.queryByTestId("provider-card-nousResearch")).not.toBeInTheDocument()
		expect(screen.queryByTestId("provider-card-opencode")).not.toBeInTheDocument()
		expect(screen.getByTestId("provider-card-xai-auth")).toBeInTheDocument()
		fireEvent.focus(screen.getByRole("combobox"))
		expect(screen.queryByTestId("provider-option-cline-pass")).not.toBeInTheDocument()
		expect(screen.queryByTestId("provider-option-nousResearch")).not.toBeInTheDocument()
		expect(screen.queryByTestId("provider-option-opencode")).not.toBeInTheDocument()
		expect(screen.getByTestId("provider-option-xai-auth")).toBeInTheDocument()
	})

	it("shows live provider readiness counts and allows 1-click switching from quick-switch cards", async () => {
		vi.mocked(useExtensionState).mockReturnValue({
			apiConfiguration: {
				actModeApiProvider: "openai-codex",
				openRouterApiKey: "test-or-key",
			},
			openAiCodexIsAuthenticated: true,
			xaiAuthIsAuthenticated: false,
		} as unknown as ReturnType<typeof useExtensionState>)

		renderApiOptions()
		expect(screen.getByTestId("provider-ready-count")).toHaveTextContent("2 of 5 ready")
		expect(screen.getByTestId("provider-card-openai-codex")).toHaveAttribute("aria-checked", "true")
		expect(screen.getByTestId("provider-card-openrouter")).toHaveTextContent("Key set")

		await act(async () => fireEvent.click(screen.getByTestId("provider-card-xai-auth")))
		expect(handleModeFieldChange).toHaveBeenCalledWith(
			{ plan: "planModeApiProvider", act: "actModeApiProvider" },
			"xai-auth",
			"act",
		)
	})

	it("supports enriched fuzzy search by auth method and provider keywords", () => {
		renderApiOptions()
		const input = screen.getByRole("combobox")
		fireEvent.focus(input)
		fireEvent.input(input, { target: { value: "supergrok" } })
		expect(screen.getByTestId("provider-option-xai-auth")).toBeInTheDocument()
		expect(screen.queryByTestId("provider-option-openrouter")).not.toBeInTheDocument()
	})

	it("shows a failed provider save and preserves the current selection", async () => {
		handleModeFieldChange.mockRejectedValueOnce(new Error("Provider could not be saved"))
		renderApiOptions()
		fireEvent.focus(screen.getByRole("combobox"))
		await act(async () => fireEvent.click(screen.getByTestId("provider-option-openrouter")))
		expect(screen.getByRole("alert")).toHaveTextContent("Provider could not be saved")
		expect(screen.getByRole("combobox")).toHaveValue("OpenAI Codex (ChatGPT subscription)")
		expect(screen.getByRole("combobox")).not.toBeDisabled()
	})

	it("does not reuse the previous result index when a search changes", () => {
		renderApiOptions()
		const input = screen.getByRole("combobox")
		fireEvent.focus(input)
		fireEvent.keyDown(input, { key: "ArrowDown" })
		fireEvent.input(input, { target: { value: "Codex" } })
		fireEvent.keyDown(input, { key: "Enter" })
		expect(handleModeFieldChange).not.toHaveBeenCalled()
	})

	it("exposes keyboard navigation (ArrowDown, Home, End, Escape) and reopens cleanly", () => {
		renderApiOptions()
		const input = screen.getByRole("combobox")
		expect(input).toHaveAttribute("aria-expanded", "false")
		fireEvent.focus(input)
		expect(input).toHaveAttribute("aria-expanded", "true")
		expect(input).toHaveAttribute("aria-controls", screen.getByRole("listbox").id)
		fireEvent.keyDown(input, { key: "ArrowDown" })
		const selected = screen.getByRole("option", { selected: true })
		expect(input).toHaveAttribute("aria-activedescendant", selected.id)
		fireEvent.keyDown(input, { key: "End" })
		expect(screen.getByTestId("provider-option-cloudflare")).toHaveAttribute("aria-selected", "true")
		fireEvent.keyDown(input, { key: "Home" })
		expect(screen.getByTestId("provider-option-openrouter")).toHaveAttribute("aria-selected", "true")
		fireEvent.keyDown(input, { key: "Escape" })
		expect(input).toHaveAttribute("aria-expanded", "false")
		fireEvent.keyDown(input, { key: "ArrowDown" })
		expect(input).toHaveAttribute("aria-expanded", "true")
	})

	it("explains when a provider search has no matches", () => {
		renderApiOptions()
		const input = screen.getByRole("combobox")
		fireEvent.focus(input)
		fireEvent.input(input, { target: { value: "no-such-provider-12345" } })
		expect(screen.getByRole("option", { name: "No providers found." })).toHaveAttribute("aria-disabled", "true")
	})

	it.each(["requesty", "together", "fireworks", "openai", "nebius", "cline-pass", "nousResearch", "opencode"])(
		"identifies unavailable saved provider %s and offers 1-click fallback recovery",
		async (provider) => {
			vi.mocked(useExtensionState).mockReturnValue({
				apiConfiguration: { actModeApiProvider: provider },
			} as unknown as ReturnType<typeof useExtensionState>)
			renderApiOptions()
			expect(screen.getByRole("combobox")).toHaveValue(provider)
			expect(screen.getByRole("alert")).toHaveTextContent(`configured provider “${provider}” is unavailable`)
			expect(handleModeFieldChange).not.toHaveBeenCalled()

			await act(async () => fireEvent.click(screen.getByTestId("provider-switch-fallback-btn")))
			expect(handleModeFieldChange).toHaveBeenCalledWith(
				{ plan: "planModeApiProvider", act: "actModeApiProvider" },
				"openrouter",
				"act",
			)
		},
	)

	it("normalizes remote-configured provider aliases and excludes removed providers", () => {
		vi.mocked(useExtensionState).mockReturnValue({
			apiConfiguration: { actModeApiProvider: "xai-auth" },
			remoteConfigSettings: { remoteConfiguredProviders: ["grok-oauth", "nous-research", "cline-pass", "opencode"] },
		} as unknown as ReturnType<typeof useExtensionState>)
		renderApiOptions()
		expect(screen.getByTestId("provider-card-xai-auth")).toBeInTheDocument()
		expect(screen.queryByTestId("provider-card-openrouter")).not.toBeInTheDocument()
		expect(screen.queryByTestId("provider-card-cline-pass")).not.toBeInTheDocument()
		expect(screen.queryByTestId("provider-card-nousResearch")).not.toBeInTheDocument()
		expect(screen.queryByTestId("provider-card-opencode")).not.toBeInTheDocument()
	})
})
