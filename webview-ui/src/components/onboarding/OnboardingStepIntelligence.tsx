/** [LAYER: UI] */
import {
	CheckCircle2,
	Cloud,
	Copy,
	Cpu,
	ExternalLink,
	Eye,
	EyeOff,
	KeyRound,
	RefreshCw,
	ShieldCheck,
	X,
} from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { OnboardingRouteMeowAcc } from "./OnboardingRouteMeowAcc"
import {
	API_KEY_PROVIDERS,
	type DeviceFlowView,
	type IntelligenceRoute,
	LOCAL_PROVIDERS,
	type MeowAccStatusView,
	type OnboardingStatusPayload,
	getApiProviderOption,
	getLocalProviderOption,
} from "./onboardingTypes"

const ROUTE_CARDS = [
	{ id: "apikey", label: "API Key", hint: "BYOK · 8 providers", icon: KeyRound },
	{ id: "codex", label: "Codex OAuth", hint: "ChatGPT account", icon: ShieldCheck },
	{ id: "local", label: "Local AI", hint: "Zero-key · Private", icon: Cpu },
	{ id: "meowacc", label: "MEOW/ACC", hint: "Team & FinOps", icon: Cloud },
] as const

interface OnboardingStepIntelligenceProps {
	status: OnboardingStatusPayload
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
	handleSelectLocalProvider: (provider: string) => void
	localBaseUrl: string
	setLocalBaseUrl: (url: string) => void
	localUrlError: string | null
	localModel: string
	setLocalModel: (model: string) => void
	discoveredLocalModels: string[]
	probingLocal: boolean
	hasProbedLocal: boolean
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
	meowEndpointError: string | null
	deviceFlow: DeviceFlowView | null
	deviceSecondsLeft: number | null
	copiedCode: boolean
	handleStartDeviceFlow: (provider?: string) => Promise<void>
	handleCancelDeviceFlow: () => Promise<void>
	handleCopyDeviceCode: () => Promise<void>
	handleCopyText: (text: string, label: string) => Promise<void>
	handleOpenExternalUrl: (url: string) => Promise<void>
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
}

