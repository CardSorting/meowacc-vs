/** [LAYER: UI] */
import { EmptyRequest } from "@shared/proto/dietcode/common"
import { MeowAccDeviceStartRequest, MeowAccSignInRequest } from "@shared/proto/dietcode/runtime"
import { VSCodeButton, VSCodeLink } from "@vscode/webview-ui-toolkit/react"
import { useCallback, useEffect, useState } from "react"
import { safeParseRuntimeJson } from "@/components/sovereign/types"
import { useMountedRef } from "@/components/sovereign/useMountedRef"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { RuntimeServiceClient } from "@/services/grpc-client"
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
		await RuntimeServiceClient.cancelMeowAccDeviceFlow(EmptyRequest.create({})).catch(() => undefined)
		if (mountedRef.current) setDeviceFlow(null)
	}, [mountedRef])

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
					className="w-full rounded border border-primary/40 bg-primary/10 p-2.5 text-xs flex flex-col gap-1.5"
					data-testid="account-device-card">
					<div className="font-medium">Waiting for browser authorization…</div>
					<div>
						User Code: <code className="font-mono font-bold text-sm">{deviceFlow.userCode}</code>
					</div>
					{deviceFlow.verificationUri && (
						<VSCodeLink href={deviceFlow.verificationUri}>Open Verification Page</VSCodeLink>
					)}
					<VSCodeButton appearance="secondary" onClick={() => void cancelDevice()}>
						Cancel
					</VSCodeButton>
				</div>
			)}

			<div className="w-full rounded border border-border/30 p-2.5 flex flex-col gap-2 text-xs">
				<div className="flex gap-1.5">
					<button
						className={`flex-1 rounded py-1 border cursor-pointer text-[11px] ${
							mode === "login" ? "border-primary bg-primary/10 font-medium" : "border-border/30 bg-transparent"
						}`}
						onClick={() => setMode("login")}
						type="button">
						Sign In
					</button>
					<button
						className={`flex-1 rounded py-1 border cursor-pointer text-[11px] ${
							mode === "signup" ? "border-primary bg-primary/10 font-medium" : "border-border/30 bg-transparent"
						}`}
						onClick={() => setMode("signup")}
						type="button">
						Create Account
					</button>
				</div>

				<input
					className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
					data-testid="account-email-input"
					onChange={(e) => setEmail(e.target.value)}
					placeholder="Email"
					type="email"
					value={email}
				/>
				<input
					className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
					data-testid="account-password-input"
					onChange={(e) => setPassword(e.target.value)}
					placeholder="Password"
					type="password"
					value={password}
				/>

				{mode === "signup" && (
					<>
						<input
							className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
							onChange={(e) => setDisplayName(e.target.value)}
							placeholder="Display Name (optional)"
							type="text"
							value={displayName}
						/>
						<input
							className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
							onChange={(e) => setWorkspaceName(e.target.value)}
							placeholder="Workspace / Studio Name (optional)"
							type="text"
							value={workspaceName}
						/>
						<select
							className="rounded border border-border/40 bg-background px-2 py-1.5 text-xs"
							onChange={(e) => setTier(e.target.value)}
							value={tier}>
							<option value="solo">Solo Maker</option>
							<option value="studio">Small Studio</option>
							<option value="enterprise">Enterprise</option>
						</select>
					</>
				)}

				<label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
					<input checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} type="checkbox" />
					<span>Accept Terms of Service</span>
				</label>
				<label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
					<input checked={acceptPrivacy} onChange={(e) => setAcceptPrivacy(e.target.checked)} type="checkbox" />
					<span>Accept Privacy Policy</span>
				</label>
				<label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
					<input checked={acceptTelemetry} onChange={(e) => setAcceptTelemetry(e.target.checked)} type="checkbox" />
					<span>Accept Structural Telemetry Agreement</span>
				</label>

				{feedback && (
					<div className="text-[11px] text-amber-400" data-testid="account-welcome-feedback">
						{feedback}
					</div>
				)}

				<VSCodeButton
					className="w-full"
					data-testid="account-credentials-submit-btn"
					disabled={busy || !email.trim() || !password}
					onClick={() => void handleSubmitCredentials()}>
					{mode === "signup" ? "Create MEOW/ACC Account" : "Sign In to MEOW/ACC"}
				</VSCodeButton>
			</div>

			<VSCodeButton
				appearance="secondary"
				className="w-full"
				onClick={() => window.dispatchEvent(new CustomEvent("meowacc:open-onboarding"))}>
				Open Sovereign Onboarding Wizard
			</VSCodeButton>

			<p className="text-(--vscode-descriptionForeground) text-xs text-center m-0">
				By continuing, you agree to the <VSCodeLink href="https://meowacc.com/terms">Terms of Service</VSCodeLink> and{" "}
				<VSCodeLink href="https://meowacc.com/privacy">Privacy Policy</VSCodeLink>.
			</p>
		</div>
	)
}
