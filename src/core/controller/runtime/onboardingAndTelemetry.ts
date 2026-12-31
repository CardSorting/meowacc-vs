/** [LAYER: CORE] */
import { cancelMeowAccDeviceLinkFlow, startMeowAccDeviceLinkFlow } from "@core/controller/account/index"
import {
	enrollMeowAccUnified,
	fetchCreditWatchUnified,
	fetchHarnessTrendsUnified,
	fetchMeowAccEntitlementUnified,
	fetchPersonalInsightsUnified,
	signOutMeowAccUnified,
	switchMeowAccWorkspaceUnified,
	syncTelemetryOptInUnified,
} from "@core/controller/meowaccTransportBridge"
import { normalizeProviderId, normalizeWebviewProviderId } from "@core/controller/providerMapping"
import type { IController } from "@core/controller/types"
import { normalizeMeowAccSummary } from "@core/runtime/meowaccSession"
import { flushTelemetryOutbox, getTelemetrySyncStats } from "@core/runtime/meowaccTelemetrySync"
import { getDomainLogger } from "@domain/interfaces/index"
import type { RpcContext } from "@domain/rpc-types"
import type { MeowAccSummaryPayload } from "@domain/runtime-types"
import type { BooleanRequest, EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import {
	type MeowAccDeviceStartRequest,
	type MeowAccSignInRequest,
	type OnboardingCompleteRequest,
	RuntimeEventMessage,
	RuntimeJsonResponse,
} from "@shared/proto/dietcode/runtime"
import {
	aggregateSessionMetrics,
	buildEmptyRuntimeHealth,
	getRetiredProviderNotice,
	hasStoredKeyForProvider,
	isZeroKeyLocalProvider,
	RUNTIME_PROVIDER_TO_SECRET_KEY,
	readActiveProviderSelection,
	resolveEnforcedPosture,
	validateOnboardingBaseUrl,
} from "./onboardingHelpers"

export async function getOnboardingStatus(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	if (controller.runtime && !controller.runtime.isRunning()) {
		await controller.ensureRuntime().catch(() => null)
	}
	const globalAll = controller.storage.globalState.getAll()
	const { rawProviderStr, runtimeProvider, activeModel, baseUrl } = readActiveProviderSelection(globalAll)
	const health = controller.runtime?.getHealth() ?? buildEmptyRuntimeHealth()

	let meowacc: MeowAccSummaryPayload | undefined
	let availableProviders: unknown[] = []
	if (controller.runtime?.isRunning()) {
		const [meowRes, provRes] = await Promise.allSettled([
			fetchMeowAccEntitlementUnified(controller, { sync: false, signal: context?.signal }),
			controller.runtime.request<{ providers?: unknown[] }>("providers.list", {}, { signal: context?.signal }),
		])
		if (meowRes.status === "fulfilled" && meowRes.value) {
			meowacc = meowRes.value
			await controller.applyMeowAccSummary(meowacc)
		}
		if (provRes.status === "fulfilled" && Array.isArray(provRes.value?.providers)) {
			availableProviders = provRes.value.providers
		}
	} else {
		const direct = await fetchMeowAccEntitlementUnified(controller, { sync: false, signal: context?.signal }).catch(
			() => undefined,
		)
		if (direct) {
			meowacc = direct
			await controller.applyMeowAccSummary(meowacc)
		}
	}

	const normalizedMeow = meowacc ? normalizeMeowAccSummary(meowacc) : controller.meowaccSession.getStatus()
	const hasApiKey = hasStoredKeyForProvider(controller, runtimeProvider)
	const localZeroKey = isZeroKeyLocalProvider(runtimeProvider)
	const codexAuthenticated = Boolean(globalAll.openAiCodexIsAuthenticated)
	const xaiAuthAuthenticated = Boolean(globalAll.xaiAuthIsAuthenticated)
	const meowAuthenticated = Boolean(normalizedMeow.authenticated || globalAll.meowaccAuthenticated)
	const telemetryOptIn = Boolean(meowacc?.telemetryOptIn ?? globalAll.telemetryOptIn ?? false)
	const legalAccepted = Boolean(meowacc?.legalAccepted ?? globalAll.legalAccepted ?? false)
	const retiredProviderNotice = getRetiredProviderNotice(rawProviderStr || runtimeProvider)

	return RuntimeJsonResponse.create({
		ok: true,
		json: JSON.stringify({
			welcomeViewCompleted: Boolean(globalAll.welcomeViewCompleted ?? false),
			isNewUser: Boolean(globalAll.isNewUser ?? false),
			telemetryOptIn,
			legalAccepted,
			activePosture: controller.getActivePosture(),
			retiredProviderNotice,
			runtimeHealth: {
				running: health.running,
				version: health.version,
				workspacePath: health.workspacePath,
				binaryPath: health.binaryPath,
			},
			providerReadiness: {
				provider: runtimeProvider ?? rawProviderStr,
				model: activeModel,
				baseUrl,
				hasApiKey,
				localZeroKey,
				codexAuthenticated,
				xaiAuthAuthenticated,
				meowAuthenticated,
				ready: hasApiKey || localZeroKey || codexAuthenticated || xaiAuthAuthenticated || meowAuthenticated,
			},
			meowacc: normalizedMeow,
			deviceFlow: controller.meowaccSession.getDeviceFlow(),
			availableProviders,
		}),
	})
}

export async function completeOnboarding(
	controller: IController,
	request: OnboardingCompleteRequest,
	_context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	if (request.apiKey) {
		getDomainLogger().registerSecret(request.apiKey)
	}

	if (!request.skipped && request.provider) {
		const retiredNotice = getRetiredProviderNotice(request.provider)
		if (retiredNotice) {
			return RuntimeJsonResponse.create({ ok: false, json: "{}", error: retiredNotice })
		}
		const validatedUrl = validateOnboardingBaseUrl(request.baseUrl ?? "")
		if (!validatedUrl.ok) {
			return RuntimeJsonResponse.create({ ok: false, json: "{}", error: validatedUrl.error })
		}

		const runtimeProvider = normalizeProviderId(request.provider) ?? request.provider.trim().toLowerCase()
		const webviewProvider = normalizeWebviewProviderId(request.provider) ?? runtimeProvider
		const configPatch: Record<string, unknown> = {
			actModeApiProvider: webviewProvider,
			planModeApiProvider: webviewProvider,
		}
		if (request.model?.trim()) {
			configPatch.actModeApiModelId = request.model.trim()
			configPatch.planModeApiModelId = request.model.trim()
		}
		if (validatedUrl.value) {
			if (runtimeProvider === "ollama") {
				configPatch.ollamaBaseUrl = validatedUrl.value
			} else if (runtimeProvider === "lmstudio") {
				configPatch.lmStudioBaseUrl = validatedUrl.value
			} else {
				configPatch.openAiBaseUrl = validatedUrl.value
			}
		}
		const secretKey = RUNTIME_PROVIDER_TO_SECRET_KEY[runtimeProvider]
		if (request.apiKey?.trim() && secretKey) {
			configPatch[secretKey] = request.apiKey.trim()
		}
		await controller.updateApiConfiguration(configPatch)

		if (request.apiKey?.trim() && !secretKey && controller.runtime?.isRunning()) {
			await controller.runtime
				.request("provider.saveKey", { provider: runtimeProvider, apiKey: request.apiKey.trim(), persist: true })
				.catch(() => undefined)
		}
	}

	let effectivePosture = controller.getActivePosture()
	let postureAdjusted = false
	if (!request.skipped && request.posture) {
		const meowSession = controller.meowaccSession.getStatus()
		const perms = meowSession.authenticated ? meowSession.effectivePermissions : undefined
		const resolved = resolveEnforcedPosture(request.posture, perms)
		effectivePosture = await controller.setActivePosture(resolved.posture)
		postureAdjusted = resolved.adjusted
	}

	const legalAccepted = Boolean(request.acceptTerms && request.acceptPrivacy)
	const telemetryOptIn = Boolean(request.acceptTelemetry)
	await controller.updatePersistedSettings({
		welcomeViewCompleted: true,
		isNewUser: false,
		telemetryOptIn,
		...(legalAccepted ? { legalAccepted: true, legalAcceptedAt: Date.now() } : {}),
	})
	if (!request.skipped) {
		await syncTelemetryOptInUnified(controller, telemetryOptIn).catch(() => undefined)
	}

	await controller.runtimeEventsSubscriptions.broadcast(
		RuntimeEventMessage.create({
			eventType: "onboarding.completed",
			payloadJson: JSON.stringify({
				skipped: Boolean(request.skipped),
				telemetryOptIn: Boolean(request.acceptTelemetry),
				legalAccepted,
				posture: effectivePosture,
				postureAdjusted,
			}),
			seq: 0,
		}),
	)
	await controller.emitTelemetryUpdated()

	return RuntimeJsonResponse.create({
		ok: true,
		json: JSON.stringify({
			welcomeViewCompleted: true,
			telemetryOptIn: Boolean(request.acceptTelemetry),
			legalAccepted,
			posture: effectivePosture,
			postureAdjusted,
		}),
	})
}

export async function signInMeowAcc(
	controller: IController,
	request: MeowAccSignInRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	if (request.password) {
		getDomainLogger().registerSecret(request.password)
	}
	if (request.endpoint?.trim()) {
		const validatedEndpoint = validateOnboardingBaseUrl(request.endpoint)
		if (!validatedEndpoint.ok) {
			return RuntimeJsonResponse.create({ ok: false, json: "{}", error: validatedEndpoint.error })
		}
	}
	try {
		const rawMode = (request.mode || "login").trim().toLowerCase()
		const normalizedMode = rawMode === "register" || rawMode === "signup" ? "signup" : "login"
		const summary = await enrollMeowAccUnified(controller, {
			mode: normalizedMode,
			email: request.email,
			password: request.password,
			displayName: request.displayName,
			workspaceName: request.workspaceName,
			tier: request.tier,
			endpoint: request.endpoint,
			acceptTerms: Boolean(request.acceptTerms),
			acceptPrivacy: Boolean(request.acceptPrivacy),
			acceptTelemetry: Boolean(request.acceptTelemetry),
			signal: context?.signal,
		})

		const normalized = await controller.applyMeowAccSummary(summary)
		await flushTelemetryOutbox(controller.storage, { signal: context?.signal }).catch(() => undefined)
		return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) })
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function getExecutionTelemetry(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const globalAll = controller.storage.globalState.getAll()
	const snapshot = controller.getExecutionTelemetrySnapshot()
	const sessionMetrics = aggregateSessionMetrics(controller, globalAll)

	let creditWatch: unknown = null
	let harnessTrends: unknown = null
	let personalInsights: unknown = null

	const meowacc =
		(await fetchMeowAccEntitlementUnified(controller, { sync: false, signal: context?.signal }).catch(() => null)) ?? null
	const normalizedMeow = meowacc ? normalizeMeowAccSummary(meowacc) : controller.meowaccSession.getStatus()
	const telemetryOptIn = Boolean(meowacc?.telemetryOptIn ?? meowacc?.telemetry_opt_in ?? globalAll.telemetryOptIn ?? false)
	const legalAccepted = Boolean(normalizedMeow.legalAccepted || globalAll.legalAccepted)

	if (normalizedMeow.authenticated) {
		const [creditRes, trendsRes, insightsRes] = await Promise.allSettled([
			fetchCreditWatchUnified(controller, { signal: context?.signal }),
			telemetryOptIn
				? fetchHarnessTrendsUnified(controller, { signal: context?.signal })
				: Promise.resolve(null),
			fetchPersonalInsightsUnified(controller, { days: 30, signal: context?.signal }),
		])
		if (creditRes.status === "fulfilled") creditWatch = creditRes.value
		if (trendsRes.status === "fulfilled") harnessTrends = trendsRes.value
		if (insightsRes.status === "fulfilled") personalInsights = insightsRes.value
	}

	return RuntimeJsonResponse.create({
		ok: true,
		json: JSON.stringify({
			snapshot,
			telemetryOptIn,
			legalAccepted,
			sessionMetrics,
			meowacc: normalizedMeow,
			telemetrySync: getTelemetrySyncStats(controller.storage),
			chatStorage: controller.storage.chatHistory.getStats(),
			creditWatch,
			harnessTrends,
			personalInsights,
		}),
	})
}

