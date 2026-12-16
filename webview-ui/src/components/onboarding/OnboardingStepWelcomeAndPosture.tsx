/** [LAYER: UI] */
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
	type MeowAccStatusView,
	type OnboardingStatusPayload,
	type OnboardingStep,
	POSTURE_OPTIONS,
} from "./OnboardingStepIntelligence"

interface OnboardingStepWelcomeProps {
	runtimeRunning: boolean
	status: OnboardingStatusPayload
	posture: string
	meowConnected: boolean
	acceptTelemetry: boolean
	loadStatus: () => Promise<void>
	setStep: (step: OnboardingStep) => void
}

export function OnboardingStepWelcome({
	runtimeRunning,
	status,
	posture,
	meowConnected,
	acceptTelemetry,
	loadStatus,
	setStep,
}: OnboardingStepWelcomeProps) {
	return (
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
	)
}

interface OnboardingStepPostureProps {
	posture: string
	setPosture: (posture: string) => void
	meowConnected: boolean
	allowedPostures?: string[]
	acceptTelemetry: boolean
	setAcceptTelemetry: (value: boolean) => void
	acceptTerms: boolean
	setAcceptTerms: (value: boolean) => void
	acceptPrivacy: boolean
	setAcceptPrivacy: (value: boolean) => void
	meowStatus: MeowAccStatusView | null
	busy: boolean
	setStep: (step: OnboardingStep) => void
	handleFinish: (skip?: boolean) => Promise<void>
}

export function OnboardingStepPosture({
	posture,
	setPosture,
	meowConnected,
	allowedPostures,
	acceptTelemetry,
	setAcceptTelemetry,
	acceptTerms,
	setAcceptTerms,
	acceptPrivacy,
	setAcceptPrivacy,
	meowStatus,
	busy,
	setStep,
	handleFinish,
}: OnboardingStepPostureProps) {
	return (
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
	)
}
