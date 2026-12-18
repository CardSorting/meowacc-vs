/** [LAYER: UI] */
import { Check, ChevronDown, ChevronRight, Clock, Copy, ExternalLink, Eye, EyeOff, RefreshCw } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
	type DeviceFlowView,
	type MeowAccStatusView,
	formatRemainingSeconds,
} from "./onboardingTypes"

interface OnboardingRouteMeowAccProps {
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
	acceptTerms: boolean
	setAcceptTerms: (value: boolean) => void
	acceptPrivacy: boolean
	setAcceptPrivacy: (value: boolean) => void
	acceptTelemetry: boolean
	setAcceptTelemetry: (value: boolean) => void
	busy: boolean
	handleStartDeviceFlow: (provider?: string) => Promise<void>
	handleCancelDeviceFlow: () => Promise<void>
	handleCopyDeviceCode: () => Promise<void>
	handleOpenExternalUrl: (url: string) => Promise<void>
	handleSyncEntitlement: () => Promise<void>
	handleSwitchWorkspace: (orgId: string) => Promise<void>
	handleSignOutMeowAcc: () => Promise<void>
	handleMeowAccSignIn: () => Promise<void>
}

export function OnboardingRouteMeowAcc(props: OnboardingRouteMeowAccProps) {
	const {
		meowConnected,
		meowStatus,
		meowMode,
		setMeowMode,
		meowEmail,
		setMeowEmail,
		meowPassword,
		setMeowPassword,
		meowDisplayName,
		setMeowDisplayName,
		meowWorkspaceName,
		setMeowWorkspaceName,
		meowTier,
		setMeowTier,
		meowEndpoint,
		setMeowEndpoint,
		meowEndpointError,
		deviceFlow,
		deviceSecondsLeft,
		copiedCode,
		acceptTerms,
		setAcceptTerms,
		acceptPrivacy,
		setAcceptPrivacy,
		acceptTelemetry,
		setAcceptTelemetry,
		busy,
		handleStartDeviceFlow,
		handleCancelDeviceFlow,
		handleCopyDeviceCode,
		handleOpenExternalUrl,
		handleSyncEntitlement,
		handleSwitchWorkspace,
		handleSignOutMeowAcc,
		handleMeowAccSignIn,
	} = props

	const [showPassword, setShowPassword] = useState(false)
	const [showAdvancedEndpoint, setShowAdvancedEndpoint] = useState(Boolean(meowEndpoint))

	const inputClass =
		"w-full rounded-md border border-input-border bg-input-background px-2.5 py-1.5 text-xs text-input-foreground placeholder:text-input-placeholder focus:outline-none focus-visible:ring-1 focus-visible:ring-border"

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="route-panel-meowacc">
			{meowConnected && (
				<div
					className="rounded-md border border-success/35 bg-success/10 p-3 flex flex-col gap-2"
					data-testid="onboarding-meowacc-connected-card">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex items-center gap-1.5 min-w-0">
							<span className="size-2 shrink-0 rounded-full bg-success" />
							<span className="font-medium text-foreground truncate">
								Signed in: {meowStatus?.displayName ?? meowStatus?.orgName ?? "MEOW/ACC"}
							</span>
							{meowStatus?.planTier && (
								<span className="rounded border border-success/40 bg-background/60 px-1.5 py-0.5 text-[10px] font-medium uppercase text-foreground">
									{meowStatus.planTier}
								</span>
							)}
						</div>
						<div className="flex items-center gap-1 shrink-0">
							<Button
								data-testid="onboarding-meowacc-sync-btn"
								disabled={busy}
								onClick={() => void handleSyncEntitlement()}
								size="xs"
								variant="ghost">
								<RefreshCw aria-hidden className={`size-3 ${busy ? "animate-spin" : ""}`} />
								Sync
							</Button>
							<Button
								data-testid="onboarding-meowacc-signout-btn"
								disabled={busy}
								onClick={() => void handleSignOutMeowAcc()}
								size="xs"
								variant="ghost">
								Sign Out
							</Button>
						</div>
					</div>
					{meowStatus?.seatStatus?.toLowerCase() === "suspended" && (
						<div
							className="rounded border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-[11px] text-warning"
							data-testid="onboarding-seat-suspended"
							role="alert">
							Seat is currently suspended in MEOW/ACC. Switch to an active workspace or contact your owner.
						</div>
					)}
					{meowStatus?.permissionsSummaryLine && (
						<div className="text-[11px] text-description" data-testid="onboarding-meowacc-perms">
							{meowStatus.permissionsSummaryLine}
						</div>
					)}
					{meowStatus?.workspaces && meowStatus.workspaces.length > 0 && (
						<label className="flex items-center gap-2 text-[11px]">
							<span className="text-description shrink-0">Workspace</span>
							<select
								className={inputClass}
								data-testid="onboarding-meowacc-workspace-select"
								disabled={busy}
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
					className="rounded-md border border-lumi/45 bg-lumi/10 p-3 flex flex-col gap-2"
					data-testid="onboarding-device-card"
					role="status">
					<div className="flex items-center justify-between gap-2">
						<span className="font-medium text-foreground">Waiting for browser authorization…</span>
						{deviceSecondsLeft !== null && (
							<span
								className="inline-flex items-center gap-1 text-[10px] font-mono tabular-nums text-description"
								data-testid="onboarding-device-countdown">
								<Clock aria-hidden className="size-3" />
								{formatRemainingSeconds(deviceSecondsLeft)}
							</span>
						)}
					</div>
					<div className="flex items-center justify-between gap-2 rounded border border-border-panel bg-background px-2.5 py-1.5">
						<div className="flex items-center gap-2 min-w-0">
							<span className="text-[11px] text-description">Code:</span>
							<code
								className="font-mono font-bold text-sm tracking-wider text-foreground select-all"
								data-testid="onboarding-device-usercode">
								{deviceFlow.userCode}
							</code>
						</div>
						<Button
							data-testid="onboarding-device-copy-btn"
							onClick={() => void handleCopyDeviceCode()}
							size="xs"
							variant="secondary">
							{copiedCode ? <Check aria-hidden className="size-3" /> : <Copy aria-hidden className="size-3" />}
							{copiedCode ? "Copied" : "Copy"}
						</Button>
					</div>
					<div className="flex flex-wrap items-center justify-between gap-2">
						{deviceFlow.verificationUri ? (
							<Button
								data-testid="onboarding-device-open-btn"
								onClick={() => void handleOpenExternalUrl(deviceFlow.verificationUri!)}
								size="xs"
								variant="secondary">
								<ExternalLink aria-hidden className="size-3" />
								Open Verification Page
							</Button>
						) : (
							<span />
						)}
						<Button
							data-testid="onboarding-device-cancel-btn"
							onClick={() => void handleCancelDeviceFlow()}
							size="xs"
							variant="ghost">
							Cancel
						</Button>
					</div>
				</div>
			)}

			<div className="flex flex-col gap-2">
				<span className="text-[11px] font-medium text-description">Quick browser sign-in</span>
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
						variant="outline">
						Authorize in Browser (Device Code)
					</Button>
				</div>
			</div>

			<form
				className="flex flex-col gap-2.5 pt-2.5 border-t border-border-panel/70"
				onSubmit={(e) => {
					e.preventDefault()
					if (!busy && meowEmail.trim()) {
						void handleMeowAccSignIn()
					}
				}}>
				<div className="inline-flex rounded-md border border-border-panel p-0.5 bg-input-background/40 self-start">
					<button
						aria-pressed={meowMode === "login"}
						className={`rounded px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
							meowMode === "login"
								? "bg-lumi text-lumi-foreground font-medium"
								: "bg-transparent text-description hover:text-foreground"
						}`}
						data-testid="onboarding-meowacc-mode-login"
						onClick={() => setMeowMode("login")}
						type="button">
						Sign In
					</button>
					<button
						aria-pressed={meowMode === "signup"}
						className={`rounded px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
							meowMode === "signup"
								? "bg-lumi text-lumi-foreground font-medium"
								: "bg-transparent text-description hover:text-foreground"
						}`}
						data-testid="onboarding-meowacc-mode-signup"
						onClick={() => setMeowMode("signup")}
						type="button">
						Create Account
					</button>
				</div>

				<div className="grid grid-cols-1 gap-2">
					<input
						autoComplete="email"
						className={inputClass}
						data-testid="onboarding-meowacc-email"
						onChange={(e) => setMeowEmail(e.target.value)}
						placeholder="Email address"
						type="email"
						value={meowEmail}
					/>
					<div className="relative">
						<input
							autoComplete="off"
							className={`${inputClass} pr-8`}
							data-testid="onboarding-meowacc-password"
							onChange={(e) => setMeowPassword(e.target.value)}
							placeholder="Password"
							type={showPassword ? "text" : "password"}
							value={meowPassword}
						/>
						<button
							aria-label={showPassword ? "Hide password" : "Show password"}
							className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-description hover:text-foreground cursor-pointer bg-transparent border-0"
							onClick={() => setShowPassword((prev) => !prev)}
							type="button">
							{showPassword ? <EyeOff aria-hidden className="size-3.5" /> : <Eye aria-hidden className="size-3.5" />}
						</button>
					</div>
				</div>

				{meowMode === "signup" && (
					<div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
						<input
							className={inputClass}
							data-testid="onboarding-meowacc-displayname"
							onChange={(e) => setMeowDisplayName(e.target.value)}
							placeholder="Display Name"
							type="text"
							value={meowDisplayName}
						/>
						<input
							className={inputClass}
							data-testid="onboarding-meowacc-workspacename"
							onChange={(e) => setMeowWorkspaceName(e.target.value)}
							placeholder="Workspace Name"
							type="text"
							value={meowWorkspaceName}
						/>
						<select
							className={inputClass}
							data-testid="onboarding-meowacc-tier"
							onChange={(e) => setMeowTier(e.target.value)}
							value={meowTier}>
							<option value="solo">Solo Maker</option>
							<option value="studio">Small Studio</option>
							<option value="enterprise">Enterprise</option>
						</select>
					</div>
				)}

				<div className="flex flex-col gap-1.5">
					<button
						aria-expanded={showAdvancedEndpoint}
						className="inline-flex items-center gap-1 self-start text-[11px] text-description hover:text-foreground bg-transparent border-0 p-0 cursor-pointer"
						data-testid="onboarding-meowacc-advanced-toggle"
						onClick={() => setShowAdvancedEndpoint((prev) => !prev)}
						type="button">
						{showAdvancedEndpoint ? <ChevronDown aria-hidden className="size-3" /> : <ChevronRight aria-hidden className="size-3" />}
						Custom self-hosted endpoint (optional)
					</button>
					{showAdvancedEndpoint && (
						<div className="flex flex-col gap-1">
							<input
								aria-invalid={Boolean(meowEndpointError)}
								className={`${inputClass} ${meowEndpointError ? "border-error" : ""}`}
								data-testid="onboarding-meowacc-endpoint"
								onChange={(e) => setMeowEndpoint(e.target.value)}
								placeholder="https://meowacc.company.internal"
								type="url"
								value={meowEndpoint}
							/>
							{meowEndpointError && (
								<span className="text-[11px] text-error" role="alert">
									{meowEndpointError}
								</span>
							)}
						</div>
					)}
				</div>

				<div className="flex flex-col gap-1.5 text-[11px] rounded-md border border-border-panel/80 bg-input-background/25 p-2.5">
					<label className="flex items-center gap-2 cursor-pointer text-foreground">
						<input
							checked={acceptTerms}
							className="accent-lumi"
							data-testid="onboarding-meowacc-terms"
							onChange={(e) => setAcceptTerms(e.target.checked)}
							type="checkbox"
						/>
						<span>Accept MEOW/ACC Terms of Service</span>
					</label>
					<label className="flex items-center gap-2 cursor-pointer text-foreground">
						<input
							checked={acceptPrivacy}
							className="accent-lumi"
							data-testid="onboarding-meowacc-privacy"
							onChange={(e) => setAcceptPrivacy(e.target.checked)}
							type="checkbox"
						/>
						<span>Accept Privacy Policy</span>
					</label>
					<label className="flex items-center gap-2 cursor-pointer text-foreground">
						<input
							checked={acceptTelemetry}
							className="accent-lumi"
							data-testid="onboarding-meowacc-telemetry"
							onChange={(e) => setAcceptTelemetry(e.target.checked)}
							type="checkbox"
						/>
						<span>Accept Structural Telemetry & Harness Trends Sync</span>
					</label>
				</div>

				<div className="flex items-center gap-2">
					<Button
						data-testid="onboarding-meowacc-signin-btn"
						disabled={busy || !meowEmail.trim() || Boolean(meowEndpointError)}
						size="sm"
						type="submit"
						variant="secondary">
						{meowMode === "signup" ? "Create & Sync MEOW/ACC" : "Sync MEOW/ACC Account"}
					</Button>
				</div>
			</form>
		</div>
	)
}
