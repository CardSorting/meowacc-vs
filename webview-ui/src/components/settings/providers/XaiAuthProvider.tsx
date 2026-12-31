/** [LAYER: UI] */
import { type ModelInfo, xaiAuthDefaultModelId, xaiAuthModels } from "@shared/api"
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { Mode } from "@shared/storage/types"
import { VSCodeButton, VSCodeTextField } from "@vscode/webview-ui-toolkit/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useTransientFlag } from "@/hooks/useTransientFlag"
import { AccountServiceClient } from "@/services/grpc-client"
import { copyToClipboard } from "@/utils/clipboard"
import { ModelInfoView } from "../common/ModelInfoView"
import { ModelSelector } from "../common/ModelSelector"
import ReasoningEffortSelector from "../ReasoningEffortSelector"
import { normalizeApiConfiguration, supportsReasoningEffortForModelId } from "../utils/providerUtils"
import { useApiConfigurationHandlers } from "../utils/useApiConfigurationHandlers"

interface XaiAuthProviderProps {
	showModelOptions: boolean
	isPopup?: boolean
	currentMode: Mode
}

interface XaiAccountSnapshot {
	active?: { id?: string; label?: string; email?: string; accountId?: string } | string | null
	accounts?: Array<{ id?: string; label?: string; email?: string }>
	authenticated?: boolean
}

interface XaiDeviceChallenge {
	device_code?: string
	deviceCode?: string
	user_code?: string
	userCode?: string
	verification_uri?: string
	verificationUri?: string
	interval?: number
}

function summarizeAccount(snapshot: XaiAccountSnapshot | null): string | null {
	if (!snapshot) return null
	if (snapshot.active && typeof snapshot.active === "object") {
		return snapshot.active.email || snapshot.active.label || snapshot.active.id || "SuperGrok account"
	}
	if (typeof snapshot.active === "string" && snapshot.active.trim()) {
		return snapshot.active.trim()
	}
	const first = snapshot.accounts?.[0]
	if (first) {
		return first.email || first.label || first.id || "SuperGrok account"
	}
	return snapshot.authenticated ? "SuperGrok account" : null
}

function parseDiscoveredModels(raw: unknown): Record<string, ModelInfo> {
	if (!raw || typeof raw !== "object") return {}
	const record = raw as Record<string, unknown>
	const list = Array.isArray(record.models) ? record.models : Array.isArray(raw) ? raw : []
	if (list.length === 0) return {}
	const out: Record<string, ModelInfo> = {}
	for (const item of list) {
		const id = typeof item === "string" ? item : typeof (item as { id?: unknown })?.id === "string" ? (item as { id: string }).id : ""
		if (!id) continue
		const preset = xaiAuthModels[id as keyof typeof xaiAuthModels]
		const meta = typeof item === "object" && item ? (item as Record<string, unknown>) : {}
		out[id] = {
			...(preset || {
				maxTokens: 128_000,
				contextWindow: 500_000,
				supportsImages: true,
				supportsPromptCache: true,
				supportsReasoning: true,
				inputPrice: 0,
				outputPrice: 0,
			}),
			name: (typeof meta.name === "string" && meta.name) || (typeof meta.label === "string" && meta.label) || preset?.name || id,
			description:
				(typeof meta.detail === "string" && meta.detail) ||
				(typeof meta.description === "string" && meta.description) ||
				preset?.description ||
				"Entitled xAI Grok OAuth route.",
		}
	}
	return out
}

/**
 * xAI Grok (OAuth) provider configuration component — mirrors HEAV3NS-MICRO `xai-auth`
 * (`SuperGrok / Grok CLI OAuth Responses /v1/responses`).
 */
