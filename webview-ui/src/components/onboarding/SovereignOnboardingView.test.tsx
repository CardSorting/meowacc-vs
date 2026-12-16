/** [LAYER: UI] */
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { AccountServiceClient, RuntimeServiceClient } from "@/services/grpc-client"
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

	it("supports MEOW/ACC sign-in and skip flow", async () => {
		const meowSpy = vi.spyOn(RuntimeServiceClient, "signInMeowAcc").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ authenticated: true }),
		})
		const completeSpy = vi.spyOn(RuntimeServiceClient, "completeOnboarding").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ welcomeViewCompleted: true }),
		})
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
			json: JSON.stringify({ userCode: "MEOW-1234", verificationUri: "https://meowacc.com/auth/device" }),
		})
		const cancelDeviceSpy = vi
			.spyOn(RuntimeServiceClient, "cancelMeowAccDeviceFlow")
			.mockResolvedValue({ ok: true, json: "{}" })
		fireEvent.click(screen.getByTestId("onboarding-meowacc-google-btn"))
		await waitFor(() => expect(deviceSpy).toHaveBeenCalledTimes(1))
		expect(screen.getByTestId("onboarding-device-usercode")).toHaveTextContent("MEOW-1234")
		fireEvent.click(screen.getByTestId("onboarding-device-cancel-btn"))
		await waitFor(() => expect(cancelDeviceSpy).toHaveBeenCalledTimes(1))

		fireEvent.click(screen.getByTestId("onboarding-skip-btn"))
		await waitFor(() => expect(completeSpy).toHaveBeenCalledTimes(1))
		expect(completeSpy.mock.calls[0]![0].skipped).toBe(true)
		expect(onComplete).toHaveBeenCalledTimes(1)
	})
})
