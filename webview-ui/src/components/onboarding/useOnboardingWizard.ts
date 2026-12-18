/** [LAYER: UI] */
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { DiscoverModelsRequest, OnboardingCompleteRequest } from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { safeParseRuntimeJson } from "@/components/sovereign/types"
import { useMountedRef } from "@/components/sovereign/useMountedRef"
import { AccountServiceClient, RuntimeServiceClient, UiServiceClient } from "@/services/grpc-client"
import { copyToClipboard } from "@/utils/clipboard"
import {
	API_KEY_PROVIDERS,
	type DeviceFlowView,
	type IntelligenceRoute,
	LOCAL_PROVIDERS,
	type MeowAccStatusView,
	type OnboardingFeedback,
	type OnboardingStatusPayload,
	type OnboardingStep,
	getApiProviderOption,
	getLocalProviderOption,
	getPostureLabel,
	toOnboardingErrorMessage,
	validateHttpEndpointUrl,
} from "./onboardingTypes"
import { useOnboardingMeowAcc } from "./useOnboardingMeowAcc"

const LOCAL_DEFAULT_URLS = new Set(LOCAL_PROVIDERS.map((p) => p.defaultUrl))

export function useOnboardingWizard(onComplete: () => void) {
	const mountedRef = useMountedRef()
	const loadSeqRef = useRef(0)
	const probeSeqRef = useRef(0)
	const hasHydratedRef = useRef(false)

	const [step, setStep] = useState<OnboardingStep>(1)
	const [loadingStatus, setLoadingStatus] = useState(true)
	const [retryingRuntime, setRetryingRuntime] = useState(false)
	const [status, setStatus] = useState<OnboardingStatusPayload>({})
	const [route, setRoute] = useState<IntelligenceRoute>("apikey")

	// Route 1: API Key
	const [apiProvider, setApiProvider] = useState("anthropic")
	const [apiKey, setApiKey] = useState("")
	const [apiModel, setApiModel] = useState("")

	// Route 2: Codex OAuth
	const [codexConnected, setCodexConnected] = useState(false)

	// Route 3: Zero-key Local AI
	const [localProvider, setLocalProvider] = useState("ollama")
	const [localBaseUrl, setLocalBaseUrl] = useState("http://127.0.0.1:11434")
	const [localModel, setLocalModel] = useState("")
	const [discoveredLocalModels, setDiscoveredLocalModels] = useState<string[]>([])
	const [probingLocal, setProbingLocal] = useState(false)
	const [hasProbedLocal, setHasProbedLocal] = useState(false)

	// Step 3: Posture & Legal/Telemetry Consent
	const [posture, setPosture] = useState("accept_edits")
	const [acceptTerms, setAcceptTerms] = useState(false)
	const [acceptPrivacy, setAcceptPrivacy] = useState(false)
	const [acceptTelemetry, setAcceptTelemetry] = useState(false)

	const [busy, setBusy] = useState(false)
	const [feedback, setFeedback] = useState<OnboardingFeedback | null>(null)

	const meow = useOnboardingMeowAcc({
		mountedRef,
		route,
		acceptTerms,
		acceptPrivacy,
		acceptTelemetry,
		setBusy,
		setFeedback,
	})
	const { setMeowStatus, setDeviceFlow, meowConnected, meowStatus } = meow

	const applyInitialHydration = useCallback(
		(parsed: OnboardingStatusPayload) => {
			if (parsed.activePosture) setPosture(parsed.activePosture)
			if (parsed.telemetryOptIn !== undefined) setAcceptTelemetry(Boolean(parsed.telemetryOptIn))
			if (parsed.legalAccepted) {
				setAcceptTerms(true)
				setAcceptPrivacy(true)
			}
			if (parsed.providerReadiness?.codexAuthenticated) setCodexConnected(true)
			if (parsed.meowacc) setMeowStatus(parsed.meowacc)
			if (parsed.deviceFlow?.status === "waiting") setDeviceFlow(parsed.deviceFlow)

			if (hasHydratedRef.current) return
			hasHydratedRef.current = true

			const readiness = parsed.providerReadiness
			if (!readiness) return
			if (readiness.localZeroKey && readiness.provider) {
				setRoute("local")
				setLocalProvider(readiness.provider)
				setLocalBaseUrl(readiness.baseUrl?.trim() || getLocalProviderOption(readiness.provider).defaultUrl)
				if (readiness.model) setLocalModel(readiness.model)
			} else if (readiness.codexAuthenticated && readiness.provider === "openai-codex") {
				setRoute("codex")
			} else if (readiness.meowAuthenticated && readiness.provider === "dietcode") {
				setRoute("meowacc")
			} else if (readiness.provider && API_KEY_PROVIDERS.some((p) => p.id === readiness.provider)) {
				setRoute("apikey")
				setApiProvider(readiness.provider)
				if (readiness.model) setApiModel(readiness.model)
			}
		},
		[setDeviceFlow, setMeowStatus],
	)

	const loadStatus = useCallback(
		async (isRetry = false) => {
			const seq = ++loadSeqRef.current
			if (isRetry) setRetryingRuntime(true)
			try {
				const res = await RuntimeServiceClient.getOnboardingStatus(EmptyRequest.create({}))
				if (!mountedRef.current || seq !== loadSeqRef.current) return
				const parsed = safeParseRuntimeJson<OnboardingStatusPayload>(res, {})
				setStatus(parsed)
				applyInitialHydration(parsed)
				if (isRetry) {
					setFeedback(
						parsed.runtimeHealth?.running
							? { tone: "success", text: `Local runtime connected (${parsed.runtimeHealth.version ?? "ready"}).` }
							: { tone: "warning", text: "Local runtime is still offline. You can continue setup and retry later." },
					)
				}
			} catch (err) {
				if (mountedRef.current && seq === loadSeqRef.current && isRetry) {
					setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, "Unable to query local runtime status.") })
				}
			} finally {
				if (mountedRef.current && seq === loadSeqRef.current) {
					setLoadingStatus(false)
					setRetryingRuntime(false)
				}
			}
		},
		[applyInitialHydration, mountedRef],
	)

	useEffect(() => {
		void loadStatus(false)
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
				if (ev.eventType === "meowacc.changed") {
					try {
						const next = JSON.parse(ev.payloadJson) as MeowAccStatusView
						setMeowStatus(next)
						if (next.telemetryOptIn !== undefined) setAcceptTelemetry(Boolean(next.telemetryOptIn))
						if (next.legalAccepted) {
							setAcceptTerms(true)
							setAcceptPrivacy(true)
						}
					} catch {
						// Ignore malformed payload
					}
				} else if (ev.eventType === "meowacc.device") {
					try {
						const nextFlow = JSON.parse(ev.payloadJson) as DeviceFlowView
						if (nextFlow.status === "waiting") {
							setDeviceFlow(nextFlow)
						} else {
							setDeviceFlow(null)
							if (nextFlow.status === "approved") {
								setFeedback({ tone: "success", text: "MEOW/ACC browser authorization approved." })
							} else if (nextFlow.status === "expired") {
								setFeedback({ tone: "warning", text: "Device authorization code expired. Start a new code to retry." })
							}
						}
					} catch {
						// Ignore malformed payload
					}
				}
			},
			onError: () => {},
		})
	}, [loadStatus, mountedRef, setDeviceFlow, setMeowStatus])

	const allowedPostures = meowStatus?.effectivePermissions?.allowedPostures

	// Reconcile posture automatically when workspace permissions restrict the current selection
	useEffect(() => {
		if (!meowConnected || !Array.isArray(allowedPostures) || allowedPostures.length === 0) return
		if (!allowedPostures.includes(posture)) {
			const fallback = allowedPostures[0]!
			setPosture(fallback)
			setFeedback({
				tone: "info",
				text: `Execution posture adjusted to "${getPostureLabel(fallback)}" to match workspace permissions.`,
			})
		}
	}, [allowedPostures, meowConnected, posture])

	const localUrlError = useMemo(() => (route === "local" ? validateHttpEndpointUrl(localBaseUrl) : null), [localBaseUrl, route])

	const handleSelectLocalProvider = useCallback(
		(nextProvider: string) => {
			probeSeqRef.current += 1
			setProbingLocal(false)
			setHasProbedLocal(false)
			setDiscoveredLocalModels([])
			setLocalProvider(nextProvider)
			const found = LOCAL_PROVIDERS.find((p) => p.id === nextProvider)
			if (found && (!localBaseUrl.trim() || LOCAL_DEFAULT_URLS.has(localBaseUrl.trim()))) {
				setLocalBaseUrl(found.defaultUrl)
			}
		},
		[localBaseUrl],
	)

	const handleOpenExternalUrl = useCallback(
		async (url: string) => {
			try {
				await UiServiceClient.openUrl(StringRequest.create({ value: url }))
			} catch (err) {
				if (mountedRef.current) {
					setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, `Could not open ${url}.`) })
				}
			}
		},
		[mountedRef],
	)

	const handleCopyText = useCallback(
		async (text: string, label: string) => {
			const ok = await copyToClipboard(text)
			if (!mountedRef.current) return
			setFeedback(
				ok
					? { tone: "success", text: `${label} copied to clipboard.` }
					: { tone: "warning", text: `Could not copy ${label.toLowerCase()} automatically.` },
			)
		},
		[mountedRef],
	)

	const handleCodexSignIn = useCallback(async () => {
		setBusy(true)
		setFeedback(null)
		try {
			await AccountServiceClient.openAiCodexSignIn(EmptyRequest.create({}))
			if (mountedRef.current) {
				setCodexConnected(true)
				setFeedback({ tone: "success", text: "ChatGPT / Codex OAuth connected." })
			}
		} catch (err) {
			if (mountedRef.current) {
				setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, "Codex OAuth failed.") })
			}
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [mountedRef])

	const handleProbeLocalModels = useCallback(async () => {
		if (localUrlError) {
			setFeedback({ tone: "error", text: localUrlError })
			return
		}
		const seq = ++probeSeqRef.current
		const targetProvider = localProvider
		setProbingLocal(true)
		setFeedback(null)
		try {
			const res = await RuntimeServiceClient.discoverProviderModels(
				DiscoverModelsRequest.create({ provider: targetProvider, refresh: true }),
			)
			if (!mountedRef.current || seq !== probeSeqRef.current) return
			const parsed = safeParseRuntimeJson<{ models?: Array<string | { id?: string }> }>(res, {})
			const names = (parsed.models ?? [])
				.map((m) => (typeof m === "string" ? m : m?.id ?? ""))
				.filter((m) => m.length > 0)
			setDiscoveredLocalModels(names)
			setHasProbedLocal(true)
			if (names.length > 0 && !localModel) setLocalModel(names[0]!)
			setFeedback(
				names.length > 0
					? { tone: "success", text: `Discovered ${names.length} local model(s) on ${targetProvider}.` }
					: { tone: "warning", text: `No models reported by ${targetProvider}. Ensure the local server is running.` },
			)
		} catch (err) {
			if (mountedRef.current && seq === probeSeqRef.current) {
				setHasProbedLocal(true)
				setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, `Failed to probe ${targetProvider} models.`) })
			}
		} finally {
			if (mountedRef.current && seq === probeSeqRef.current) setProbingLocal(false)
		}
	}, [localModel, localProvider, localUrlError, mountedRef])

	const handleFinish = useCallback(
		async (skipped = false) => {
			if (!skipped && route === "local" && localUrlError) {
				setStep(2)
				setFeedback({ tone: "error", text: localUrlError })
				return
			}
			setBusy(true)
			setFeedback(null)
			try {
				const provider = skipped
					? ""
					: route === "apikey"
						? apiProvider
						: route === "codex"
							? "openai-codex"
							: route === "local"
								? localProvider
								: "dietcode"
				const model = !skipped
					? route === "apikey"
						? apiModel.trim() || undefined
						: route === "local"
							? localModel.trim() || undefined
							: undefined
					: undefined
				const keyToSave = !skipped && route === "apikey" ? apiKey.trim() || undefined : undefined
				const baseUrl = !skipped && route === "local" ? localBaseUrl.trim() || undefined : undefined

				const res = await RuntimeServiceClient.completeOnboarding(
					OnboardingCompleteRequest.create({
						provider,
						model,
						apiKey: keyToSave,
						baseUrl,
						posture,
						acceptTerms,
						acceptPrivacy,
						acceptTelemetry,
						skipped,
					}),
				)
				if (!mountedRef.current) return
				if (res.ok) {
					onComplete()
				} else {
					setFeedback({ tone: "error", text: res.error || "Failed to save onboarding settings." })
				}
			} catch (err) {
				if (mountedRef.current) {
					setFeedback({ tone: "error", text: toOnboardingErrorMessage(err, "Failed to save onboarding settings.") })
				}
			} finally {
				if (mountedRef.current) setBusy(false)
			}
		},
		[
			acceptPrivacy,
			acceptTelemetry,
			acceptTerms,
			apiKey,
			apiModel,
			apiProvider,
			localBaseUrl,
			localModel,
			localProvider,
			localUrlError,
			mountedRef,
			onComplete,
			posture,
			route,
		],
	)

	const runtimeRunning = Boolean(status.runtimeHealth?.running)
	const routeConfigured = useMemo(() => {
		if (route === "apikey") {
			return Boolean(apiKey.trim()) || (Boolean(status.providerReadiness?.hasApiKey) && status.providerReadiness?.provider === apiProvider)
		}
		if (route === "codex") return codexConnected
		if (route === "local") return !localUrlError && Boolean(localBaseUrl.trim())
		return meowConnected
	}, [apiKey, apiProvider, codexConnected, localBaseUrl, localUrlError, meowConnected, route, status.providerReadiness])

	const routeSummary = useMemo(() => {
		if (route === "apikey") {
			return `${getApiProviderOption(apiProvider).label} · ${apiModel.trim() || "Default model"}`
		}
		if (route === "codex") {
			return codexConnected ? "ChatGPT / Codex OAuth (Connected)" : "ChatGPT / Codex OAuth (Pending sign-in)"
		}
		if (route === "local") {
			return `${getLocalProviderOption(localProvider).label}${localModel.trim() ? ` · ${localModel.trim()}` : " · Zero-key local"}`
		}
		return meowConnected
			? `MEOW/ACC Cloud (${meowStatus?.orgName ?? meowStatus?.displayName ?? "Connected"})`
			: "MEOW/ACC Cloud (Not signed in yet)"
	}, [apiModel, apiProvider, codexConnected, localModel, localProvider, meowConnected, meowStatus, route])

	return {
		step,
		setStep,
		loadingStatus,
		retryingRuntime,
		status,
		runtimeRunning,
		route,
		setRoute,
		routeConfigured,
		routeSummary,
		apiProvider,
		setApiProvider,
		apiKey,
		setApiKey,
		apiModel,
		setApiModel,
		codexConnected,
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
		...meow,
		posture,
		setPosture,
		allowedPostures,
		acceptTerms,
		setAcceptTerms,
		acceptPrivacy,
		setAcceptPrivacy,
		acceptTelemetry,
		setAcceptTelemetry,
		busy,
		feedback,
		clearFeedback: () => setFeedback(null),
		loadStatus,
		handleCodexSignIn,
		handleProbeLocalModels,
		handleFinish,
		handleOpenExternalUrl,
		handleCopyText,
	}
}