export const XaiAuthProvider = ({ showModelOptions, isPopup, currentMode }: XaiAuthProviderProps) => {
	const { apiConfiguration, xaiAuthIsAuthenticated, xaiAuthInProgress } = useExtensionState()
	const { handleModeFieldChange } = useApiConfigurationHandlers()

	const [accountSnapshot, setAccountSnapshot] = useState<XaiAccountSnapshot | null>(null)
	const [usageBadge, setUsageBadge] = useState<string | null>(null)
	const [models, setModels] = useState<Record<string, ModelInfo>>(xaiAuthModels)
	const [deviceChallenge, setDeviceChallenge] = useState<XaiDeviceChallenge | null>(null)
	const [redirectUrlInput, setRedirectUrlInput] = useState("")
	const [isStartingSignIn, setIsStartingSignIn] = useState(false)
	const [isSigningOut, setIsSigningOut] = useState(false)
	const [isImportingCli, setIsImportingCli] = useState(false)
	const [isRefreshingModels, setIsRefreshingModels] = useState(false)
	const [errorMessage, setErrorMessage] = useState("")
	const [statusMessage, setStatusMessage] = useState("")
	const [copiedCode, triggerCopiedCode] = useTransientFlag(2200)

	const statusInFlight = useRef(false)
	const accountSummary = summarizeAccount(accountSnapshot)
	const isAuthenticated = Boolean(xaiAuthIsAuthenticated || accountSummary)
	const isSigningIn = Boolean(isStartingSignIn || xaiAuthInProgress || deviceChallenge)

	const normalized = normalizeApiConfiguration(apiConfiguration, currentMode)
	const configuredModelId = currentMode === "plan" ? apiConfiguration?.planModeApiModelId : apiConfiguration?.actModeApiModelId
	const selectedModelId =
		(configuredModelId && models[configuredModelId] ? configuredModelId : undefined) ||
		configuredModelId ||
		normalized.selectedModelId ||
		xaiAuthDefaultModelId
	const selectedModelInfo =
		models[selectedModelId] ||
		xaiAuthModels[selectedModelId as keyof typeof xaiAuthModels] ||
		xaiAuthModels[xaiAuthDefaultModelId]
	const supportsReasoning = Boolean(selectedModelInfo?.supportsReasoning ?? supportsReasoningEffortForModelId(selectedModelId))

	const refreshUsage = useCallback(async () => {
		try {
			const res = await AccountServiceClient.getXaiAuthUsage(EmptyRequest.create({}))
			const parsed = JSON.parse(res.value || "{}") as { badge?: string }
			if (typeof parsed.badge === "string" && parsed.badge.trim()) {
				setUsageBadge(parsed.badge.trim())
			}
		} catch {
			// Usage badge is optional
		}
	}, [])

	const refreshStatus = useCallback(async () => {
		if (statusInFlight.current) return
		statusInFlight.current = true
		try {
			const res = await AccountServiceClient.getXaiAuthStatus(EmptyRequest.create({}))
			const parsed = JSON.parse(res.value || "{}") as XaiAccountSnapshot
			setAccountSnapshot(parsed)
			if (summarizeAccount(parsed)) {
				void refreshUsage()
			}
		} catch {
			// Non-fatal while runtime is booting
		} finally {
			statusInFlight.current = false
		}
	}, [refreshUsage])

	useEffect(() => {
		void refreshStatus()
	}, [refreshStatus])

	// Poll RFC 8628 device authorization when a device code challenge is active
	useEffect(() => {
		const deviceCode = deviceChallenge?.device_code || deviceChallenge?.deviceCode
		if (!deviceCode) return
		const intervalMs = Math.max(2500, (deviceChallenge?.interval ?? 5) * 1000)
		const timer = setInterval(() => {
			void AccountServiceClient.xaiAuthDevicePoll(StringRequest.create({ value: deviceCode }))
				.then((res) => {
					const parsed = JSON.parse(res.value || "{}") as { status?: string; error?: string } & XaiAccountSnapshot
					if (parsed.status === "approved" || summarizeAccount(parsed)) {
						setDeviceChallenge(null)
						setAccountSnapshot(parsed)
						setStatusMessage("Signed in to xAI Grok via Device Code.")
						void refreshStatus()
					} else if (parsed.status === "expired" || parsed.status === "denied") {
						setDeviceChallenge(null)
						setErrorMessage(parsed.error || "Device code authorization expired. Start again when ready.")
					}
				})
				.catch(() => {
					// Transient poll errors retry on next tick
				})
		}, intervalMs)
		return () => clearInterval(timer)
	}, [deviceChallenge, refreshStatus])

	const handleBrowserSignIn = async () => {
		setIsStartingSignIn(true)
		setErrorMessage("")
		setStatusMessage("Opening xAI Grok sign-in in your browser…")
		try {
			const res = await AccountServiceClient.xaiAuthSignIn(EmptyRequest.create({}))
			const parsed = JSON.parse(res.value || "{}") as XaiAccountSnapshot
			setAccountSnapshot(parsed)
			if (summarizeAccount(parsed)) {
				setStatusMessage("Connected to xAI Grok (OAuth).")
				void refreshUsage()
			}
		} catch (error) {
			setErrorMessage(error instanceof Error ? error.message : "Could not complete xAI Grok sign-in.")
		} finally {
			setIsStartingSignIn(false)
		}
	}

	const handleCancelSignIn = async () => {
		setDeviceChallenge(null)
		setIsStartingSignIn(false)
		setStatusMessage("Cancelled xAI Grok sign-in.")
		try {
			await AccountServiceClient.xaiAuthCancelSignIn(EmptyRequest.create({}))
		} catch {
			// Ignore cancel errors
		}
	}

	const handleStartDeviceCode = async () => {
		setErrorMessage("")
		setStatusMessage("Starting xAI Grok device code sign-in…")
		try {
			const res = await AccountServiceClient.xaiAuthDeviceStart(EmptyRequest.create({}))
			const parsed = JSON.parse(res.value || "{}") as XaiDeviceChallenge
			setDeviceChallenge(parsed)
			setStatusMessage("Approve the code below in your browser to link your SuperGrok account.")
		} catch (error) {
			setErrorMessage(error instanceof Error ? error.message : "Could not start Grok device code sign-in.")
		}
	}

	const handleImportGrokCli = async () => {
		setIsImportingCli(true)
		setErrorMessage("")
		try {
			const res = await AccountServiceClient.xaiAuthImportGrokCli(EmptyRequest.create({}))
			const parsed = JSON.parse(res.value || "{}") as XaiAccountSnapshot
			setAccountSnapshot(parsed)
			setStatusMessage("Imported Grok OAuth credentials from ~/.grok/auth.json.")
			void refreshUsage()
		} catch (error) {
			setErrorMessage(error instanceof Error ? error.message : "Could not import ~/.grok/auth.json.")
		} finally {
			setIsImportingCli(false)
		}
	}

	const handleCompleteRedirect = async () => {
		const trimmed = redirectUrlInput.trim()
		if (!trimmed) return
		setErrorMessage("")
		try {
			const res = await AccountServiceClient.xaiAuthCompleteRedirect(StringRequest.create({ value: trimmed }))
			const parsed = JSON.parse(res.value || "{}") as XaiAccountSnapshot
			setAccountSnapshot(parsed)
			setRedirectUrlInput("")
			setDeviceChallenge(null)
			setStatusMessage("Completed xAI Grok OAuth redirect.")
			void refreshUsage()
		} catch (error) {
			setErrorMessage(error instanceof Error ? error.message : "Could not complete pasted OAuth redirect URL.")
		}
	}

	const handleSignOut = async () => {
		if (isSigningOut) return
		setIsSigningOut(true)
		setErrorMessage("")
		try {
			await AccountServiceClient.xaiAuthSignOut(EmptyRequest.create({}))
			setAccountSnapshot(null)
			setUsageBadge(null)
			setDeviceChallenge(null)
			setStatusMessage("Signed out of xAI Grok (OAuth).")
		} catch (error) {
			setErrorMessage(error instanceof Error ? error.message : "Could not sign out of xAI Grok.")
		} finally {
			setIsSigningOut(false)
		}
	}

	const handleRefreshModels = async () => {
		if (isRefreshingModels) return
		setIsRefreshingModels(true)
		setErrorMessage("")
		try {
			const res = await AccountServiceClient.refreshXaiAuthModels(EmptyRequest.create({}))
			const discovered = parseDiscoveredModels(JSON.parse(res.value || "{}"))
			if (Object.keys(discovered).length > 0) {
				setModels({ ...xaiAuthModels, ...discovered })
				setStatusMessage(`Loaded ${Object.keys(discovered).length} Grok OAuth routes.`)
			} else {
				setModels(xaiAuthModels)
				setStatusMessage("Loaded built-in SuperGrok OAuth catalog.")
			}
		} catch (error) {
			setErrorMessage(error instanceof Error ? error.message : "Could not refresh Grok OAuth models.")
		} finally {
			setIsRefreshingModels(false)
		}
	}

	const userCode = deviceChallenge?.user_code || deviceChallenge?.userCode
	const verificationUri = deviceChallenge?.verification_uri || deviceChallenge?.verificationUri

	return (
		<div>
			<div style={{ marginBottom: "15px" }}>
				{isAuthenticated ? (
					<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
						<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
							<span style={{ color: "var(--vscode-descriptionForeground)", fontSize: 12 }}>
								Signed in: <strong>{accountSummary || "SuperGrok account"}</strong>
								{usageBadge ? ` · ${usageBadge}` : " · Grok OAuth Responses ready"}
							</span>
							<VSCodeButton appearance="secondary" disabled={isSigningOut} onClick={() => void handleSignOut()}>
								{isSigningOut ? "Signing out…" : "Sign out"}
							</VSCodeButton>
						</div>
						<div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
							<VSCodeButton
								appearance="secondary"
								disabled={isRefreshingModels || isSigningOut}
								onClick={() => void handleRefreshModels()}>
								{isRefreshingModels ? "Refreshing models…" : "Refresh Grok models"}
							</VSCodeButton>
							<VSCodeButton appearance="secondary" onClick={() => void refreshUsage()}>
								Check usage
							</VSCodeButton>
						</div>
					</div>
				) : (
					<div>
						<p
							style={{
								fontSize: "12px",
								color: "var(--vscode-descriptionForeground)",
								marginBottom: "10px",
							}}>
							Sign in with SuperGrok / xAI OAuth, use Device Code, or import <code>~/.grok/auth.json</code>. Requests
							use your Grok subscription over OAuth Responses (<code>/v1/responses</code>).
						</p>
						<div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
							<VSCodeButton onClick={() => void (isSigningIn ? handleCancelSignIn() : handleBrowserSignIn())}>
								{isSigningIn ? "Cancel Sign-In" : "Sign in with Grok…"}
							</VSCodeButton>
							{!isSigningIn && (
								<>
									<VSCodeButton appearance="secondary" onClick={() => void handleStartDeviceCode()}>
										Device Code
									</VSCodeButton>
									<VSCodeButton
										appearance="secondary"
										disabled={isImportingCli}
										onClick={() => void handleImportGrokCli()}>
										{isImportingCli ? "Importing…" : "Import ~/.grok/auth.json"}
									</VSCodeButton>
								</>
							)}
						</div>

						{userCode && (
							<div
								style={{
									display: "flex",
									alignItems: "center",
									gap: 10,
									marginTop: 10,
									padding: "8px 12px",
									borderRadius: 6,
									border: "1px dashed var(--vscode-focusBorder, #007acc)",
									width: "fit-content",
								}}>
								<code style={{ fontSize: 16, fontWeight: 700, letterSpacing: 2 }}>{userCode}</code>
								<VSCodeButton
									appearance="secondary"
									onClick={() =>
										void copyToClipboard(userCode).then((ok) => {
											if (ok) triggerCopiedCode()
										})
									}>
									{copiedCode ? "Copied!" : "Copy code"}
								</VSCodeButton>
								{verificationUri && (
									<VSCodeButton
										appearance="secondary"
										onClick={() => window.open(verificationUri, "_blank")}>
										Open Browser
									</VSCodeButton>
								)}
							</div>
						)}

						{isSigningIn && (
							<div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}>
								<VSCodeTextField
									onInput={(e: any) => setRedirectUrlInput(e.target?.value ?? "")}
									placeholder="Paste OAuth callback URL (optional fallback)"
									style={{ flex: 1 }}
									value={redirectUrlInput}
								/>
								<VSCodeButton
									appearance="secondary"
									disabled={!redirectUrlInput.trim()}
									onClick={() => void handleCompleteRedirect()}>
									Complete Redirect
								</VSCodeButton>
							</div>
						)}
					</div>
				)}
			</div>

			{showModelOptions && (
				<>
					<ModelSelector
						label="Grok OAuth model"
						models={models}
						onChange={(e: any) =>
							void handleModeFieldChange(
								{ plan: "planModeApiModelId", act: "actModeApiModelId" },
								e.target.value,
								currentMode,
							)
						}
						selectedModelId={selectedModelId}
					/>
					{supportsReasoning && <ReasoningEffortSelector currentMode={currentMode} />}
					<ModelInfoView isPopup={isPopup} modelInfo={selectedModelInfo} selectedModelId={selectedModelId} />
				</>
			)}

			{statusMessage && !errorMessage && (
				<p role="status" style={{ color: "var(--vscode-descriptionForeground)", fontSize: 12, marginTop: 8 }}>
					{statusMessage}
				</p>
			)}
			{errorMessage && (
				<p role="alert" style={{ color: "var(--vscode-errorForeground)", fontSize: 12, marginTop: 8 }}>
					{errorMessage}
				</p>
			)}
		</div>
	)
}
