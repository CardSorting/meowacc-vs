/** [LAYER: UI] */
import { Check, CheckCircle2, Copy, ExternalLink, FolderOpen, Lock, RefreshCw, Shield, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
	type MeowAccStatusView,
	type OnboardingStatusPayload,
	type OnboardingStep,
	POSTURE_OPTIONS,
	getPostureLabel,
} from "./onboardingTypes"

interface OnboardingStepWelcomeProps {
	loadingStatus: boolean
	retryingRuntime: boolean
	runtimeRunning: boolean
	status: OnboardingStatusPayload
	posture: string
	meowConnected: boolean
	routeSummary: string
	routeConfigured: boolean
	acceptTelemetry: boolean
	loadStatus: (isRetry?: boolean) => Promise<void>
	onCopyWorkspacePath: (path: string) => Promise<void>
	setStep: (step: OnboardingStep) => void
}

export function OnboardingStepWelcome({
	loadingStatus,
	retryingRuntime,
	runtimeRunning,
	status,
	posture,
	meowConnected,
	routeSummary,
	routeConfigured,
	acceptTelemetry,
	loadStatus,
	onCopyWorkspacePath,
	setStep,
}: OnboardingStepWelcomeProps) {
	const workspacePath = status.runtimeHealth?.workspacePath
	const providerReady = Boolean(status.providerReadiness?.ready || meowConnected || routeConfigured)

	return (
		<section
			aria-label="Runtime check"
			className="flex flex-col gap-3"
			data-testid="onboarding-panel-1"
			id="onboarding-panel-1"
			role="tabpanel">
			<div className="flex flex-col gap-1">
				<h2 className="m-0 text-sm font-semibold text-foreground">Workspace & local engine</h2>
				<p className="m-0 text-xs text-description leading-relaxed">
					MEOWACC runs tool execution, diffs, and checkpoints locally through the HEAV3NS-MICRO engine.
				</p>
			</div>

			<div className="rounded-md border border-border-panel bg-input-background/35 p-3 flex flex-col gap-2.5">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex flex-col gap-0.5 min-w-0">
						<span className="text-xs font-medium text-foreground">Local Runtime Engine</span>
						<span className="text-[11px] text-description">heav3ns-micro daemon</span>
					</div>

					<div className="flex items-center gap-2 shrink-0">
						{loadingStatus ? (
							<span
								className="inline-flex items-center gap-1.5 rounded-full border border-border-panel bg-muted px-2.5 py-0.5 text-[11px] text-description"
								data-testid="onboarding-runtime-badge">
								<RefreshCw aria-hidden className="size-3 animate-spin" />
								Checking runtime…
							</span>
						) : (
							<span
								className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
									runtimeRunning
										? "border-success/35 bg-success/10 text-success"
										: "border-warning/40 bg-warning/10 text-warning"
								}`}
								data-testid="onboarding-runtime-badge">
								{runtimeRunning ? <CheckCircle2 aria-hidden className="size-3" /> : <XCircle aria-hidden className="size-3" />}
								{runtimeRunning ? `Running ${status.runtimeHealth?.version ?? ""}`.trim() : "Offline / Standby"}
							</span>
						)}

						{!loadingStatus && !runtimeRunning && (
							<Button
								data-testid="onboarding-retry-runtime-btn"
								disabled={retryingRuntime}
								onClick={() => void loadStatus(true)}
								size="sm"
								variant="secondary">
								<RefreshCw aria-hidden className={`size-3 ${retryingRuntime ? "animate-spin" : ""}`} />
								{retryingRuntime ? "Starting…" : "Start Runtime"}
							</Button>
						)}
					</div>
				</div>

				{workspacePath && (
					<div className="flex items-center justify-between gap-2 rounded border border-border-panel/60 bg-background/70 px-2.5 py-1.5 text-[11px]">
						<div className="flex items-center gap-1.5 min-w-0 text-description">
							<FolderOpen aria-hidden className="size-3.5 shrink-0 text-lumi-cyan" />
							<code className="truncate font-mono text-[11px] text-foreground" title={workspacePath}>
								{workspacePath}
							</code>
						</div>
						<button
							aria-label="Copy workspace path"
							className="shrink-0 rounded p-1 text-description hover:text-foreground hover:bg-list-hover cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border"
							onClick={() => void onCopyWorkspacePath(workspacePath)}
							title="Copy workspace path"
							type="button">
							<Copy aria-hidden className="size-3" />
						</button>
					</div>
				)}
			</div>

			<div className="rounded-md border border-border-panel divide-y divide-border-panel/70 text-xs">
				<div className="flex items-center justify-between gap-2 px-3 py-2">
					<span className="text-description">Intelligence Route</span>
					<button
						className="flex items-center gap-1.5 text-right font-medium text-foreground hover:text-link cursor-pointer bg-transparent border-0 p-0 text-xs truncate max-w-[65%]"
						onClick={() => setStep(2)}
						title="Configure intelligence route"
						type="button">
						<span className="truncate">{providerReady ? routeSummary : "Needs selection"}</span>
					</button>
				</div>
				<div className="flex items-center justify-between gap-2 px-3 py-2">
					<span className="text-description">Execution Posture</span>
					<button
						className="font-medium text-foreground hover:text-link cursor-pointer bg-transparent border-0 p-0 text-xs"
						onClick={() => setStep(3)}
						title="Configure execution posture"
						type="button">
						{getPostureLabel(posture)}
					</button>
				</div>
				<div className="flex items-center justify-between gap-2 px-3 py-2">
					<span className="text-description">Telemetry & Harness Trends</span>
					<span className="font-medium text-foreground">{acceptTelemetry ? "Synced (Opted in)" : "Local-only"}</span>
				</div>
			</div>

			{!loadingStatus && runtimeRunning && providerReady && (
				<div className="flex items-center justify-between gap-2 rounded-md border border-success/30 bg-success/8 px-3 py-2 text-[11px]">
					<span className="text-foreground">
						Existing configuration detected. You can review and finish immediately or adjust your model route.
					</span>
					<Button
						className="shrink-0"
						data-testid="onboarding-jump-review-btn"
						onClick={() => setStep(3)}
						size="xs"
						variant="secondary">
						Jump to Finish
					</Button>
				</div>
			)}
		</section>
	)
}

interface OnboardingStepPostureProps {
	runtimeRunning: boolean
	routeSummary: string
	routeConfigured: boolean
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
	onOpenUrl: (url: string) => Promise<void>
	setStep: (step: OnboardingStep) => void
}

export function OnboardingStepPosture({
	runtimeRunning,
	routeSummary,
	routeConfigured,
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
	onOpenUrl,
	setStep,
}: OnboardingStepPostureProps) {
	return (
		<section
			aria-label="Execution posture and consent"
			className="flex flex-col gap-3.5"
			data-testid="onboarding-panel-3"
			id="onboarding-panel-3"
			role="tabpanel">
			<div className="flex flex-col gap-1">
				<h2 className="m-0 text-sm font-semibold text-foreground">Safety posture & finish</h2>
				<p className="m-0 text-xs text-description leading-relaxed">
					Choose how much autonomy MEOWACC has by default. You can switch posture anytime from the chat toolbar.
				</p>
			</div>

			<div aria-label="Default Execution Posture" className="flex flex-col gap-1.5" role="radiogroup">
				{POSTURE_OPTIONS.map((opt) => {
					const selected = posture === opt.id
					const restricted =
						meowConnected && Array.isArray(allowedPostures) && allowedPostures.length > 0 && !allowedPostures.includes(opt.id)
					return (
						<button
							aria-checked={selected}
							aria-disabled={restricted || undefined}
							className={`flex items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border ${
								restricted
									? "border-border-panel/50 bg-transparent text-description opacity-55 cursor-not-allowed"
									: selected
										? "border-lumi bg-lumi/12 text-foreground cursor-pointer"
										: "border-border-panel bg-input-background/25 text-foreground hover:bg-list-hover cursor-pointer"
							}`}
							data-testid={`onboarding-posture-${opt.id}`}
							disabled={restricted}
							key={opt.id}
							onClick={() => setPosture(opt.id)}
							role="radio"
							type="button">
							<span
								className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${
									selected
										? "border-lumi bg-lumi text-lumi-foreground"
										: "border-border-panel bg-background text-transparent"
								}`}>
								{restricted ? <Lock aria-hidden className="size-2.5 text-description" /> : <Check aria-hidden className="size-2.5" />}
							</span>
							<div className="flex flex-col gap-0.5 min-w-0 flex-1">
								<div className="flex flex-wrap items-center gap-1.5">
									<span className="text-xs font-medium">{opt.label}</span>
									<span
										className={`rounded px-1.5 py-0.25 text-[10px] font-medium border ${
											opt.recommended
												? "border-lumi/40 bg-lumi/15 text-foreground"
												: "border-border-panel bg-muted text-description"
										}`}>
										{restricted ? "Role restricted" : opt.badge}
									</span>
								</div>
								<span className="text-[11px] text-description leading-snug">{opt.desc}</span>
							</div>
						</button>
					)
				})}
			</div>

			{/* Setup Summary Card */}
			<div
				className="rounded-md border border-border-panel bg-input-background/30 p-3 flex flex-col gap-2 text-[11px]"
				data-testid="onboarding-summary-card">
				<div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
					<Shield aria-hidden className="size-3.5 text-lumi" />
					<span>Setup Summary</span>
				</div>
				<div className="grid grid-cols-1 gap-1.5">
					<div className="flex items-center justify-between gap-2">
						<span className="text-description">Runtime</span>
						<button
							className="text-foreground hover:text-link cursor-pointer bg-transparent border-0 p-0 text-[11px] font-medium"
							onClick={() => setStep(1)}
							type="button">
							{runtimeRunning ? "Running" : "Offline (start later)"} · Edit
						</button>
					</div>
					<div className="flex items-center justify-between gap-2">
						<span className="text-description">Intelligence</span>
						<button
							className="text-foreground hover:text-link cursor-pointer bg-transparent border-0 p-0 text-[11px] font-medium truncate max-w-[70%]"
							onClick={() => setStep(2)}
							type="button">
							{routeSummary} {!routeConfigured ? "· Configure" : "· Edit"}
						</button>
					</div>
					<div className="flex items-center justify-between gap-2">
						<span className="text-description">Posture</span>
						<span className="font-medium text-foreground">{getPostureLabel(posture)}</span>
					</div>
				</div>
			</div>

			{/* Telemetry & Legal Consent */}
			<div className="flex flex-col gap-2 rounded-md border border-border-panel bg-input-background/25 p-3 text-[11px]">
				<span className="text-xs font-medium text-foreground">Telemetry & Legal Consent</span>
				<label className="flex items-start gap-2 cursor-pointer text-foreground">
					<input
						checked={acceptTelemetry}
						className="mt-0.5 accent-lumi"
						data-testid="onboarding-telemetry-checkbox"
						onChange={(e) => setAcceptTelemetry(e.target.checked)}
						type="checkbox"
					/>
					<span className="leading-relaxed">
						<strong>Enable Harness Trends & Telemetry Sync</strong> — Local execution timings stay available offline in
						Sovereign Studio. Opting in syncs anonymized harness trends and FinOps CreditWatch metrics with MEOW/ACC.
					</span>
				</label>
				<label className="flex items-center gap-2 cursor-pointer text-foreground">
					<input
						checked={acceptTerms}
						className="accent-lumi"
						data-testid="onboarding-terms-checkbox"
						onChange={(e) => setAcceptTerms(e.target.checked)}
						type="checkbox"
					/>
					<span>
						Accept MEOW/ACC{" "}
						<button
							className="inline-flex items-center gap-0.5 text-link hover:underline bg-transparent border-0 p-0 cursor-pointer text-[11px]"
							onClick={(e) => {
								e.preventDefault()
								void onOpenUrl("https://meowacc.com/terms")
							}}
							type="button">
							Terms of Service
							<ExternalLink aria-hidden className="size-2.5" />
						</button>
					</span>
				</label>
				<label className="flex items-center gap-2 cursor-pointer text-foreground">
					<input
						checked={acceptPrivacy}
						className="accent-lumi"
						data-testid="onboarding-privacy-checkbox"
						onChange={(e) => setAcceptPrivacy(e.target.checked)}
						type="checkbox"
					/>
					<span>
						Accept MEOW/ACC{" "}
						<button
							className="inline-flex items-center gap-0.5 text-link hover:underline bg-transparent border-0 p-0 cursor-pointer text-[11px]"
							onClick={(e) => {
								e.preventDefault()
								void onOpenUrl("https://meowacc.com/privacy")
							}}
							type="button">
							Privacy & Telemetry Policy
							<ExternalLink aria-hidden className="size-2.5" />
						</button>
					</span>
				</label>
				{meowStatus?.legalConsent?.termsVersion && (
					<div className="text-[10px] text-description pt-0.5">
						Synced Policy Versions: Terms {meowStatus.legalConsent.termsVersion} · Privacy{" "}
						{meowStatus.legalConsent.privacyVersion ?? meowStatus.legalConsent.termsVersion}
					</div>
				)}
			</div>
		</section>
	)
}