export async function setTelemetryOptIn(
	controller: IController,
	request: BooleanRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const telemetryOptIn = Boolean(request.value)
	await controller.updatePersistedSettings({ telemetryOptIn })
	const syncRes = await syncTelemetryOptInUnified(controller, telemetryOptIn, context?.signal)
	if (telemetryOptIn) {
		await flushTelemetryOutbox(controller.storage, { signal: context?.signal }).catch(() => undefined)
	}
	await controller.emitTelemetryUpdated()
	return RuntimeJsonResponse.create({
		ok: true,
		json: JSON.stringify({
			telemetryOptIn,
			syncedWithMeowAcc: syncRes.syncedWithMeowAcc,
			telemetrySync: getTelemetrySyncStats(controller.storage),
			...(syncRes.syncError ? { syncError: syncRes.syncError } : {}),
		}),
	})
}

export async function startMeowAccDeviceFlow(
	controller: IController,
	request: MeowAccDeviceStartRequest,
): Promise<RuntimeJsonResponse> {
	if (request.endpoint?.trim()) {
		const validatedEndpoint = validateOnboardingBaseUrl(request.endpoint)
		if (!validatedEndpoint.ok) {
			return RuntimeJsonResponse.create({ ok: false, json: "{}", error: validatedEndpoint.error })
		}
	}
	try {
		const res = await startMeowAccDeviceLinkFlow(controller, {
			endpoint: request.endpoint,
			provider: request.provider,
		})
		return RuntimeJsonResponse.create({ ok: Boolean(res.deviceCode || res.verificationUri), json: JSON.stringify(res) })
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function cancelMeowAccDeviceFlow(
	controller: IController,
	_request: EmptyRequest,
): Promise<RuntimeJsonResponse> {
	cancelMeowAccDeviceLinkFlow(controller)
	await controller.runtimeEventsSubscriptions.broadcast(
		RuntimeEventMessage.create({
			eventType: "meowacc.device",
			payloadJson: JSON.stringify({ status: "cancelled" }),
			seq: 0,
		}),
	)
	return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify({ cancelled: true }) })
}

export async function syncMeowAccEntitlement(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	try {
		const summary = await fetchMeowAccEntitlementUnified(controller, { sync: true, signal: context?.signal })
		if (!summary) {
			return RuntimeJsonResponse.create({
				ok: false,
				json: JSON.stringify(controller.meowaccSession.getStatus()),
				error: "heav3ns-micro runtime is not running and no MEOW/ACC session token is stored",
			})
		}
		const normalized = await controller.applyMeowAccSummary(summary)
		await flushTelemetryOutbox(controller.storage, { signal: context?.signal }).catch(() => undefined)
		return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) })
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: JSON.stringify(controller.meowaccSession.getStatus()),
			error: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function switchMeowAccWorkspace(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	try {
		const summary = await switchMeowAccWorkspaceUnified(controller, request.value, context?.signal)
		const normalized = await controller.applyMeowAccSummary(summary)
		await flushTelemetryOutbox(controller.storage, { signal: context?.signal }).catch(() => undefined)
		return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) })
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function signOutMeowAcc(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	cancelMeowAccDeviceLinkFlow(controller)
	await signOutMeowAccUnified(controller, context?.signal)
	const normalized = await controller.applyMeowAccSummary(null)
	return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) })
}
