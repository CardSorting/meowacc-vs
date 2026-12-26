/** [LAYER: UI] */
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { MeowAccDeviceStartRequest, MeowAccSignInRequest } from "@shared/proto/dietcode/runtime"
import { VSCodeButton, VSCodeLink } from "@vscode/webview-ui-toolkit/react"
import { Check, Copy, ExternalLink, Eye, EyeOff } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { safeParseRuntimeJson } from "@/components/sovereign/types"
import { useMountedRef } from "@/components/sovereign/useMountedRef"
import { MEOWACC_URLS } from "@/constants"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { RuntimeServiceClient, UiServiceClient } from "@/services/grpc-client"
import { copyToClipboard } from "@/utils/clipboard"
import DietCodeLogoVariable from "../../assets/DietCodeLogoVariable"

interface DeviceFlowInfo {
	userCode?: string
	verificationUri?: string
	authProvider?: string
	status?: string
}

export const AccountWelcomeView = () => {
	const mountedRef = useMountedRef()
	const { environment } = useExtensionState()
	const [mode, setMode] = useState<"login" | "signup">("login")
	const [email, setEmail] = useState("")
	const [password, setPassword] = useState("")
	const [displayName, setDisplayName] = useState("")
	const [workspaceName, setWorkspaceName] = useState("")
	const [tier, setTier] = useState("solo")
	const [acceptTerms, setAcceptTerms] = useState(false)
	const [acceptPrivacy, setAcceptPrivacy] = useState(false)
	const [acceptTelemetry, setAcceptTelemetry] = useState(false)
	const [deviceFlow, setDeviceFlow] = useState<DeviceFlowInfo | null>(null)
	const [busy, setBusy] = useState(false)
	const [feedback, setFeedback] = useState<string | null>(null)
	const [showPassword, setShowPassword] = useState(false)
	const [copiedCode, setCopiedCode] = useState(false)

	useEffect(() => {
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
				if (ev.eventType === "meowacc.device") {
					try {
						const payload = JSON.parse(ev.payloadJson) as DeviceFlowInfo
						if (payload.status === "waiting") {
							setDeviceFlow(payload)
						} else {
							setDeviceFlow(null)
							if (payload.status === "expired") {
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
	}, [mountedRef])

	const startDevice = useCallback(
		async (provider?: string) => {
			setBusy(true)
			setFeedback(null)
			try {
				const res = await RuntimeServiceClient.startMeowAccDeviceFlow(
					MeowAccDeviceStartRequest.create({ provider }),
				)
				if (!mountedRef.current) return
				const parsed = safeParseRuntimeJson<DeviceFlowInfo>(res, {})
				if (parsed.userCode) {
					setDeviceFlow({ ...parsed, status: "waiting" })
				} else if (!res.ok) {
					setFeedback(res.error || "Could not start device authorization.")
				}
			} catch (err) {
				if (mountedRef.current) {
					setFeedback(err instanceof Error ? err.message : "Could not start device authorization.")
				}
			} finally {
				if (mountedRef.current) setBusy(false)
			}
		},
		[mountedRef],
	)

	const cancelDevice = useCallback(async () => {
		try {
			await RuntimeServiceClient.cancelMeowAccDeviceFlow(EmptyRequest.create({}))
		} catch {
			// Still clear local pending device card
		} finally {
			if (mountedRef.current) setDeviceFlow(null)
		}
	}, [mountedRef])

	const handleCopyCode = useCallback(async () => {
		if (!deviceFlow?.userCode) return
		const ok = await copyToClipboard(deviceFlow.userCode)
		if (!mountedRef.current) return
		if (ok) {
			setCopiedCode(true)
			setTimeout(() => {
				if (mountedRef.current) setCopiedCode(false)
			}, 1800)
		}
	}, [deviceFlow?.userCode, mountedRef])

	const handleOpenUrl = useCallback(async (url: string) => {
		await UiServiceClient.openUrl(StringRequest.create({ value: url })).catch(() => undefined)
	}, [])

	const handleSubmitCredentials = useCallback(async () => {
		if (!acceptTerms || !acceptPrivacy || !acceptTelemetry) {
			setFeedback("Accept Terms of Service, Privacy Policy, and Structural Telemetry Agreement to continue.")
			return
		}
		setBusy(true)
		setFeedback(null)
		try {
			const res = await RuntimeServiceClient.signInMeowAcc(
				MeowAccSignInRequest.create({
					mode,
					email: email.trim(),
					password,
					displayName: mode === "signup" ? displayName.trim() || undefined : undefined,
					workspaceName: mode === "signup" ? workspaceName.trim() || undefined : undefined,
					tier: mode === "signup" ? tier : undefined,
					acceptTerms,
					acceptPrivacy,
					acceptTelemetry,
				}),
			)
			if (!mountedRef.current) return
			if (!res.ok) {
				setFeedback(res.error || "MEOW/ACC sign-in failed.")
			}
		} catch (err) {
			if (mountedRef.current) {
				setFeedback(err instanceof Error ? err.message : "MEOW/ACC sign-in failed.")
			}
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [acceptPrivacy, acceptTelemetry, acceptTerms, displayName, email, mode, mountedRef, password, tier, workspaceName])

	return (
		<div className="flex flex-col items-center gap-3 pb-4" data-testid="account-welcome-view">
			<DietCodeLogoVariable className="size-14 mb-1" environment={environment} />

			<p className="text-center text-xs m-0">
				Sign in to <strong>MEOW/ACC</strong> to sync your team workspace, tier permissions, FinOps CreditWatch, and
				Harness Trends.
			</p>

			<div className="w-full flex flex-col gap-2">
				<VSCodeButton
					className="w-full"
					data-testid="account-google-signin-btn"
					disabled={busy}
					onClick={() => void startDevice("google")}>
					Continue with Google
				</VSCodeButton>
				<VSCodeButton
					appearance="secondary"
					className="w-full"
					data-testid="account-device-signin-btn"
					disabled={busy}
					onClick={() => void startDevice(undefined)}>
					Authorize in Browser (Device Code)
				</VSCodeButton>
			</div>

			{deviceFlow?.userCode && (
				<div
					className="w-full rounded-md border border-lumi/45 bg-lumi/10 p-3 text-xs flex flex-col gap-2"
					data-testid="account-device-card"
					role="status">
					<div className="font-medium text-foreground">Waiting for browser authorization…</div>
					<div className="flex items-center justify-between gap-2 rounded border border-border-panel bg-background px-2.5 py-1.5">
						<div className="flex items-center gap-1.5 min-w-0">
							<span className="text-[11px] text-description">Code:</span>
							<code className="font-mono font-bold text-sm tracking-wider select-all">{deviceFlow.userCode}</code>
						</div>
						<button
							className="inline-flex items-center gap-1 rounded border border-border-panel bg-input-background px-2 py-0.5 text-[11px] text-foreground hover:bg-list-hover cursor-pointer"
							data-testid="account-device-copy-btn"
							onClick={() => void handleCopyCode()}
							type="button">
							{copiedCode ? <Check aria-hidden className="size-3" /> : <Copy aria-hidden className="size-3" />}
							{copiedCode ? "Copied" : "Copy"}
						</button>
					</div>
					<div className="flex flex-wrap items-center justify-between gap-2">
						{deviceFlow.verificationUri && (
							<button
								className="inline-flex items-center gap-1 text-[11px] text-link hover:underline bg-transparent border-0 p-0 cursor-pointer"
								onClick={() => void handleOpenUrl(deviceFlow.verificationUri!)}
								type="button">
								Open Verification Page
								<ExternalLink aria-hidden className="size-3" />
							</button>
						)}
						<VSCodeButton appearance="secondary" onClick={() => void cancelDevice()}>
							Cancel
						</VSCodeButton>
					</div>
				</div>
			)}

			<form
				className="w-full rounded-md border border-border-panel p-3 flex flex-col gap-2 text-xs"
				onSubmit={(e) => {
					e.preventDefault()
					if (!busy && email.trim() && password) {
						void handleSubmitCredentials()
					}
				}}>
				<div className="flex gap-1.5">
					<button
						aria-pressed={mode === "login"}
						className={`flex-1 rounded py-1 border cursor-pointer text-[11px] ${
							mode === "login"
								? "border-lumi bg-lumi/12 text-foreground font-medium"
								: "border-border-panel bg-transparent text-description hover:text-foreground"
						}`}
						onClick={() => setMode("login")}
						type="button">
						Sign In
					</button>
					<button
						aria-pressed={mode === "signup"}
						className={`flex-1 rounded py-1 border cursor-pointer text-[11px] ${
							mode === "signup"
								? "border-lumi bg-lumi/12 text-foreground font-medium"
								: "border-border-panel bg-transparent text-description hover:text-foreground"
						}`}
						onClick={() => setMode("signup")}
						type="button">
						Create Account
					</button>
				</div>

				<input
					autoComplete="email"
					className="rounded border border-input-border bg-input-background px-2 py-1.5 text-xs text-input-foreground placeholder:text-input-placeholder"
					data-testid="account-email-input"
					onChange={(e) => setEmail(e.target.value)}
					placeholder="Email"
					type="email"
					value={email}
				/>
				<div className="relative">
					<input
						autoComplete="off"
						className="w-full rounded border border-input-border bg-input-background px-2 py-1.5 pr-8 text-xs text-input-foreground placeholder:text-input-placeholder"
						data-testid="account-password-input"
						onChange={(e) => setPassword(e.target.value)}
						placeholder="Password"
						type={showPassword ? "text" : "password"}
						value={password}
					/>
					<button
						aria-label={showPassword ? "Hide password" : "Show password"}
						className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-description hover:text-foreground cursor-pointer bg-transparent border-0"
						onClick={() => setShowPassword((prev) => !prev)}
						type="button">
						{showPassword ? <EyeOff aria-hidden className="size-3.5" /> : <Eye aria-hidden className="size-3.5" />}
					</button>
				</div>

				{mode === "signup" && (
					<>
						<input
							className="rounded border border-input-border bg-input-background px-2 py-1.5 text-xs text-input-foreground placeholder:text-input-placeholder"
							onChange={(e) => setDisplayName(e.target.value)}
							placeholder="Display Name (optional)"
							type="text"
							value={displayName}
						/>
						<input
							className="rounded border border-input-border bg-input-background px-2 py-1.5 text-xs text-input-foreground placeholder:text-input-placeholder"
							onChange={(e) => setWorkspaceName(e.target.value)}
							placeholder="Workspace / Studio Name (optional)"
							type="text"
							value={workspaceName}
						/>
						<select
							className="rounded border border-input-border bg-input-background px-2 py-1.5 text-xs text-input-foreground"
							onChange={(e) => setTier(e.target.value)}
							value={tier}>
							<option value="solo">Solo Maker</option>
							<option value="studio">Small Studio</option>
							<option value="enterprise">Enterprise</option>
						</select>
					</>
				)}

				<label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
					<input checked={acceptTerms} className="accent-lumi" onChange={(e) => setAcceptTerms(e.target.checked)} type="checkbox" />
					<span>Accept Terms of Service</span>
				</label>
				<label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
					<input checked={acceptPrivacy} className="accent-lumi" onChange={(e) => setAcceptPrivacy(e.target.checked)} type="checkbox" />
					<span>Accept Privacy Policy</span>
				</label>
				<label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
					<input checked={acceptTelemetry} className="accent-lumi" onChange={(e) => setAcceptTelemetry(e.target.checked)} type="checkbox" />
					<span>Accept Structural Telemetry Agreement</span>
				</label>

				{feedback && (
					<div aria-live="polite" className="text-[11px] text-warning" data-testid="account-welcome-feedback" role="alert">
						{feedback}
					</div>
				)}

				<VSCodeButton
					className="w-full"
					data-testid="account-credentials-submit-btn"
					disabled={busy || !email.trim() || !password}
					onClick={() => void handleSubmitCredentials()}
					type="button">
					{mode === "signup" ? "Create MEOW/ACC Account" : "Sign In to MEOW/ACC"}
				</VSCodeButton>
			</form>

			<VSCodeButton
				appearance="secondary"
				className="w-full"
				onClick={() => window.dispatchEvent(new CustomEvent("meowacc:open-onboarding"))}>
				Open Sovereign Onboarding Wizard
			</VSCodeButton>

			<button
				className="inline-flex items-center justify-center gap-1 text-[11px] text-link hover:underline bg-transparent border-0 p-0 cursor-pointer"
				onClick={() => void handleOpenUrl(MEOWACC_URLS.PRICING)}
				type="button">
				Compare Classic ($0) &amp; Native Mac ($8/mo) on meowacc.com
				<ExternalLink aria-hidden className="size-3" />
			</button>

			<p className="text-(--vscode-descriptionForeground) text-xs text-center m-0">
				By continuing, you agree to the <VSCodeLink href="https://meowacc.com/terms">Terms of Service</VSCodeLink> and{" "}
				<VSCodeLink href="https://meowacc.com/privacy">Privacy Policy</VSCodeLink>.
			</p>
		</div>
	)
}
