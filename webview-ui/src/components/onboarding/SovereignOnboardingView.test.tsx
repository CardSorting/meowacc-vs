/** [LAYER: UI] */
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { AccountServiceClient, RuntimeServiceClient, UiServiceClient } from "@/services/grpc-client"
import { SovereignOnboardingView } from "./SovereignOnboardingView"

describe("SovereignOnboardingView", () => {
	beforeEach(() => {
		vi.restoreAllMocks()
		vi.spyOn(RuntimeServiceClient, "getOnboardingStatus").mockResolvedValue({
			ok: true,
			json: JSON.stringify({
				welcomeViewCompleted: false,
				isNewUser: true,
				telemetryOptIn: false,
				legalAccepted: false,
				activePosture: "accept_edits",
				retiredProviderNotice: "Provider 'bard' is retired. Switch to 'gemini' with a Google Gemini API key.",
				runtimeHealth: { running: true, version: "1.1.12", workspacePath: "/workspace/app" },
				providerReadiness: { ready: false },
			}),
		})
	})

	it("completes 3-step onboarding with Zero-Key Local AI probe, posture, and telemetry opt-in", async () => {
		const completeSpy = vi.spyOn(RuntimeServiceClient, "completeOnboarding").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ welcomeViewCompleted: true, telemetryOptIn: true, legalAccepted: true }),
		})
		const probeSpy = vi.spyOn(RuntimeServiceClient, "discoverProviderModels").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ models: ["qwen2.5-coder:32b", "llama3.3:70b"] }),
		})
		const onComplete = vi.fn()

		render(<SovereignOnboardingView onComplete={onComplete} />)

		await waitFor(() => expect(screen.getByTestId("onboarding-runtime-badge")).toHaveTextContent("Running 1.1.12"))
		expect(screen.getByTestId("onboarding-retired-provider-notice")).toHaveTextContent("bard")
		fireEvent.click(screen.getByTestId("onboarding-next-1"))

		fireEvent.click(screen.getByTestId("onboarding-route-local"))
		fireEvent.click(screen.getByTestId("onboarding-local-probe-btn"))
		await waitFor(() => expect(probeSpy).toHaveBeenCalledTimes(1))
		expect(screen.getByTestId("onboarding-local-chip-llama3.3:70b")).toBeInTheDocument()
		fireEvent.change(screen.getByTestId("onboarding-local-model"), { target: { value: "qwen2.5-coder:32b" } })
		fireEvent.click(screen.getByTestId("onboarding-next-2"))

		fireEvent.click(screen.getByTestId("onboarding-posture-auto_review"))
		fireEvent.click(screen.getByTestId("onboarding-telemetry-checkbox"))
		fireEvent.click(screen.getByTestId("onboarding-terms-checkbox"))
		fireEvent.click(screen.getByTestId("onboarding-privacy-checkbox"))
		fireEvent.click(screen.getByTestId("onboarding-complete-btn"))

		await waitFor(() => expect(completeSpy).toHaveBeenCalledTimes(1))
		const req = completeSpy.mock.calls[0]![0]
		expect(req.provider).toBe("ollama")
		expect(req.model).toBe("qwen2.5-coder:32b")
		expect(req.posture).toBe("auto_review")
		expect(req.acceptTelemetry).toBe(true)
		expect(req.acceptTerms).toBe(true)
		expect(req.acceptPrivacy).toBe(true)
		expect(req.skipped).toBe(false)
		expect(onComplete).toHaveBeenCalledTimes(1)
	})

	it("supports MEOW/ACC sign-in, device flow actions, and skip flow", async () => {
		const meowSpy = vi.spyOn(RuntimeServiceClient, "signInMeowAcc").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ authenticated: true }),
		})
		const completeSpy = vi.spyOn(RuntimeServiceClient, "completeOnboarding").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ welcomeViewCompleted: true }),
		})
		const openUrlSpy = vi.spyOn(UiServiceClient, "openUrl").mockResolvedValue({})
		vi.spyOn(AccountServiceClient, "openAiCodexSignIn").mockResolvedValue({})
		const onComplete = vi.fn()

		render(<SovereignOnboardingView onComplete={onComplete} />)

		fireEvent.click(screen.getByTestId("onboarding-step-2"))
		fireEvent.click(screen.getByTestId("onboarding-route-meowacc"))
		fireEvent.click(screen.getByTestId("onboarding-meowacc-mode-signup"))
		fireEvent.change(screen.getByTestId("onboarding-meowacc-email"), { target: { value: "pilot@meowacc.dev" } })
		fireEvent.change(screen.getByTestId("onboarding-meowacc-password"), { target: { value: "secret" } })
		fireEvent.change(screen.getByTestId("onboarding-meowacc-displayname"), { target: { value: "Pilot" } })
		fireEvent.change(screen.getByTestId("onboarding-meowacc-workspacename"), { target: { value: "Alpha" } })
		fireEvent.change(screen.getByTestId("onboarding-meowacc-tier"), { target: { value: "studio" } })
		fireEvent.click(screen.getByTestId("onboarding-meowacc-terms"))
		fireEvent.click(screen.getByTestId("onboarding-meowacc-privacy"))
		fireEvent.click(screen.getByTestId("onboarding-meowacc-telemetry"))
		fireEvent.click(screen.getByTestId("onboarding-meowacc-signin-btn"))

		await waitFor(() => expect(meowSpy).toHaveBeenCalledTimes(1))
		expect(meowSpy.mock.calls[0]![0].email).toBe("pilot@meowacc.dev")
		expect(meowSpy.mock.calls[0]![0].mode).toBe("signup")
		expect(meowSpy.mock.calls[0]![0].tier).toBe("studio")
		expect(meowSpy.mock.calls[0]![0].acceptTerms).toBe(true)

		const deviceSpy = vi.spyOn(RuntimeServiceClient, "startMeowAccDeviceFlow").mockResolvedValue({
			ok: true,
			json: JSON.stringify({
				userCode: "MEOW-1234",
				verificationUri: "https://meowacc.com/auth/device",
				expiresAtMs: Date.now() + 180_000,
			}),
		})
		const cancelDeviceSpy = vi
			.spyOn(RuntimeServiceClient, "cancelMeowAccDeviceFlow")
			.mockResolvedValue({ ok: true, json: "{}" })
		fireEvent.click(screen.getByTestId("onboarding-meowacc-google-btn"))
		await waitFor(() => expect(deviceSpy).toHaveBeenCalledTimes(1))
		expect(screen.getByTestId("onboarding-device-usercode")).toHaveTextContent("MEOW-1234")
		expect(screen.getByTestId("onboarding-device-countdown")).toBeInTheDocument()

		fireEvent.click(screen.getByTestId("onboarding-device-open-btn"))
		await waitFor(() =>
			expect(openUrlSpy).toHaveBeenCalledWith(expect.objectContaining({ value: "https://meowacc.com/auth/device" })),
		)

		fireEvent.click(screen.getByTestId("onboarding-device-cancel-btn"))
		await waitFor(() => expect(cancelDeviceSpy).toHaveBeenCalledTimes(1))

		fireEvent.click(screen.getByTestId("onboarding-skip-btn"))
		await waitFor(() => expect(completeSpy).toHaveBeenCalledTimes(1))
		expect(completeSpy.mock.calls[0]![0].skipped).toBe(true)
		expect(onComplete).toHaveBeenCalledTimes(1)
	})

	it("supports stepper keyboard navigation, clickable API portal, key visibility toggle, and model quick-picks", async () => {
		const openUrlSpy = vi.spyOn(UiServiceClient, "openUrl").mockResolvedValue({})
		render(<SovereignOnboardingView onComplete={vi.fn()} />)

		await waitFor(() => expect(screen.getByTestId("onboarding-runtime-badge")).toHaveTextContent("Running 1.1.12"))

		const step1Tab = screen.getByTestId("onboarding-step-1")
		expect(step1Tab).toHaveAttribute("aria-current", "step")

		fireEvent.keyDown(step1Tab, { key: "ArrowRight" })
		expect(screen.getByTestId("onboarding-panel-2")).toBeInTheDocument()
		expect(screen.getByTestId("onboarding-step-2")).toHaveAttribute("aria-current", "step")

		// Clickable API key portal link
		fireEvent.click(screen.getByTestId("onboarding-apikey-portal-btn"))
		await waitFor(() =>
			expect(openUrlSpy).toHaveBeenCalledWith(
				expect.objectContaining({ value: "https://console.anthropic.com/settings/keys" }),
			),
		)

		// Show/hide API key toggle
		const keyInput = screen.getByTestId("onboarding-apikey-input")
		expect(keyInput).toHaveAttribute("type", "password")
		fireEvent.click(screen.getByTestId("onboarding-apikey-toggle-visibility"))
		expect(keyInput).toHaveAttribute("type", "text")

		// Quick-pick recommended model chip
		fireEvent.click(screen.getByTestId("onboarding-apikey-chip-claude-sonnet-4-5"))
		expect(screen.getByTestId("onboarding-apikey-model")).toHaveValue("claude-sonnet-4-5")

		// End key jumps to step 3 summary
		fireEvent.keyDown(screen.getByTestId("onboarding-step-2"), { key: "End" })
		expect(screen.getByTestId("onboarding-summary-card")).toHaveTextContent("Anthropic (Claude) · claude-sonnet-4-5")
	})

	it("validates local endpoint URLs, clears stale models on provider switch, and reconciles tier-restricted postures", async () => {
		vi.spyOn(RuntimeServiceClient, "getOnboardingStatus").mockResolvedValue({
			ok: true,
			json: JSON.stringify({
				welcomeViewCompleted: false,
				isNewUser: false,
				activePosture: "full_access",
				runtimeHealth: { running: true, version: "1.2.0", workspacePath: "/workspace/app" },
				providerReadiness: {
					provider: "ollama",
					model: "qwen2.5-coder:14b",
					baseUrl: "http://127.0.0.1:11434",
					localZeroKey: true,
					ready: true,
				},
				meowacc: {
					authenticated: true,
					displayName: "Pilot",
					orgId: "org_1",
					orgName: "Restricted Org",
					effectivePermissions: { allowedPostures: ["ask", "plan"] },
				},
			}),
		})
		const probeSpy = vi.spyOn(RuntimeServiceClient, "discoverProviderModels").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ models: ["qwen2.5-coder:14b"] }),
		})
		const completeSpy = vi.spyOn(RuntimeServiceClient, "completeOnboarding").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ welcomeViewCompleted: true }),
		})

		render(<SovereignOnboardingView onComplete={vi.fn()} />)

		// Returning-user hydration & automatic posture reconciliation
		await waitFor(() => expect(screen.getByTestId("onboarding-jump-review-btn")).toBeInTheDocument())
		expect(screen.getByTestId("onboarding-feedback")).toHaveTextContent('adjusted to "Ask"')

		// Jump to Step 2 and verify hydrated local route + model
		fireEvent.click(screen.getByTestId("onboarding-step-2"))
		expect(screen.getByTestId("onboarding-local-model")).toHaveValue("qwen2.5-coder:14b")

		// Probe discovers models, then switching provider clears stale discovered models
		fireEvent.click(screen.getByTestId("onboarding-local-probe-btn"))
		await waitFor(() => expect(probeSpy).toHaveBeenCalledTimes(1))
		expect(screen.getByTestId("onboarding-local-chip-qwen2.5-coder:14b")).toBeInTheDocument()

		fireEvent.change(screen.getByTestId("onboarding-local-provider"), { target: { value: "lmstudio" } })
		expect(screen.queryByTestId("onboarding-local-chip-qwen2.5-coder:14b")).not.toBeInTheDocument()
		expect(screen.getByTestId("onboarding-local-url")).toHaveValue("http://127.0.0.1:1234/v1")

		// Invalid endpoint blocks Next and displays alert
		fireEvent.change(screen.getByTestId("onboarding-local-url"), { target: { value: "ftp://invalid-host" } })
		expect(screen.getByTestId("onboarding-local-url-error")).toHaveTextContent("http:// or https://")
		expect(screen.getByTestId("onboarding-next-2")).toBeDisabled()

		// Fix URL and verify reconciled posture is sent on completion
		fireEvent.change(screen.getByTestId("onboarding-local-url"), { target: { value: "http://127.0.0.1:1234/v1" } })
		fireEvent.click(screen.getByTestId("onboarding-next-2"))
		expect(screen.getByTestId("onboarding-posture-full_access")).toBeDisabled()
		expect(screen.getByTestId("onboarding-posture-ask")).toHaveAttribute("aria-checked", "true")

		fireEvent.click(screen.getByTestId("onboarding-complete-btn"))
		await waitFor(() => expect(completeSpy).toHaveBeenCalledTimes(1))
		expect(completeSpy.mock.calls[0]![0].posture).toBe("ask")
	})

	it("surfaces errors when workspace switching or entitlement sync fails", async () => {
		vi.spyOn(RuntimeServiceClient, "getOnboardingStatus").mockResolvedValue({
			ok: true,
			json: JSON.stringify({
				runtimeHealth: { running: true, version: "1.2.0" },
				meowacc: {
					authenticated: true,
					displayName: "Pilot",
					orgId: "org_1",
					workspaces: [
						{ orgId: "org_1", name: "Primary", tier: "solo", active: true },
						{ orgId: "org_2", name: "Studio", tier: "studio", active: false },
					],
				},
			}),
		})
		vi.spyOn(RuntimeServiceClient, "switchMeowAccWorkspace").mockResolvedValue({
			ok: false,
			json: "{}",
			error: "Workspace seat inactive",
		})

		render(<SovereignOnboardingView onComplete={vi.fn()} />)
		fireEvent.click(screen.getByTestId("onboarding-step-2"))
		fireEvent.click(screen.getByTestId("onboarding-route-meowacc"))

		await waitFor(() => expect(screen.getByTestId("onboarding-meowacc-workspace-select")).toBeInTheDocument())
		fireEvent.change(screen.getByTestId("onboarding-meowacc-workspace-select"), { target: { value: "org_2" } })

		await waitFor(() => expect(screen.getByTestId("onboarding-feedback")).toHaveTextContent("Workspace seat inactive"))
		expect(screen.getByTestId("onboarding-feedback")).toHaveAttribute("data-tone", "error")
	})
})