export function OnboardingStepIntelligence(props: OnboardingStepIntelligenceProps) {
	const {
		status,
		route,
		setRoute,
		apiProvider,
		setApiProvider,
		apiKey,
		setApiKey,
		apiModel,
		setApiModel,
		codexConnected,
		handleCodexSignIn,
		localProvider,
		handleSelectLocalProvider,
		localBaseUrl,
		setLocalBaseUrl,
		localUrlError,
		localModel,
		setLocalModel,
		discoveredLocalModels,
		probingLocal,
		hasProbedLocal,
		handleProbeLocalModels,
		meowConnected,
		handleCopyText,
		handleOpenExternalUrl,
		busy,
	} = props

	const [showApiKey, setShowApiKey] = useState(false)
	const [showAllLocalModels, setShowAllLocalModels] = useState(false)

	const activeApiOption = getApiProviderOption(apiProvider)
	const activeLocalOption = getLocalProviderOption(localProvider)
	const hasSavedKeyForSelected =
		Boolean(status.providerReadiness?.hasApiKey) && status.providerReadiness?.provider === apiProvider

	const inputClass =
		"w-full rounded-md border border-input-border bg-input-background px-2.5 py-1.5 text-xs text-input-foreground placeholder:text-input-placeholder focus:outline-none focus-visible:ring-1 focus-visible:ring-border"

	const visibleLocalModels = showAllLocalModels ? discoveredLocalModels : discoveredLocalModels.slice(0, 8)

	return (
		<section
			aria-label="Intelligence route"
			className="flex flex-col gap-3.5"
			data-testid="onboarding-panel-2"
			id="onboarding-panel-2"
			role="tabpanel">
			<div className="flex flex-col gap-1">
				<h2 className="m-0 text-sm font-semibold text-foreground">Choose how MEOWACC thinks</h2>
				<p className="m-0 text-xs text-description leading-relaxed">
					Connect your own API key, ChatGPT Codex OAuth, a zero-key local runtime, or a MEOW/ACC workspace.
				</p>
			</div>

			<div aria-label="Intelligence provider route" className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="radiogroup">
				{ROUTE_CARDS.map((card) => {
					const Icon = card.icon
					const active = route === card.id
					const connected =
						(card.id === "codex" && codexConnected) ||
						(card.id === "meowacc" && meowConnected) ||
						(card.id === "apikey" && Boolean(apiKey.trim() || hasSavedKeyForSelected))
					return (
						<button
							aria-checked={active}
							className={`relative flex flex-col items-start gap-1 rounded-md border p-2.5 text-left transition-colors duration-150 cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border ${
								active
									? "border-lumi bg-lumi/12 text-foreground"
									: "border-border-panel bg-input-background/25 text-description hover:text-foreground hover:bg-list-hover"
							}`}
							data-testid={`onboarding-route-${card.id}`}
							key={card.id}
							onClick={() => setRoute(card.id)}
							role="radio"
							type="button">
							<div className="flex w-full items-center justify-between gap-1">
								<Icon aria-hidden className={`size-3.5 shrink-0 ${active ? "text-lumi" : ""}`} />
								{connected && (
									<span
										aria-label="Connected"
										className="size-1.5 rounded-full bg-success shrink-0"
										title="Ready"
									/>
								)}
							</div>
							<span className="text-xs font-medium text-foreground truncate w-full">{card.label}</span>
							<span className="text-[10px] text-description truncate w-full">{card.hint}</span>
						</button>
					)
				})}
			</div>

			<div className="rounded-md border border-border-panel bg-input-background/20 p-3">
				{route === "apikey" && (
					<div className="flex flex-col gap-3 text-xs" data-testid="route-panel-apikey">
						<div className="flex flex-col gap-1">
							<div className="flex items-center justify-between gap-2">
								<label className="text-[11px] font-medium text-foreground" htmlFor="onboarding-apikey-provider">
									Provider
								</label>
								<button
									className="inline-flex items-center gap-1 text-[11px] text-link hover:underline bg-transparent border-0 p-0 cursor-pointer"
									data-testid="onboarding-apikey-portal-btn"
									onClick={() => void handleOpenExternalUrl(activeApiOption.portal)}
									type="button">
									Get key on {activeApiOption.portalLabel}
									<ExternalLink aria-hidden className="size-3" />
								</button>
							</div>
							<select
								className={inputClass}
								data-testid="onboarding-apikey-provider"
								id="onboarding-apikey-provider"
								onChange={(e) => setApiProvider(e.target.value)}
								value={apiProvider}>
								{API_KEY_PROVIDERS.map((p) => (
									<option key={p.id} value={p.id}>
										{p.label}
									</option>
								))}
							</select>
						</div>

						<div className="flex flex-col gap-1">
							<div className="flex items-center justify-between gap-2">
								<label className="text-[11px] font-medium text-foreground" htmlFor="onboarding-apikey-input">
									API Key
								</label>
								{hasSavedKeyForSelected && !apiKey.trim() ? (
									<span
										className="inline-flex items-center gap-1 text-[10px] font-medium text-success"
										data-testid="onboarding-apikey-saved-badge">
										<CheckCircle2 aria-hidden className="size-3" />
										Saved key detected
									</span>
								) : (
									<span className="text-[10px] text-description">Stored locally · encrypted (0o600)</span>
								)}
							</div>
							<div className="relative flex items-center">
								<input
									aria-describedby="onboarding-apikey-hint"
									autoComplete="off"
									className={`${inputClass} pr-14 font-mono`}
									data-testid="onboarding-apikey-input"
									id="onboarding-apikey-input"
									onChange={(e) => setApiKey(e.target.value)}
									placeholder={
										hasSavedKeyForSelected ? "Leave blank to keep existing key" : activeApiOption.keyPlaceholder
									}
									spellCheck={false}
									type={showApiKey ? "text" : "password"}
									value={apiKey}
								/>
								<div className="absolute right-1.5 flex items-center gap-0.5">
									{apiKey && (
										<button
											aria-label="Clear API key"
											className="rounded p-1 text-description hover:text-foreground cursor-pointer bg-transparent border-0"
											onClick={() => setApiKey("")}
											type="button">
											<X aria-hidden className="size-3" />
										</button>
									)}
									<button
										aria-label={showApiKey ? "Hide API key" : "Show API key"}
										className="rounded p-1 text-description hover:text-foreground cursor-pointer bg-transparent border-0"
										data-testid="onboarding-apikey-toggle-visibility"
										onClick={() => setShowApiKey((prev) => !prev)}
										type="button">
										{showApiKey ? <EyeOff aria-hidden className="size-3.5" /> : <Eye aria-hidden className="size-3.5" />}
									</button>
								</div>
							</div>
							<span className="text-[10px] text-description" id="onboarding-apikey-hint">
								Your key never leaves your machine except for direct requests to {activeApiOption.label}.
							</span>
						</div>

						<div className="flex flex-col gap-1.5">
							<label className="text-[11px] font-medium text-foreground" htmlFor="onboarding-apikey-model">
								Default Model ID <span className="font-normal text-description">(optional)</span>
							</label>
							<input
								className={inputClass}
								data-testid="onboarding-apikey-model"
								id="onboarding-apikey-model"
								onChange={(e) => setApiModel(e.target.value)}
								placeholder={`e.g. ${activeApiOption.recommendedModels[0]}`}
								type="text"
								value={apiModel}
							/>
							<div className="flex flex-wrap gap-1" data-testid="onboarding-apikey-model-chips">
								{activeApiOption.recommendedModels.map((modelId) => {
									const selected = apiModel.trim() === modelId
									return (
										<button
											className={`rounded-md border px-2 py-0.5 text-[10px] font-mono transition-colors cursor-pointer ${
												selected
													? "border-lumi bg-lumi/15 text-foreground font-medium"
													: "border-border-panel bg-background/60 text-description hover:text-foreground hover:border-lumi/40"
											}`}
											data-testid={`onboarding-apikey-chip-${modelId}`}
											key={modelId}
											onClick={() => setApiModel(modelId)}
											type="button">
											{modelId}
										</button>
									)
								})}
							</div>
						</div>
					</div>
				)}

				{route === "codex" && (
					<div className="flex flex-col gap-3 text-xs" data-testid="route-panel-codex">
						<div className="flex items-start justify-between gap-2">
							<div className="flex flex-col gap-1">
								<span className="font-medium text-foreground">ChatGPT Plus / Pro / Team OAuth</span>
								<p className="m-0 text-[11px] text-description leading-relaxed">
									Use your existing ChatGPT subscription through the local Codex OAuth browser handshake — no separate
									API billing key required.
								</p>
							</div>
							{codexConnected && (
								<span className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success shrink-0">
									<CheckCircle2 aria-hidden className="size-3" />
									Connected
								</span>
							)}
						</div>
						<div className="flex items-center gap-2">
							<Button
								data-testid="onboarding-codex-signin"
								disabled={busy}
								onClick={() => void handleCodexSignIn()}
								size="sm"
								variant={codexConnected ? "outline" : "secondary"}>
								<ShieldCheck aria-hidden className="size-3.5" />
								{codexConnected ? "Codex OAuth Connected (Reconnect)" : "Sign in with ChatGPT / Codex"}
							</Button>
						</div>
					</div>
				)}

				{route === "local" && (
					<div className="flex flex-col gap-3 text-xs" data-testid="route-panel-local">
						<p className="m-0 text-[11px] text-description leading-relaxed">
							Zero-key local inference. Code stays on your machine with no external API key required.
						</p>
						<div className="flex flex-col gap-1">
							<label className="text-[11px] font-medium text-foreground" htmlFor="onboarding-local-provider">
								Local Runtime
							</label>
							<select
								className={inputClass}
								data-testid="onboarding-local-provider"
								id="onboarding-local-provider"
								onChange={(e) => {
									setShowAllLocalModels(false)
									handleSelectLocalProvider(e.target.value)
								}}
								value={localProvider}>
								{LOCAL_PROVIDERS.map((p) => (
									<option key={p.id} value={p.id}>
										{p.label}
									</option>
								))}
							</select>
						</div>

						<div className="flex flex-col gap-1">
							<div className="flex items-center justify-between gap-2">
								<label className="text-[11px] font-medium text-foreground" htmlFor="onboarding-local-url">
									Endpoint URL
								</label>
								{localBaseUrl.trim() !== activeLocalOption.defaultUrl && (
									<button
										className="text-[10px] text-link hover:underline bg-transparent border-0 p-0 cursor-pointer"
										onClick={() => setLocalBaseUrl(activeLocalOption.defaultUrl)}
										type="button">
										Reset default
									</button>
								)}
							</div>
							<input
								aria-invalid={Boolean(localUrlError)}
								className={`${inputClass} font-mono ${localUrlError ? "border-error" : ""}`}
								data-testid="onboarding-local-url"
								id="onboarding-local-url"
								onChange={(e) => setLocalBaseUrl(e.target.value)}
								placeholder={activeLocalOption.defaultUrl}
								type="url"
								value={localBaseUrl}
							/>
							{localUrlError && (
								<span className="text-[11px] text-error" data-testid="onboarding-local-url-error" role="alert">
									{localUrlError}
								</span>
							)}
						</div>

						<div className="flex flex-col gap-1.5">
							<label className="text-[11px] font-medium text-foreground" htmlFor="onboarding-local-model">
								Model Name <span className="font-normal text-description">(optional)</span>
							</label>
							<div className="flex items-center gap-1.5">
								<input
									className={`${inputClass} flex-1 font-mono`}
									data-testid="onboarding-local-model"
									id="onboarding-local-model"
									onChange={(e) => setLocalModel(e.target.value)}
									placeholder={`e.g. ${activeLocalOption.modelHint}`}
									type="text"
									value={localModel}
								/>
								<Button
									className="shrink-0"
									data-testid="onboarding-local-probe-btn"
									disabled={probingLocal || Boolean(localUrlError)}
									onClick={() => void handleProbeLocalModels()}
									size="sm"
									variant="secondary">
									<RefreshCw aria-hidden className={`size-3 ${probingLocal ? "animate-spin" : ""}`} />
									{probingLocal ? "Probing…" : "Probe Models"}
								</Button>
							</div>
						</div>

						{discoveredLocalModels.length > 0 && (
							<div className="flex flex-col gap-1.5" data-testid="onboarding-local-discovered">
								<div className="flex flex-wrap gap-1">
									{visibleLocalModels.map((m) => (
										<button
											className={`rounded-md px-2 py-0.5 text-[10px] font-mono border transition-colors cursor-pointer ${
												localModel === m
													? "border-lumi bg-lumi/15 text-foreground font-medium"
													: "border-border-panel bg-background/60 text-description hover:text-foreground"
											}`}
											data-testid={`onboarding-local-chip-${m}`}
											key={m}
											onClick={() => setLocalModel(m)}
											type="button">
											{m}
										</button>
									))}
								</div>
								{discoveredLocalModels.length > 8 && (
									<button
										className="self-start text-[11px] text-link hover:underline bg-transparent border-0 p-0 cursor-pointer"
										onClick={() => setShowAllLocalModels((prev) => !prev)}
										type="button">
										{showAllLocalModels
											? "Show fewer models"
											: `Show all ${discoveredLocalModels.length} discovered models`}
									</button>
								)}
							</div>
						)}

						{hasProbedLocal && discoveredLocalModels.length === 0 && !probingLocal && (
							<div
								className="rounded-md border border-border-panel bg-background/70 p-2.5 flex flex-col gap-1.5 text-[11px]"
								data-testid="onboarding-local-empty-hint">
								<span className="text-description">
									No models detected on {activeLocalOption.label}. Start your local server and pull a coding model:
								</span>
								<div className="flex items-center justify-between gap-2 rounded bg-code-block-background px-2 py-1 border border-border-panel/60">
									<code className="font-mono text-[10px] text-foreground truncate">{activeLocalOption.startHint}</code>
									<button
										aria-label="Copy startup command"
										className="shrink-0 rounded p-1 text-description hover:text-foreground cursor-pointer bg-transparent border-0"
										onClick={() => void handleCopyText(activeLocalOption.startHint, "Command")}
										type="button">
										<Copy aria-hidden className="size-3" />
									</button>
								</div>
							</div>
						)}
					</div>
				)}

				{route === "meowacc" && <OnboardingRouteMeowAcc {...props} />}
			</div>
		</section>
	)
}
