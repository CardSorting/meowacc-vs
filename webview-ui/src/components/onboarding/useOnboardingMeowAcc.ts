/** [LAYER: UI] */
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { MeowAccDeviceStartRequest, MeowAccSignInRequest } from "@shared/proto/dietcode/runtime"
import { type MutableRefObject, useCallback, useEffect, useMemo, useState } from "react"
import { safeParseRuntimeJson } from "@/components/sovereign/types"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { copyToClipboard } from "@/utils/clipboard"
import {
	type DeviceFlowView,
	type IntelligenceRoute,
	type MeowAccStatusView,
	type OnboardingFeedback,
	toOnboardingErrorMessage,
	validateHttpEndpointUrl,
} from "./onboardingTypes"

interface UseOnboardingMeowAccOptions {
	mountedRef: MutableRefObject<boolean>
	route: IntelligenceRoute
	acceptTerms: boolean
	acceptPrivacy: boolean
	acceptTelemetry: boolean
	setBusy: (busy: boolean) => void
	setFeedback: (feedback: OnboardingFeedback | null) => void
}

export function useOnboardingMeowAcc({
	mountedRef,
	route,
	acceptTerms,
	acceptPrivacy,
	acceptTelemetry,
	setBusy,
	setFeedback,
}: UseOnboardingMeowAccOptions) {
	const [meowMode, setMeowMode] = useState<"login" | "signup">("login")
	const [meowEmail, setMeowEmail] = useState("")
	const [meowPassword, setMeowPassword] = useState("")
	const [meowDisplayName, setMeowDisplayName] = useState("")
	const [meowWorkspaceName, setMeowWorkspaceName] = useState("")
	const [meowTier, setMeowTier] = useState("solo")
	const [meowEndpoint, setMeowEndpoint] = useState("")
	const [meowStatus, setMeowStatus] = useState<MeowAccStatusView | null>(null)
	const [deviceFlow, setDeviceFlow] = useState<DeviceFlowView | null>(null)
	const [deviceSecondsLeft, setDeviceSecondsLeft] = useState<number | null>(null)
	const [copiedCode, setCopiedCode] = useState(false)

	useEffect(() => {
		const expiresAtMs = deviceFlow?.expiresAtMs
		if (!deviceFlow?.userCode || !expiresAtMs) {
			setDeviceSecondsLeft(null)
			return
		}
		const tick = () => setDeviceSecondsLeft(Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000)))
		tick()
		const timer = setInterval(tick, 1000)
		return () => clearInterval(timer)
	}, [deviceFlow?.expiresAtMs, deviceFlow?.userCode])

	const meowEndpointError = useMemo(
		() => (route === "meowacc" ? validateHttpEndpointUrl(meowEndpoint) : null),
		[meowEndpoint, route],
	)

	const handleCopyDeviceCode = useCallback(async () => {
		if (!deviceFlow?.userCode) return
		const ok = await copyToClipboard(deviceFlow.userCode)
		if (!mountedRef.current) return
		if (ok) {
			setCopiedCode(true)
			setTimeout(() => {
				if (mountedRef.current) setCopiedCode(false)
			}, 1800)
		} else {
			setFeedback({ tone: "warning", text: "Could not copy code automatically. Copy it manually from the box." })
		}
	}, [deviceFlow?.userCode, mountedRef, setFeedback])

	const handleMeowAccSignIn = useCallback(async () => {
		if (meowEndpointError) {
			setFeedback({ tone: "error", text: meowEndpointError })
			return
		}
		if (!acceptTerms || !acceptPrivacy || !acceptTelemetry) {
			setFeedback({
				tone: "warning",
				text: "Accept Terms of Service, Privacy Policy, and Structural Telemetry Agreement to continue.",
			})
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
				setMeowStatus(safeParseRuntimeJson<MeowAccStatusView>(res, { authenticated: true }))
				setFeedback({ tone: "success", text: "MEOW/ACC Cloud synced with workspace permissions & consent." })
			} else {
				setFeedback({ tone: "error", text: res.error || "MEOW/ACC sign-in failed." })
			}
		} catch (err) {
			if (mountedRef.current) {
				setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, "MEOW/ACC sign-in failed.") })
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
		meowEndpointError,
		meowMode,
		meowPassword,
		meowTier,
		meowWorkspaceName,
		mountedRef,
		setBusy,
		setFeedback,
	])

	const handleStartDeviceFlow = useCallback(
		async (provider?: string) => {
			if (meowEndpointError) {
				setFeedback({ tone: "error", text: meowEndpointError })
				return
			}
			setBusy(true)
			setFeedback(null)
			try {
				const res = await RuntimeServiceClient.startMeowAccDeviceFlow(
					MeowAccDeviceStartRequest.create({ endpoint: meowEndpoint.trim() || undefined, provider }),
				)
				if (!mountedRef.current) return
				const parsed = safeParseRuntimeJson<DeviceFlowView>(res, {})
				if (parsed.userCode) {
					setDeviceFlow({ ...parsed, status: "waiting" })
					setFeedback({
						tone: "info",
						text:
							provider === "google"
								? "Opened Google sign-in via MEOW/ACC. Confirm the code in your browser."
								: "Device authorization started. Confirm the code in your browser.",
					})
				} else {
					setFeedback({ tone: "error", text: res.error || "Failed to start device authorization." })
				}
			} catch (err) {
				if (mountedRef.current) {
					setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, "Failed to start device authorization.") })
				}
			} finally {
				if (mountedRef.current) setBusy(false)
			}
		},
		[meowEndpoint, meowEndpointError, mountedRef, setBusy, setFeedback],
	)

	const handleCancelDeviceFlow = useCallback(async () => {
		try {
			await RuntimeServiceClient.cancelMeowAccDeviceFlow(EmptyRequest.create({}))
			if (mountedRef.current) {
				setDeviceFlow(null)
				setFeedback({ tone: "info", text: "Browser authorization cancelled." })
			}
		} catch (err) {
			if (mountedRef.current) {
				setDeviceFlow(null)
				setFeedback({ tone: "warning", text: toOnboardingErrorMessage(err, "Cancelled device authorization locally.") })
			}
		}
	}, [mountedRef, setFeedback])

	const handleSyncEntitlement = useCallback(async () => {
		setBusy(true)
		setFeedback(null)
		try {
			const res = await RuntimeServiceClient.syncMeowAccEntitlement(EmptyRequest.create({}))
			if (!mountedRef.current) return
			if (res.ok) {
				setMeowStatus(safeParseRuntimeJson<MeowAccStatusView>(res, {}))
				setFeedback({ tone: "success", text: "MEOW/ACC entitlement synced." })
			} else {
				setFeedback({ tone: "error", text: res.error || "Failed to sync entitlement." })
			}
		} catch (err) {
			if (mountedRef.current) {
				setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, "Failed to sync MEOW/ACC entitlement.") })
			}
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [mountedRef, setBusy, setFeedback])

	const handleSwitchWorkspace = useCallback(
		async (orgId: string) => {
			setBusy(true)
			setFeedback(null)
			try {
				const res = await RuntimeServiceClient.switchMeowAccWorkspace(StringRequest.create({ value: orgId }))
				if (!mountedRef.current) return
				if (res.ok) {
					setMeowStatus(safeParseRuntimeJson<MeowAccStatusView>(res, {}))
					setFeedback({ tone: "success", text: "Switched MEOW/ACC workspace." })
				} else {
					setFeedback({ tone: "error", text: res.error || "Failed to switch workspace." })
				}
			} catch (err) {
				if (mountedRef.current) {
					setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, "Failed to switch MEOW/ACC workspace.") })
				}
			} finally {
				if (mountedRef.current) setBusy(false)
			}
		},
		[mountedRef, setBusy, setFeedback],
	)

	const handleSignOutMeowAcc = useCallback(async () => {
		setBusy(true)
		setFeedback(null)
		try {
			await RuntimeServiceClient.signOutMeowAcc(EmptyRequest.create({}))
			if (mountedRef.current) {
				setMeowStatus(null)
				setFeedback({ tone: "info", text: "Signed out of MEOW/ACC." })
			}
		} catch (err) {
			if (mountedRef.current) {
				setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, "Failed to sign out of MEOW/ACC.") })
			}
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [mountedRef, setBusy, setFeedback])

	return {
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
		meowStatus,
		setMeowStatus,
		meowConnected: Boolean(meowStatus?.authenticated),
		deviceFlow,
		setDeviceFlow,
		deviceSecondsLeft,
		copiedCode,
		handleCopyDeviceCode,
		handleMeowAccSignIn,
		handleStartDeviceFlow,
		handleCancelDeviceFlow,
		handleSyncEntitlement,
		handleSwitchWorkspace,
		handleSignOutMeowAcc,
	}
}
