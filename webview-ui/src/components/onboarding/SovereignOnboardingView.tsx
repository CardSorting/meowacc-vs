/** [LAYER: UI] */
import { AlertCircle, AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Info, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OnboardingStepIntelligence } from "./OnboardingStepIntelligence"
import { OnboardingStepperHeader } from "./OnboardingStepperHeader"
import { OnboardingStepPosture, OnboardingStepWelcome } from "./OnboardingStepWelcomeAndPosture"
import type { FeedbackTone } from "./onboardingTypes"
import { useOnboardingWizard } from "./useOnboardingWizard"

interface SovereignOnboardingViewProps {
	onComplete: () => void
}

const FEEDBACK_STYLE: Record<FeedbackTone, { box: string; icon: typeof Info }> = {
	info: { box: "border-border-panel bg-input-background/50 text-foreground", icon: Info },
	success: { box: "border-success/40 bg-success/10 text-foreground", icon: CheckCircle2 },
	warning: { box: "border-warning/45 bg-warning/10 text-foreground", icon: AlertTriangle },
	error: { box: "border-error/45 bg-error/10 text-foreground", icon: AlertCircle },
}

export const SovereignOnboardingView = ({ onComplete }: SovereignOnboardingViewProps) => {
	const wizard = useOnboardingWizard(onComplete)
	const feedbackMeta = wizard.feedback ? FEEDBACK_STYLE[wizard.feedback.tone] : null
	const FeedbackIcon = feedbackMeta?.icon ?? Info

	return (
		<div
			className="flex flex-col flex-1 min-h-0 bg-background text-foreground"
			data-testid="sovereign-onboarding-view">
			<OnboardingStepperHeader
				busy={wizard.busy}
				onSkip={() => void wizard.handleFinish(true)}
				routeConfigured={wizard.routeConfigured}
				runtimeRunning={wizard.runtimeRunning}
				setStep={wizard.setStep}
				step={wizard.step}
			/>

			<div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">
				<div className="max-w-xl w-full mx-auto flex flex-col gap-3.5">
					{wizard.status.retiredProviderNotice && (
						<div
							className="flex items-start justify-between gap-2 rounded-md border border-warning/45 bg-warning/10 px-3 py-2 text-xs text-foreground"
							data-testid="onboarding-retired-provider-notice"
							role="alert">
							<div className="flex items-start gap-2 min-w-0">
								<AlertTriangle aria-hidden className="size-3.5 mt-0.5 shrink-0 text-warning" />
								<span className="leading-snug">{wizard.status.retiredProviderNotice}</span>
							</div>
							{wizard.step !== 2 && (
								<Button
									className="shrink-0"
									onClick={() => wizard.setStep(2)}
									size="xs"
									variant="secondary">
									Switch route
								</Button>
							)}
						</div>
					)}

					{wizard.feedback && feedbackMeta && (
						<div
							aria-live="polite"
							className={`flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs ${feedbackMeta.box}`}
							data-testid="onboarding-feedback"
							data-tone={wizard.feedback.tone}
							role={wizard.feedback.tone === "error" ? "alert" : "status"}>
							<div className="flex items-start gap-2 min-w-0">
								<FeedbackIcon aria-hidden className="size-3.5 mt-0.5 shrink-0" />
								<span className="leading-snug">{wizard.feedback.text}</span>
							</div>
							<button
								aria-label="Dismiss notification"
								className="shrink-0 rounded p-0.5 text-description hover:text-foreground cursor-pointer bg-transparent border-0"
								onClick={wizard.clearFeedback}
								type="button">
								<X aria-hidden className="size-3" />
							</button>
						</div>
					)}

					{wizard.step === 1 && (
						<OnboardingStepWelcome
							acceptTelemetry={wizard.acceptTelemetry}
							loadStatus={wizard.loadStatus}
							loadingStatus={wizard.loadingStatus}
							meowConnected={wizard.meowConnected}
							onCopyWorkspacePath={(p) => wizard.handleCopyText(p, "Workspace path")}
							posture={wizard.posture}
							retryingRuntime={wizard.retryingRuntime}
							routeConfigured={wizard.routeConfigured}
							routeSummary={wizard.routeSummary}
							runtimeRunning={wizard.runtimeRunning}
							setStep={wizard.setStep}
							status={wizard.status}
						/>
					)}

					{wizard.step === 2 && (
						<OnboardingStepIntelligence
							acceptPrivacy={wizard.acceptPrivacy}
							acceptTelemetry={wizard.acceptTelemetry}
							acceptTerms={wizard.acceptTerms}
							apiKey={wizard.apiKey}
							apiModel={wizard.apiModel}
							apiProvider={wizard.apiProvider}
							busy={wizard.busy}
							codexConnected={wizard.codexConnected}
							copiedCode={wizard.copiedCode}
							deviceFlow={wizard.deviceFlow}
							deviceSecondsLeft={wizard.deviceSecondsLeft}
							discoveredLocalModels={wizard.discoveredLocalModels}
							handleCancelDeviceFlow={wizard.handleCancelDeviceFlow}
							handleCodexSignIn={wizard.handleCodexSignIn}
							handleCopyDeviceCode={wizard.handleCopyDeviceCode}
							handleCopyText={wizard.handleCopyText}
							handleMeowAccSignIn={wizard.handleMeowAccSignIn}
							handleOpenExternalUrl={wizard.handleOpenExternalUrl}
							handleProbeLocalModels={wizard.handleProbeLocalModels}
							handleSelectLocalProvider={wizard.handleSelectLocalProvider}
							handleSignOutMeowAcc={wizard.handleSignOutMeowAcc}
							handleStartDeviceFlow={wizard.handleStartDeviceFlow}
							handleSwitchWorkspace={wizard.handleSwitchWorkspace}
							handleSyncEntitlement={wizard.handleSyncEntitlement}
							hasProbedLocal={wizard.hasProbedLocal}
							localBaseUrl={wizard.localBaseUrl}
							localModel={wizard.localModel}
							localProvider={wizard.localProvider}
							localUrlError={wizard.localUrlError}
							meowConnected={wizard.meowConnected}
							meowDisplayName={wizard.meowDisplayName}
							meowEmail={wizard.meowEmail}
							meowEndpoint={wizard.meowEndpoint}
							meowEndpointError={wizard.meowEndpointError}
							meowMode={wizard.meowMode}
							meowPassword={wizard.meowPassword}
							meowStatus={wizard.meowStatus}
							meowTier={wizard.meowTier}
							meowWorkspaceName={wizard.meowWorkspaceName}
							probingLocal={wizard.probingLocal}
							route={wizard.route}
							setAcceptPrivacy={wizard.setAcceptPrivacy}
							setAcceptTelemetry={wizard.setAcceptTelemetry}
							setAcceptTerms={wizard.setAcceptTerms}
							setApiKey={wizard.setApiKey}
							setApiModel={wizard.setApiModel}
							setApiProvider={wizard.setApiProvider}
							setLocalBaseUrl={wizard.setLocalBaseUrl}
							setLocalModel={wizard.setLocalModel}
							setMeowDisplayName={wizard.setMeowDisplayName}
							setMeowEmail={wizard.setMeowEmail}
							setMeowEndpoint={wizard.setMeowEndpoint}
							setMeowMode={wizard.setMeowMode}
							setMeowPassword={wizard.setMeowPassword}
							setMeowTier={wizard.setMeowTier}
							setMeowWorkspaceName={wizard.setMeowWorkspaceName}
							setRoute={wizard.setRoute}
							status={wizard.status}
						/>
					)}

					{wizard.step === 3 && (
						<OnboardingStepPosture
							acceptPrivacy={wizard.acceptPrivacy}
							acceptTelemetry={wizard.acceptTelemetry}
							acceptTerms={wizard.acceptTerms}
							allowedPostures={wizard.allowedPostures}
							meowConnected={wizard.meowConnected}
							meowStatus={wizard.meowStatus}
							onOpenUrl={wizard.handleOpenExternalUrl}
							posture={wizard.posture}
							routeConfigured={wizard.routeConfigured}
							routeSummary={wizard.routeSummary}
							runtimeRunning={wizard.runtimeRunning}
							setAcceptPrivacy={wizard.setAcceptPrivacy}
							setAcceptTelemetry={wizard.setAcceptTelemetry}
							setAcceptTerms={wizard.setAcceptTerms}
							setPosture={wizard.setPosture}
							setStep={wizard.setStep}
						/>
					)}
				</div>
			</div>

			{/* Sticky bottom navigation bar */}
			<footer className="shrink-0 border-t border-border-panel bg-background px-4 py-2.5">
				<div className="max-w-xl w-full mx-auto flex items-center justify-between gap-2">
					{wizard.step > 1 ? (
						<Button
							data-testid="onboarding-back-btn"
							disabled={wizard.busy}
							onClick={() => wizard.setStep((wizard.step - 1) as 1 | 2)}
							size="sm"
							variant="ghost">
							<ArrowLeft aria-hidden className="size-3" />
							Back
						</Button>
					) : (
						<span className="text-[11px] text-description hidden xs:inline">Esc to close</span>
					)}

					{wizard.step === 1 && (
						<Button data-testid="onboarding-next-1" onClick={() => wizard.setStep(2)} size="sm">
							Continue to Intelligence
							<ArrowRight aria-hidden className="size-3" />
						</Button>
					)}

					{wizard.step === 2 && (
						<Button
							data-testid="onboarding-next-2"
							disabled={Boolean(wizard.route === "local" && wizard.localUrlError)}
							onClick={() => wizard.setStep(3)}
							size="sm">
							Continue to Safety & Finish
							<ArrowRight aria-hidden className="size-3" />
						</Button>
					)}

					{wizard.step === 3 && (
						<Button
							data-testid="onboarding-complete-btn"
							disabled={wizard.busy}
							onClick={() => void wizard.handleFinish(false)}
							size="sm">
							{wizard.busy ? "Saving…" : "Complete Setup"}
						</Button>
					)}
				</div>
			</footer>
		</div>
	)
}
