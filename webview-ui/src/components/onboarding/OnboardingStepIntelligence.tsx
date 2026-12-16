/** [LAYER: UI] */
import { Cloud, Cpu, KeyRound, RefreshCw, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"

export type OnboardingStep = 1 | 2 | 3
export type IntelligenceRoute = "apikey" | "codex" | "local" | "meowacc"

interface MeowAccWorkspace {
	orgId: string
	name: string
	tier: string
	active: boolean
}

export interface MeowAccStatusView {
	authenticated?: boolean
	legalAccepted?: boolean
	isOperationalAccessUnlocked?: boolean
	displayName?: string
	orgId?: string
	orgName?: string
	planTier?: string
	seatStatus?: string
	telemetryOptIn?: boolean
	permissionsSummaryLine?: string
	effectivePermissions?: {
		tierLabel?: string
		allowedPostures?: string[]
	}
	legalConsent?: {
		termsVersion?: string
		privacyVersion?: string
		telemetryPolicyVersion?: string
	}
	workspaces?: MeowAccWorkspace[]
}

export interface DeviceFlowView {
	userCode?: string
	verificationUri?: string
	authProvider?: string
	status?: string
}

export interface OnboardingStatusPayload {
	welcomeViewCompleted?: boolean
	isNewUser?: boolean
	telemetryOptIn?: boolean
	legalAccepted?: boolean
	activePosture?: string
	retiredProviderNotice?: string | null
	runtimeHealth?: {
		running?: boolean
		version?: string
		workspacePath?: string
	}
	providerReadiness?: {
		provider?: string
		model?: string
		hasApiKey?: boolean
		localZeroKey?: boolean
		codexAuthenticated?: boolean
		meowAuthenticated?: boolean
		ready?: boolean
	}
	meowacc?: MeowAccStatusView | null
	deviceFlow?: DeviceFlowView | null
}

const API_KEY_PROVIDERS = [
	{ id: "anthropic", label: "Anthropic (Claude)", portal: "https://console.anthropic.com/settings/keys" },
	{ id: "openai", label: "OpenAI", portal: "https://platform.openai.com/api-keys" },
	{ id: "openrouter", label: "OpenRouter", portal: "https://openrouter.ai/keys" },
	{ id: "gemini", label: "Google Gemini", portal: "https://aistudio.google.com/apikey" },
	{ id: "deepseek", label: "DeepSeek", portal: "https://platform.deepseek.com/api_keys" },
	{ id: "xai", label: "xAI (Grok)", portal: "https://console.x.ai/" },
	{ id: "mistral", label: "Mistral", portal: "https://console.mistral.ai/api-keys/" },
	{ id: "groq", label: "Groq", portal: "https://console.groq.com/keys" },
]

const LOCAL_PROVIDERS = [
	{ id: "ollama", label: "Ollama", defaultUrl: "http://127.0.0.1:11434" },
	{ id: "lmstudio", label: "LM Studio", defaultUrl: "http://127.0.0.1:1234/v1" },
	{ id: "vllm", label: "vLLM", defaultUrl: "http://127.0.0.1:8000/v1" },
	{ id: "sglang", label: "SGLang", defaultUrl: "http://127.0.0.1:30000/v1" },
]

export const POSTURE_OPTIONS = [
	{ id: "ask", label: "Ask", desc: "Confirm every file edit and shell command." },
	{ id: "accept_edits", label: "Accept Edits", desc: "Auto-apply workspace edits; ask before shell commands." },
	{ id: "plan", label: "Plan", desc: "Read-only exploration and planning before mutating." },
	{ id: "auto_review", label: "Auto-Review", desc: "Run edits with automated Spider & verification checks." },
	{ id: "full_access", label: "Full Access", desc: "Autonomous execution inside workspace boundaries." },
]

interface OnboardingStepIntelligenceProps {
	route: IntelligenceRoute
	setRoute: (route: IntelligenceRoute) => void
	apiProvider: string
	setApiProvider: (provider: string) => void
	apiKey: string
	setApiKey: (key: string) => void
	apiModel: string
	setApiModel: (model: string) => void
	codexConnected: boolean
	handleCodexSignIn: () => Promise<void>
	localProvider: string
	setLocalProvider: (provider: string) => void
	localBaseUrl: string
	setLocalBaseUrl: (url: string) => void
	localModel: string
	setLocalModel: (model: string) => void
	discoveredLocalModels: string[]
	probingLocal: boolean
	handleProbeLocalModels: () => Promise<void>
	meowConnected: boolean
	meowStatus: MeowAccStatusView | null
	meowMode: "login" | "signup"
	setMeowMode: (mode: "login" | "signup") => void
	meowEmail: string
	setMeowEmail: (email: string) => void
	meowPassword: string
	setMeowPassword: (password: string) => void
	meowDisplayName: string
	setMeowDisplayName: (name: string) => void
	meowWorkspaceName: string
	setMeowWorkspaceName: (name: string) => void
	meowTier: string
	setMeowTier: (tier: string) => void
	meowEndpoint: string
	setMeowEndpoint: (endpoint: string) => void
	deviceFlow: DeviceFlowView | null
	handleStartDeviceFlow: (provider?: string) => Promise<void>
	handleCancelDeviceFlow: () => Promise<void>
	handleSyncEntitlement: () => Promise<void>
	handleSwitchWorkspace: (orgId: string) => Promise<void>
	handleSignOutMeowAcc: () => Promise<void>
	handleMeowAccSignIn: () => Promise<void>
	acceptTerms: boolean
	setAcceptTerms: (value: boolean) => void
	acceptPrivacy: boolean
	setAcceptPrivacy: (value: boolean) => void
	acceptTelemetry: boolean
	setAcceptTelemetry: (value: boolean) => void
	busy: boolean
	setStep: (step: OnboardingStep) => void
}

export function OnboardingStepIntelligence(props: OnboardingStepIntelligenceProps) {
	const {
		route, setRoute, apiProvider, setApiProvider, apiKey, setApiKey, apiModel, setApiModel,
		codexConnected, handleCodexSignIn, localProvider, setLocalProvider, localBaseUrl, setLocalBaseUrl,
		localModel, setLocalModel, discoveredLocalModels, probingLocal, handleProbeLocalModels,
		meowConnected, meowStatus, meowMode, setMeowMode, meowEmail, setMeowEmail, meowPassword, setMeowPassword,
		meowDisplayName, setMeowDisplayName, meowWorkspaceName, setMeowWorkspaceName, meowTier, setMeowTier,
		meowEndpoint, setMeowEndpoint, deviceFlow, handleStartDeviceFlow, handleCancelDeviceFlow,
		handleSyncEntitlement, handleSwitchWorkspace, handleSignOutMeowAcc, handleMeowAccSignIn,
		acceptTerms, setAcceptTerms, acceptPrivacy, setAcceptPrivacy, acceptTelemetry, setAcceptTelemetry,
		busy, setStep,
	} = props

	return (
					<div className="flex flex-col gap-3 rounded border border-border/30 p-3" data-testid="onboarding-panel-2">
						<div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
							{(
								[
									{ id: "apikey", label: "API Key", icon: KeyRound },
									{ id: "codex", label: "Codex OAuth", icon: ShieldCheck },
									{ id: "local", label: "Local AI", icon: Cpu },
									{ id: "meowacc", label: "MEOW/ACC", icon: Cloud },
								] as const
							).map((r) => {
								const Icon = r.icon
								return (
									<button
										className={`flex items-center justify-center gap-1.5 rounded border px-2 py-2 cursor-pointer ${
											route === r.id
												? "border-primary bg-primary/10 text-foreground font-medium"
												: "border-border/30 bg-transparent text-muted-foreground hover:text-foreground"
										}`}
										data-testid={`onboarding-route-${r.id}`}
										key={r.id}
										onClick={() => setRoute(r.id)}
										type="button">
										<Icon className="size-3.5" />
										{r.label}
									</button>
								)
							})}
						</div>

						{route === "apikey" && (
							<div className="flex flex-col gap-2 text-xs" data-testid="route-panel-apikey">
								<label className="flex flex-col gap-1">
									<span className="text-[11px] text-muted-foreground">Provider</span>
									<select
										className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
										data-testid="onboarding-apikey-provider"
										onChange={(e) => setApiProvider(e.target.value)}
										value={apiProvider}>
										{API_KEY_PROVIDERS.map((p) => (
											<option key={p.id} value={p.id}>
												{p.label}
											</option>
										))}
									</select>
								</label>
								<label className="flex flex-col gap-1">
									<span className="text-[11px] text-muted-foreground">API Key (stored encrypted + 0o600)</span>
									<input
										className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
										data-testid="onboarding-apikey-input"
										onChange={(e) => setApiKey(e.target.value)}
										placeholder="sk-..."
										type="password"
										value={apiKey}
									/>
								</label>
								<div className="text-[10px] text-muted-foreground">
									Credential portal:{" "}
									<span className="underline">
										{API_KEY_PROVIDERS.find((p) => p.id === apiProvider)?.portal ?? "https://openrouter.ai/keys"}
									</span>
								</div>
								<label className="flex flex-col gap-1">
									<span className="text-[11px] text-muted-foreground">Default Model ID (optional)</span>
									<input
										className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
										data-testid="onboarding-apikey-model"
										onChange={(e) => setApiModel(e.target.value)}
										placeholder="e.g. claude-sonnet-4-5"
										type="text"
										value={apiModel}
									/>
								</label>
							</div>
						)}

						{route === "codex" && (
							<div className="flex flex-col gap-2 text-xs" data-testid="route-panel-codex">
								<p className="m-0 text-[11px] text-muted-foreground">
									Sign in with your ChatGPT Plus/Pro/Team account via the local Codex OAuth flow.
								</p>
								<div className="flex items-center gap-2">
									<Button
										data-testid="onboarding-codex-signin"
										disabled={busy}
										onClick={() => void handleCodexSignIn()}
										size="sm"
										variant="secondary">
										{codexConnected ? "Codex OAuth Connected" : "Sign in with ChatGPT / Codex"}
									</Button>
								</div>
							</div>
						)}

						{route === "local" && (
							<div className="flex flex-col gap-2 text-xs" data-testid="route-panel-local">
								<p className="m-0 text-[11px] text-muted-foreground">
									Zero-key local inference. No external API key required.
								</p>
								<label className="flex flex-col gap-1">
									<span className="text-[11px] text-muted-foreground">Local Runtime</span>
									<select
										className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
										data-testid="onboarding-local-provider"
										onChange={(e) => {
											const next = e.target.value
											setLocalProvider(next)
											const found = LOCAL_PROVIDERS.find((p) => p.id === next)
											if (found) setLocalBaseUrl(found.defaultUrl)
										}}
										value={localProvider}>
										{LOCAL_PROVIDERS.map((p) => (
											<option key={p.id} value={p.id}>
												{p.label}
											</option>
										))}
									</select>
								</label>
								<label className="flex flex-col gap-1">
									<span className="text-[11px] text-muted-foreground">Endpoint URL</span>
									<input
										className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
										data-testid="onboarding-local-url"
										onChange={(e) => setLocalBaseUrl(e.target.value)}
										type="text"
										value={localBaseUrl}
									/>
								</label>
								<label className="flex flex-col gap-1">
									<span className="text-[11px] text-muted-foreground">Model Name (optional)</span>
									<div className="flex items-center gap-1.5">
										<input
											className="flex-1 rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
											data-testid="onboarding-local-model"
											onChange={(e) => setLocalModel(e.target.value)}
											placeholder="e.g. qwen2.5-coder:32b"
											type="text"
											value={localModel}
										/>
										<Button
											data-testid="onboarding-local-probe-btn"
											disabled={probingLocal}
											onClick={() => void handleProbeLocalModels()}
											size="sm"
											variant="secondary">
											<RefreshCw className={`size-3 mr-1 ${probingLocal ? "animate-spin" : ""}`} />
											{probingLocal ? "Probing…" : "Probe Models"}
										</Button>
									</div>
								</label>
								{discoveredLocalModels.length > 0 && (
									<div className="flex flex-wrap gap-1 pt-0.5" data-testid="onboarding-local-discovered">
										{discoveredLocalModels.slice(0, 8).map((m) => (
											<button
												className={`rounded px-2 py-0.5 text-[10px] border cursor-pointer ${
													localModel === m
														? "border-primary bg-primary/15 text-foreground"
														: "border-border/30 bg-transparent text-muted-foreground hover:text-foreground"
												}`}
												data-testid={`onboarding-local-chip-${m}`}
												key={m}
												onClick={() => setLocalModel(m)}
												type="button">
												{m}
											</button>
										))}
									</div>
								)}
							</div>
						)}

						{route === "meowacc" && (
							<div className="flex flex-col gap-2.5 text-xs" data-testid="route-panel-meowacc">
								{meowConnected && (
									<div
										className="rounded border border-green-500/30 bg-green-500/10 p-2.5 flex flex-col gap-1.5"
										data-testid="onboarding-meowacc-connected-card">
										<div className="flex items-center justify-between gap-2">
											<span className="font-medium text-green-400">
												Signed in: {meowStatus?.displayName ?? meowStatus?.orgName ?? "MEOW/ACC"}
											</span>
											<div className="flex items-center gap-1">
												<Button
													data-testid="onboarding-meowacc-sync-btn"
													disabled={busy}
													onClick={() => void handleSyncEntitlement()}
													size="sm"
													variant="ghost">
													<RefreshCw className="size-3 mr-1" />
													Sync
												</Button>
												<Button
													data-testid="onboarding-meowacc-signout-btn"
													disabled={busy}
													onClick={() => void handleSignOutMeowAcc()}
													size="sm"
													variant="ghost">
													Sign Out
												</Button>
											</div>
										</div>
										{meowStatus?.seatStatus?.toLowerCase() === "suspended" && (
											<div className="text-[11px] text-amber-400" data-testid="onboarding-seat-suspended">
												Seat is currently suspended in MEOW/ACC. Switch to an active workspace or contact your owner.
											</div>
										)}
										{meowStatus?.permissionsSummaryLine && (
											<div className="text-[11px] text-muted-foreground" data-testid="onboarding-meowacc-perms">
												{meowStatus.permissionsSummaryLine}
											</div>
										)}
										{meowStatus?.workspaces && meowStatus.workspaces.length > 0 && (
											<label className="flex items-center gap-2 text-[11px]">
												<span className="text-muted-foreground">Workspace:</span>
												<select
													className="rounded border border-border/40 bg-background px-2 py-1 text-xs"
													data-testid="onboarding-meowacc-workspace-select"
													onChange={(e) => void handleSwitchWorkspace(e.target.value)}
													value={meowStatus.orgId ?? ""}>
													{meowStatus.workspaces.map((ws) => (
														<option key={ws.orgId} value={ws.orgId}>
															{ws.name} ({ws.tier.toUpperCase()})
														</option>
													))}
												</select>
											</label>
										)}
									</div>
								)}

								{deviceFlow?.userCode && (
									<div
										className="rounded border border-primary/40 bg-primary/10 p-2.5 flex flex-col gap-1.5"
										data-testid="onboarding-device-card">
										<div className="font-medium">Waiting for browser authorization…</div>
										<div>
											Verification Code:{" "}
											<code className="font-mono font-bold text-sm" data-testid="onboarding-device-usercode">
												{deviceFlow.userCode}
											</code>
										</div>
										<div className="flex items-center gap-2">
											<Button
												data-testid="onboarding-device-cancel-btn"
												onClick={() => void handleCancelDeviceFlow()}
												size="sm"
												variant="ghost">
												Cancel
											</Button>
										</div>
									</div>
								)}

								<div className="flex flex-wrap items-center gap-2">
									<Button
										data-testid="onboarding-meowacc-google-btn"
										disabled={busy}
										onClick={() => void handleStartDeviceFlow("google")}
										size="sm"
										variant="secondary">
										Continue with Google
									</Button>
									<Button
										data-testid="onboarding-meowacc-browser-btn"
										disabled={busy}
										onClick={() => void handleStartDeviceFlow(undefined)}
										size="sm"
										variant="ghost">
										Authorize in Browser (Device Code)
									</Button>
								</div>

								<div className="flex items-center gap-2 pt-1 border-t border-border/20">
									<button
										className={`rounded px-2 py-1 text-[11px] border cursor-pointer ${
											meowMode === "login" ? "border-primary bg-primary/10" : "border-border/30 bg-transparent"
										}`}
										data-testid="onboarding-meowacc-mode-login"
										onClick={() => setMeowMode("login")}
										type="button">
										Sign In
									</button>
									<button
										className={`rounded px-2 py-1 text-[11px] border cursor-pointer ${
											meowMode === "signup" ? "border-primary bg-primary/10" : "border-border/30 bg-transparent"
										}`}
										data-testid="onboarding-meowacc-mode-signup"
										onClick={() => setMeowMode("signup")}
										type="button">
										Create Account
									</button>
								</div>
								<input
									className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
									data-testid="onboarding-meowacc-email"
									onChange={(e) => setMeowEmail(e.target.value)}
									placeholder="Email"
									type="email"
									value={meowEmail}
								/>
								<input
									className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
									data-testid="onboarding-meowacc-password"
									onChange={(e) => setMeowPassword(e.target.value)}
									placeholder="Password"
									type="password"
									value={meowPassword}
								/>
								{meowMode === "signup" && (
									<div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
										<input
											className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
											data-testid="onboarding-meowacc-displayname"
											onChange={(e) => setMeowDisplayName(e.target.value)}
											placeholder="Display Name"
											type="text"
											value={meowDisplayName}
										/>
										<input
											className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
											data-testid="onboarding-meowacc-workspacename"
											onChange={(e) => setMeowWorkspaceName(e.target.value)}
											placeholder="Workspace Name"
											type="text"
											value={meowWorkspaceName}
										/>
										<select
											className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
											data-testid="onboarding-meowacc-tier"
											onChange={(e) => setMeowTier(e.target.value)}
											value={meowTier}>
											<option value="solo">Solo Maker</option>
											<option value="studio">Small Studio</option>
											<option value="enterprise">Enterprise</option>
										</select>
									</div>
								)}
								<input
									className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
									data-testid="onboarding-meowacc-endpoint"
									onChange={(e) => setMeowEndpoint(e.target.value)}
									placeholder="Custom endpoint URL (optional)"
									type="text"
									value={meowEndpoint}
								/>
								<div className="flex flex-col gap-1 text-[11px] rounded bg-accent/10 p-2">
									<label className="flex items-center gap-2 cursor-pointer">
										<input
											checked={acceptTerms}
											data-testid="onboarding-meowacc-terms"
											onChange={(e) => setAcceptTerms(e.target.checked)}
											type="checkbox"
										/>
										<span>Accept MEOW/ACC Terms of Service</span>
									</label>
									<label className="flex items-center gap-2 cursor-pointer">
										<input
											checked={acceptPrivacy}
											data-testid="onboarding-meowacc-privacy"
											onChange={(e) => setAcceptPrivacy(e.target.checked)}
											type="checkbox"
										/>
										<span>Accept Privacy Policy</span>
									</label>
									<label className="flex items-center gap-2 cursor-pointer">
										<input
											checked={acceptTelemetry}
											data-testid="onboarding-meowacc-telemetry"
											onChange={(e) => setAcceptTelemetry(e.target.checked)}
											type="checkbox"
										/>
										<span>Accept Structural Telemetry & Harness Trends Sync</span>
									</label>
								</div>
								<div className="flex items-center gap-2 pt-1">
									<Button
										data-testid="onboarding-meowacc-signin-btn"
										disabled={busy || !meowEmail.trim()}
										onClick={() => void handleMeowAccSignIn()}
										size="sm"
										variant="secondary">
										{meowMode === "signup" ? "Create & Sync MEOW/ACC" : "Sync MEOW/ACC Account"}
									</Button>
								</div>
							</div>
						)}

						<div className="flex justify-between pt-2">
							<Button onClick={() => setStep(1)} size="sm" variant="ghost">
								Back
							</Button>
							<Button data-testid="onboarding-next-2" onClick={() => setStep(3)} size="sm">
								Continue to Posture & Telemetry
							</Button>
						</div>
					</div>
	)
}
