/** [LAYER: UI] */
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import {
	DiscoverModelsRequest,
	MeowAccDeviceStartRequest,
	MeowAccSignInRequest,
	OnboardingCompleteRequest,
} from "@shared/proto/dietcode/runtime"
import { CheckCircle2, RefreshCw, Sparkles, XCircle } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { safeParseRuntimeJson } from "@/components/sovereign/types"
import { useMountedRef } from "@/components/sovereign/useMountedRef"
import { Button } from "@/components/ui/button"
import { AccountServiceClient, RuntimeServiceClient } from "@/services/grpc-client"

import {
	type DeviceFlowView,
	type IntelligenceRoute,
	type MeowAccStatusView,
	OnboardingStepIntelligence,
	type OnboardingStatusPayload,
	type OnboardingStep,
	POSTURE_OPTIONS,
} from "./OnboardingStepIntelligence"

interface SovereignOnboardingViewProps {
	onComplete: () => void
}

export const SovereignOnboardingView = ({ onComplete }: SovereignOnboardingViewProps) => {
	const mountedRef = useMountedRef()
	const [step, setStep] = useState<OnboardingStep>(1)
	const [status, setStatus] = useState<OnboardingStatusPayload>({})
	const [route, setRoute] = useState<IntelligenceRoute>("apikey")

	// Route 1: API Key
	const [apiProvider, setApiProvider] = useState("anthropic")
	const [apiKey, setApiKey] = useState("")
	const [apiModel, setApiModel] = useState("")

	// Route 2: Codex OAuth
	const [codexConnected, setCodexConnected] = useState(false)

	// Route 3: Zero-key Local AI
	const [localProvider, setLocalProvider] = useState("ollama")
	const [localBaseUrl, setLocalBaseUrl] = useState("http://127.0.0.1:11434")
	const [localModel, setLocalModel] = useState("")
	const [discoveredLocalModels, setDiscoveredLocalModels] = useState<string[]>([])
	const [probingLocal, setProbingLocal] = useState(false)

	// Route 4: MEOW/ACC Cloud
	const [meowMode, setMeowMode] = useState<"login" | "signup">("login")
	const [meowEmail, setMeowEmail] = useState("")
	const [meowPassword, setMeowPassword] = useState("")
	const [meowDisplayName, setMeowDisplayName] = useState("")
	const [meowWorkspaceName, setMeowWorkspaceName] = useState("")
	const [meowTier, setMeowTier] = useState("solo")
	const [meowEndpoint, setMeowEndpoint] = useState("")
	const [meowStatus, setMeowStatus] = useState<MeowAccStatusView | null>(null)
	const [deviceFlow, setDeviceFlow] = useState<DeviceFlowView | null>(null)

	// Step 3: Posture & Legal/Telemetry Consent
	const [posture, setPosture] = useState("accept_edits")
	const [acceptTerms, setAcceptTerms] = useState(false)
	const [acceptPrivacy, setAcceptPrivacy] = useState(false)
	const [acceptTelemetry, setAcceptTelemetry] = useState(false)

	const [busy, setBusy] = useState(false)
	const [feedback, setFeedback] = useState<string | null>(null)

	const loadStatus = useCallback(async () => {
		try {
			const res = await RuntimeServiceClient.getOnboardingStatus(EmptyRequest.create({}))
			if (!mountedRef.current) return
			const parsed = safeParseRuntimeJson<OnboardingStatusPayload>(res, {})
			setStatus(parsed)
			if (parsed.activePosture) setPosture(parsed.activePosture)
			if (parsed.telemetryOptIn !== undefined) setAcceptTelemetry(Boolean(parsed.telemetryOptIn))
			if (parsed.legalAccepted) {
				setAcceptTerms(true)
				setAcceptPrivacy(true)
			}
			if (parsed.providerReadiness?.codexAuthenticated) setCodexConnected(true)
			if (parsed.meowacc) setMeowStatus(parsed.meowacc)
			if (parsed.deviceFlow?.status === "waiting") setDeviceFlow(parsed.deviceFlow)
			if (parsed.providerReadiness?.localZeroKey && parsed.providerReadiness.provider) {
				setRoute("local")
				setLocalProvider(parsed.providerReadiness.provider)
			}
		} catch {
			// Defensive in isolated test harnesses
		}
	}, [mountedRef])

	useEffect(() => {
		void loadStatus()
		const client = RuntimeServiceClient as unknown as {
			subscribeToRuntimeEvents?: (
				req: EmptyRequest,
				callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
			) => () => void
		}
		if (typeof client?.subscribeToRuntimeEvents !== "function") return
		return client.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => {
				if (!mountedRef.current) return
				if (ev.eventType === "meowacc.changed") {
					try {
						const next = JSON.parse(ev.payloadJson) as MeowAccStatusView
						setMeowStatus(next)
						if (next.telemetryOptIn !== undefined) setAcceptTelemetry(Boolean(next.telemetryOptIn))
						if (next.legalAccepted) {
							setAcceptTerms(true)
							setAcceptPrivacy(true)
						}
					} catch {
						// ignore
					}
				} else if (ev.eventType === "meowacc.device") {
					try {
						const nextFlow = JSON.parse(ev.payloadJson) as DeviceFlowView
						if (nextFlow.status === "waiting") {
							setDeviceFlow(nextFlow)
						} else {
							setDeviceFlow(null)
							if (nextFlow.status === "approved") {
								setFeedback("MEOW/ACC browser authorization approved.")
							} else if (nextFlow.status === "expired") {
								setFeedback("Device authorization code expired. Try again.")
							}
						}
					} catch {
						// ignore
					}
				}
			},
			onError: () => {},
		})
	}, [loadStatus, mountedRef])

	const handleCodexSignIn = useCallback(async () => {
		setBusy(true)
		setFeedback(null)
		try {
			await AccountServiceClient.openAiCodexSignIn(EmptyRequest.create({}))
			if (mountedRef.current) {
				setCodexConnected(true)
				setFeedback("ChatGPT / Codex OAuth connected.")
			}
		} catch (err) {
			if (mountedRef.current) {
				setFeedback(err instanceof Error ? err.message : "Codex OAuth failed.")
			}
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [mountedRef])

	const handleMeowAccSignIn = useCallback(async () => {
		if (!acceptTerms || !acceptPrivacy || !acceptTelemetry) {
			setFeedback("Accept Terms of Service, Privacy Policy, and Structural Telemetry Agreement to continue.")
			return
		}
		setBusy(true)
		setFeedback(null)
		try {
			const res = await RuntimeServiceClient.signInMeowAcc(
				MeowAccSignInRequest.create({
					mode: meowMode,
					email: meowEmail.trim() || undefined,
					password: meowPassword || undefined,
					displayName: meowMode === "signup" ? meowDisplayName.trim() || undefined : undefined,
					workspaceName: meowMode === "signup" ? meowWorkspaceName.trim() || undefined : undefined,
					tier: meowMode === "signup" ? meowTier : undefined,
					endpoint: meowEndpoint.trim() || undefined,
					acceptTerms,
					acceptPrivacy,
					acceptTelemetry,
				}),
			)
			if (!mountedRef.current) return
			if (res.ok) {
				const parsed = safeParseRuntimeJson<MeowAccStatusView>(res, { authenticated: true })
				setMeowStatus(parsed)
				setFeedback("MEOW/ACC Cloud synced with workspace permissions & consent.")
			} else {
				setFeedback(res.error || "MEOW/ACC sign-in failed.")
			}
		} catch (err) {
			if (mountedRef.current) {
				setFeedback(err instanceof Error ? err.message : "MEOW/ACC sign-in failed.")
			}
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [
		acceptPrivacy,
		acceptTelemetry,
		acceptTerms,
		meowDisplayName,
		meowEmail,
		meowEndpoint,
		meowMode,
		meowPassword,
		meowTier,
		meowWorkspaceName,
		mountedRef,
	])

	const handleStartDeviceFlow = useCallback(
		async (provider?: string) => {
			setBusy(true)
			setFeedback(null)
			try {
				const res = await RuntimeServiceClient.startMeowAccDeviceFlow(
					MeowAccDeviceStartRequest.create({
						endpoint: meowEndpoint.trim() || undefined,
						provider,
					}),
				)
				if (!mountedRef.current) return
				const parsed = safeParseRuntimeJson<DeviceFlowView>(res, {})
				if (parsed.userCode) {
					setDeviceFlow({ ...parsed, status: "waiting" })
					setFeedback(
						provider === "google"
							? "Opened Google sign-in via MEOW/ACC."
							: "Device authorization started. Confirm code in browser.",
					)
				} else {
					setFeedback(res.error || "Failed to start device authorization.")
				}
			} catch (err) {
				if (mountedRef.current) {
					setFeedback(err instanceof Error ? err.message : "Failed to start device authorization.")
				}
			} finally {
				if (mountedRef.current) setBusy(false)
			}
		},
		[meowEndpoint, mountedRef],
	)

	const handleCancelDeviceFlow = useCallback(async () => {
		await RuntimeServiceClient.cancelMeowAccDeviceFlow(EmptyRequest.create({})).catch(() => undefined)
		if (mountedRef.current) setDeviceFlow(null)
	}, [mountedRef])

	const handleSyncEntitlement = useCallback(async () => {
		setBusy(true)
		try {
			const res = await RuntimeServiceClient.syncMeowAccEntitlement(EmptyRequest.create({}))
			if (!mountedRef.current) return
			if (res.ok) {
				setMeowStatus(safeParseRuntimeJson<MeowAccStatusView>(res, {}))
				setFeedback("MEOW/ACC entitlement synced.")
			} else if (res.error) {
				setFeedback(res.error)
			}
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [mountedRef])

	const handleSwitchWorkspace = useCallback(
		async (orgId: string) => {
			setBusy(true)
			try {
				const res = await RuntimeServiceClient.switchMeowAccWorkspace(StringRequest.create({ value: orgId }))
				if (mountedRef.current && res.ok) {
					setMeowStatus(safeParseRuntimeJson<MeowAccStatusView>(res, {}))
					setFeedback("Switched MEOW/ACC workspace.")
				}
			} finally {
				if (mountedRef.current) setBusy(false)
			}
		},
		[mountedRef],
	)

	const handleProbeLocalModels = useCallback(async () => {
		setProbingLocal(true)
		setFeedback(null)
		try {
			const res = await RuntimeServiceClient.discoverProviderModels(
				DiscoverModelsRequest.create({ provider: localProvider, refresh: true }),
			)
			if (!mountedRef.current) return
			const parsed = safeParseRuntimeJson<{ models?: Array<string | { id?: string }> }>(res, {})
			const names = (parsed.models ?? [])
				.map((m) => (typeof m === "string" ? m : m?.id ?? ""))
				.filter((m) => m.length > 0)
			setDiscoveredLocalModels(names)
			if (names.length > 0 && !localModel) {
				setLocalModel(names[0]!)
			}
			setFeedback(
				names.length > 0
					? `Discovered ${names.length} local model(s) on ${localProvider}.`
					: `No models reported by ${localProvider}. Ensure it is running.`,
			)
		} catch {
			if (mountedRef.current) setFeedback(`Failed to probe ${localProvider} models.`)
		} finally {
			if (mountedRef.current) setProbingLocal(false)
		}
	}, [localModel, localProvider, mountedRef])

	const handleSignOutMeowAcc = useCallback(async () => {
		setBusy(true)
		try {
			await RuntimeServiceClient.signOutMeowAcc(EmptyRequest.create({}))
			if (mountedRef.current) {
				setMeowStatus(null)
				setFeedback("Signed out of MEOW/ACC.")
			}
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [mountedRef])

	const handleFinish = useCallback(
		async (skipped = false) => {
			setBusy(true)
			setFeedback(null)
			try {
				let provider = ""
				let model: string | undefined
				let keyToSave: string | undefined
				let baseUrl: string | undefined

				if (!skipped) {
					if (route === "apikey") {
						provider = apiProvider
						model = apiModel.trim() || undefined
						keyToSave = apiKey.trim() || undefined
					} else if (route === "codex") {
						provider = "openai-codex"
					} else if (route === "local") {
						provider = localProvider
						model = localModel.trim() || undefined
						baseUrl = localBaseUrl.trim() || undefined
					} else if (route === "meowacc") {
						provider = "dietcode"
					}
				}

				const res = await RuntimeServiceClient.completeOnboarding(
					OnboardingCompleteRequest.create({
						provider,
						model,
						apiKey: keyToSave,
						baseUrl,
						posture,
						acceptTerms,
						acceptPrivacy,
						acceptTelemetry,
						skipped,
					}),
				)
				if (!mountedRef.current) return
				if (res.ok) {
					onComplete()
				} else {
					setFeedback(res.error || "Failed to save onboarding settings.")
				}
			} catch (err) {
				if (mountedRef.current) {
					setFeedback(err instanceof Error ? err.message : "Failed to save onboarding settings.")
				}
			} finally {
				if (mountedRef.current) setBusy(false)
			}
		},
		[
			acceptPrivacy,
			acceptTelemetry,
			acceptTerms,
			apiKey,
			apiModel,
			apiProvider,
			localBaseUrl,
			localModel,
			localProvider,
			mountedRef,
			onComplete,
			posture,
			route,
		],
	)

	const runtimeRunning = Boolean(status.runtimeHealth?.running)
	const meowConnected = Boolean(meowStatus?.authenticated)
	const allowedPostures = meowStatus?.effectivePermissions?.allowedPostures

	return (
		<div
			className="flex flex-col flex-1 min-h-0 bg-background text-foreground p-4 overflow-y-auto"
			data-testid="sovereign-onboarding-view">
			<div className="max-w-xl w-full mx-auto flex flex-col gap-4">
				<div className="flex items-center justify-between gap-2 border-b border-border/30 pb-3">
					<div className="flex items-center gap-2">
						<Sparkles className="size-4 text-primary" />
						<div>
							<h1 className="m-0 text-sm font-semibold">MEOWACC Sovereign Setup</h1>
							<p className="m-0 text-[11px] text-muted-foreground">
								Step {step} of 3 — Configure runtime, intelligence route, and telemetry consent
							</p>
						</div>
					</div>
					<Button
						data-testid="onboarding-skip-btn"
						disabled={busy}
						onClick={() => void handleFinish(true)}
						size="sm"
						variant="ghost">
						Skip for now
					</Button>
				</div>

				{/* Progress Tabs */}
				<div className="grid grid-cols-3 gap-1.5 text-[11px]">
					{(
						[
							{ id: 1, label: "1. Runtime" },
							{ id: 2, label: "2. Intelligence" },
							{ id: 3, label: "3. Posture & Telemetry" },
						] as const
					).map((item) => (
						<button
							className={`rounded px-2 py-1.5 border text-left cursor-pointer ${
								step === item.id
									? "border-primary bg-primary/10 text-foreground font-medium"
									: "border-border/30 bg-transparent text-muted-foreground hover:text-foreground"
							}`}
							data-testid={`onboarding-step-${item.id}`}
							key={item.id}
							onClick={() => setStep(item.id)}
							type="button">
							{item.label}
						</button>
					))}
				</div>

				{status.retiredProviderNotice && (
					<div
						className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-400"
						data-testid="onboarding-retired-provider-notice">
						{status.retiredProviderNotice}
					</div>
				)}

				{feedback && (
					<div
						className="rounded border border-border/40 bg-accent/20 px-3 py-2 text-xs text-foreground"
						data-testid="onboarding-feedback">
						{feedback}
					</div>
				)}

				{step === 1 && (
					<div className="flex flex-col gap-3 rounded border border-border/30 p-3" data-testid="onboarding-panel-1">
						<div className="flex items-center justify-between gap-2">
							<span className="text-xs font-medium">Local Runtime Status (`heav3ns-micro`)</span>
							<div className="flex items-center gap-2">
								<span
									className={`inline-flex items-center gap-1 text-[11px] font-medium ${
										runtimeRunning ? "text-green-500" : "text-amber-500"
									}`}
									data-testid="onboarding-runtime-badge">
									{runtimeRunning ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
									{runtimeRunning ? `Running ${status.runtimeHealth?.version ?? ""}` : "Offline / Standby"}
								</span>
								{!runtimeRunning && (
									<Button
										data-testid="onboarding-retry-runtime-btn"
										onClick={() => void loadStatus()}
										size="sm"
										variant="secondary">
										<RefreshCw className="size-3 mr-1" />
										Start Runtime
									</Button>
								)}
							</div>
						</div>
						{status.runtimeHealth?.workspacePath && (
							<div className="text-[11px] text-muted-foreground break-all">
								Workspace: <code>{status.runtimeHealth.workspacePath}</code>
							</div>
						)}
						<div className="grid grid-cols-1 gap-1.5 text-[11px] pt-1">
							<div className="flex items-center justify-between rounded bg-accent/15 px-2.5 py-1.5">
								<span>Execution Posture</span>
								<span className="font-medium">{posture}</span>
							</div>
							<div className="flex items-center justify-between rounded bg-accent/15 px-2.5 py-1.5">
								<span>Provider Readiness</span>
								<span className="font-medium">
									{status.providerReadiness?.ready || meowConnected ? "Configured" : "Needs selection"}
								</span>
							</div>
							<div className="flex items-center justify-between rounded bg-accent/15 px-2.5 py-1.5">
								<span>Telemetry & Harness Trends</span>
								<span className="font-medium">{acceptTelemetry ? "Opted in" : "Local-only"}</span>
							</div>
						</div>
						<div className="flex justify-end pt-1">
							<Button data-testid="onboarding-next-1" onClick={() => setStep(2)} size="sm">
								Continue to Intelligence Route
							</Button>
						</div>
					</div>
				)}

				{step === 2 && (
					<OnboardingStepIntelligence
						acceptPrivacy={acceptPrivacy}
						acceptTelemetry={acceptTelemetry}
						acceptTerms={acceptTerms}
						apiKey={apiKey}
						apiModel={apiModel}
						apiProvider={apiProvider}
						busy={busy}
						codexConnected={codexConnected}
						deviceFlow={deviceFlow}
						discoveredLocalModels={discoveredLocalModels}
						handleCancelDeviceFlow={handleCancelDeviceFlow}
						handleCodexSignIn={handleCodexSignIn}
						handleMeowAccSignIn={handleMeowAccSignIn}
						handleProbeLocalModels={handleProbeLocalModels}
						handleSignOutMeowAcc={handleSignOutMeowAcc}
						handleStartDeviceFlow={handleStartDeviceFlow}
						handleSwitchWorkspace={handleSwitchWorkspace}
						handleSyncEntitlement={handleSyncEntitlement}
						localBaseUrl={localBaseUrl}
						localModel={localModel}
						localProvider={localProvider}
						meowConnected={meowConnected}
						meowDisplayName={meowDisplayName}
						meowEmail={meowEmail}
						meowEndpoint={meowEndpoint}
						meowMode={meowMode}
						meowPassword={meowPassword}
						meowStatus={meowStatus}
						meowTier={meowTier}
						meowWorkspaceName={meowWorkspaceName}
						probingLocal={probingLocal}
						route={route}
						setApiKey={setApiKey}
						setApiModel={setApiModel}
						setApiProvider={setApiProvider}
						setLocalBaseUrl={setLocalBaseUrl}
						setLocalModel={setLocalModel}
						setLocalProvider={setLocalProvider}
						setMeowDisplayName={setMeowDisplayName}
						setMeowEmail={setMeowEmail}
						setMeowEndpoint={setMeowEndpoint}
						setMeowMode={setMeowMode}
						setMeowPassword={setMeowPassword}
						setMeowTier={setMeowTier}
						setMeowWorkspaceName={setMeowWorkspaceName}
						setRoute={setRoute}
						setAcceptPrivacy={setAcceptPrivacy}
						setAcceptTelemetry={setAcceptTelemetry}
						setAcceptTerms={setAcceptTerms}
						setStep={setStep}
					/>
				)}

				{step === 3 && (
					<div className="flex flex-col gap-3 rounded border border-border/30 p-3" data-testid="onboarding-panel-3">
						<div className="flex flex-col gap-1.5">
							<span className="text-xs font-medium">Default Execution Posture</span>
							<div className="grid grid-cols-1 gap-1.5">
								{POSTURE_OPTIONS.map((opt) => {
									const restricted =
										meowConnected &&
										Array.isArray(allowedPostures) &&
										!allowedPostures.includes(opt.id)
									return (
										<button
											className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-left cursor-pointer ${
												posture === opt.id
													? "border-primary bg-primary/10 text-foreground"
													: "border-border/30 bg-transparent text-muted-foreground hover:text-foreground"
											} ${restricted ? "opacity-55" : ""}`}
											data-testid={`onboarding-posture-${opt.id}`}
											disabled={restricted}
											key={opt.id}
											onClick={() => setPosture(opt.id)}
											type="button">
											<span className="text-xs font-medium">
												{opt.label}
												{restricted ? " (Tier restricted)" : ""}
											</span>
											<span className="text-[11px] opacity-80">{opt.desc}</span>
										</button>
									)
								})}
							</div>
						</div>

						<div className="flex flex-col gap-2 rounded border border-border/30 bg-accent/10 p-2.5 text-[11px]">
							<span className="text-xs font-medium">Telemetry & Legal Consent</span>
							<label className="flex items-start gap-2 cursor-pointer">
								<input
									checked={acceptTelemetry}
									data-testid="onboarding-telemetry-checkbox"
									onChange={(e) => setAcceptTelemetry(e.target.checked)}
									type="checkbox"
								/>
								<span>
									<strong>Enable Harness Trends & Telemetry Sync</strong> — Local execution timing breakdowns
									always stay available in Sovereign Studio. Opting in syncs anonymized harness trends and
									FinOps CreditWatch metrics with MEOW/ACC.
								</span>
							</label>
							<label className="flex items-start gap-2 cursor-pointer">
								<input
									checked={acceptTerms}
									data-testid="onboarding-terms-checkbox"
									onChange={(e) => setAcceptTerms(e.target.checked)}
									type="checkbox"
								/>
								<span>Accept MEOW/ACC Terms of Service</span>
							</label>
							<label className="flex items-start gap-2 cursor-pointer">
								<input
									checked={acceptPrivacy}
									data-testid="onboarding-privacy-checkbox"
									onChange={(e) => setAcceptPrivacy(e.target.checked)}
									type="checkbox"
								/>
								<span>Accept MEOW/ACC Privacy & Telemetry Policy</span>
							</label>
							{meowStatus?.legalConsent?.termsVersion && (
								<div className="text-[10px] text-muted-foreground">
									Synced Policy Versions: Terms {meowStatus.legalConsent.termsVersion} · Privacy{" "}
									{meowStatus.legalConsent.privacyVersion ?? meowStatus.legalConsent.termsVersion}
								</div>
							)}
						</div>

						<div className="flex justify-between pt-1">
							<Button onClick={() => setStep(2)} size="sm" variant="ghost">
								Back
							</Button>
							<Button
								data-testid="onboarding-complete-btn"
								disabled={busy}
								onClick={() => void handleFinish(false)}
								size="sm">
								{busy ? "Saving…" : "Complete Setup"}
							</Button>
						</div>
					</div>
				)}
			</div>
		</div>
	)
}
