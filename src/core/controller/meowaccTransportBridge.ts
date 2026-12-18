/** [LAYER: CORE] */
import type { IController } from "@core/controller/types"
import { getDomainLogger, getMeowAccTransport } from "@domain/interfaces/index"
import type {
	MeowAccDevicePollPayload,
	MeowAccDeviceStartPayload,
	MeowAccSummaryPayload,
} from "@domain/runtime-types"

const SECRET_BEARER_TOKEN_KEY = "meowaccBearerToken"
const STATE_ENDPOINT_URL_KEY = "meowaccEndpointUrl"
const STATE_INSTALL_HASH_KEY = "meowaccInstallHash"

interface StoredMeowAccCredentials {
	bearerToken?: string
	endpointUrl?: string
	installHash?: string
}

function getStoredMeowAccCredentials(controller: IController): StoredMeowAccCredentials {
	const bearerToken = controller.storage.secrets.get(SECRET_BEARER_TOKEN_KEY)?.trim() || undefined
	const endpointUrl =
		typeof controller.storage.globalState.get(STATE_ENDPOINT_URL_KEY) === "string"
			? String(controller.storage.globalState.get(STATE_ENDPOINT_URL_KEY)).trim() || undefined
			: undefined
	const installHash =
		typeof controller.storage.globalState.get(STATE_INSTALL_HASH_KEY) === "string"
			? String(controller.storage.globalState.get(STATE_INSTALL_HASH_KEY)).trim() || undefined
			: undefined
	return { bearerToken, endpointUrl, installHash }
}

export async function persistMeowAccBinding(
	controller: IController,
	summary: MeowAccSummaryPayload | null | undefined,
	endpointHint?: string,
): Promise<void> {
	if (!summary) return
	const token = (summary.bearerToken ?? summary.bearer_token ?? "").trim()
	if (token) {
		getDomainLogger().registerSecret(token)
		await controller.storage.secrets.update(SECRET_BEARER_TOKEN_KEY, token)
	}
	const endpoint = (summary.endpointUrl ?? summary.endpoint_url ?? endpointHint ?? "").trim()
	if (endpoint) {
		await controller.storage.globalState.update(STATE_ENDPOINT_URL_KEY, endpoint)
	}
	const installHash = (summary.clientInstallHash ?? summary.client_install_hash ?? "").trim()
	if (installHash) {
		await controller.storage.globalState.update(STATE_INSTALL_HASH_KEY, installHash)
	}
}

async function clearMeowAccCredentials(controller: IController): Promise<void> {
	await controller.storage.secrets.update(SECRET_BEARER_TOKEN_KEY, undefined)
	await controller.storage.globalState.update(STATE_INSTALL_HASH_KEY, undefined)
}

function isUnauthorizedError(err: unknown): boolean {
	return typeof err === "object" && err !== null && (err as { status?: number }).status === 401
}

export async function enrollMeowAccUnified(
	controller: IController,
	params: {
		mode: "login" | "signup"
		email?: string
		password?: string
		displayName?: string
		workspaceName?: string
		tier?: string
		endpoint?: string
		acceptTerms: boolean
		acceptPrivacy: boolean
		acceptTelemetry: boolean
		signal?: AbortSignal
	},
): Promise<MeowAccSummaryPayload> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		const summary = await rt.request<MeowAccSummaryPayload>(
			"meowaccSignIn",
			{
				mode: params.mode,
				...(params.email ? { email: params.email } : {}),
				...(params.password ? { password: params.password } : {}),
				...(params.displayName ? { displayName: params.displayName } : {}),
				...(params.workspaceName ? { workspaceName: params.workspaceName } : {}),
				...(params.tier ? { tier: params.tier } : {}),
				...(params.endpoint ? { endpoint: params.endpoint } : {}),
				acceptTerms: Boolean(params.acceptTerms),
				acceptPrivacy: Boolean(params.acceptPrivacy),
				acceptTelemetry: Boolean(params.acceptTelemetry),
				accept_telemetry_policy: Boolean(params.acceptTelemetry),
			},
			{ signal: params.signal },
		)
		await persistMeowAccBinding(controller, summary, params.endpoint)
		return summary
	}

	const transport = getMeowAccTransport()
	if (!transport) {
		throw new Error("heav3ns-micro runtime is not running and direct MEOW/ACC transport is unavailable")
	}
	if (!params.email?.trim() || !params.password) {
		throw new Error("Email and password are required to sign in to MEOW/ACC.")
	}
	const summary = await transport.enroll({
		endpoint: params.endpoint,
		mode: params.mode,
		email: params.email.trim(),
		password: params.password,
		displayName: params.displayName,
		workspaceName: params.workspaceName,
		tier: params.tier,
		acceptTerms: params.acceptTerms,
		acceptPrivacy: params.acceptPrivacy,
		acceptTelemetryPolicy: params.acceptTelemetry,
		signal: params.signal,
	})
	await persistMeowAccBinding(controller, summary, params.endpoint)
	return summary
}

export async function fetchMeowAccEntitlementUnified(
	controller: IController,
	options: { sync: boolean; signal?: AbortSignal },
): Promise<MeowAccSummaryPayload | undefined> {
	const rt = controller.runtime?.isRunning() ? controller.runtime : options.sync ? await controller.ensureRuntime() : null
	if (rt) {
		const summary = await rt.request<MeowAccSummaryPayload>(
			"meowaccStatus",
			{ sync: options.sync },
			{ signal: options.signal },
		)
		if (summary?.authenticated) {
			await persistMeowAccBinding(controller, summary)
			return summary
		}
	}

	const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
	const transport = getMeowAccTransport()
	if (!bearerToken || !transport) {
		return undefined
	}

	try {
		const summary = await transport.getEntitlement({
			endpoint: endpointUrl,
			bearerToken,
			signal: options.signal,
		})
		await persistMeowAccBinding(controller, summary, endpointUrl)
		return summary
	} catch (err) {
		if (isUnauthorizedError(err)) {
			await clearMeowAccCredentials(controller)
			await controller.applyMeowAccSummary(null)
		}
		throw err
	}
}

export async function switchMeowAccWorkspaceUnified(
	controller: IController,
	orgId: string,
	signal?: AbortSignal,
): Promise<MeowAccSummaryPayload> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		const summary = await rt.request<MeowAccSummaryPayload>("meowaccSwitchOrg", { orgId }, { signal })
		await persistMeowAccBinding(controller, summary)
		return summary
	}

	const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
	const transport = getMeowAccTransport()
	if (!bearerToken || !transport) {
		throw new Error("heav3ns-micro runtime is not running and no MEOW/ACC session token is stored")
	}
	const summary = await transport.switchWorkspace({
		endpoint: endpointUrl,
		bearerToken,
		orgId,
		signal,
	})
	await persistMeowAccBinding(controller, summary, endpointUrl)
	return summary
}

export async function syncTelemetryOptInUnified(
	controller: IController,
	telemetryOptIn: boolean,
	signal?: AbortSignal,
): Promise<{ syncedWithMeowAcc: boolean; syncError?: string }> {
	let synced = false
	let syncError: string | undefined

	const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
	const transport = getMeowAccTransport()
	if (bearerToken && transport) {
		try {
			await transport.updateTelemetryOptIn({
				endpoint: endpointUrl,
				bearerToken,
				telemetryOptIn,
				signal,
			})
			synced = true
		} catch (err) {
			syncError = err instanceof Error ? err.message : String(err)
			if (isUnauthorizedError(err)) {
				await clearMeowAccCredentials(controller)
				await controller.applyMeowAccSummary(null)
			}
		}
	}

	if (controller.runtime?.isRunning() && controller.storage.globalState.get("meowaccAuthenticated")) {
		try {
			await controller.runtime.request("meowaccSetTelemetryOptIn", { telemetryOptIn }, { signal })
			synced = true
		} catch {
			// Runtime may not implement direct telemetry toggle RPC; keep direct HTTP sync result.
		}
	}

	return { syncedWithMeowAcc: synced, ...(syncError ? { syncError } : {}) }
}

export async function signOutMeowAccUnified(controller: IController, signal?: AbortSignal): Promise<void> {
	const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
	const transport = getMeowAccTransport()
	if (bearerToken && transport) {
		await transport.logout({ endpoint: endpointUrl, bearerToken, signal }).catch(() => undefined)
	}
	if (controller.runtime?.isRunning()) {
		await controller.runtime.request("meowaccSignOut", {}, { signal }).catch(() => undefined)
	}
	await clearMeowAccCredentials(controller)
}

export async function startMeowAccDeviceFlowUnified(
	controller: IController,
	options: { endpoint?: string; provider?: string; signal?: AbortSignal },
): Promise<{ payload: MeowAccDeviceStartPayload; via: "runtime" | "direct" }> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		const startParams: Record<string, unknown> = { clientName: "MEOWACC-VS" }
		if (options.endpoint?.trim()) startParams.endpoint = options.endpoint.trim()
		if (options.provider?.trim()) startParams.provider = options.provider.trim()
		const payload = await rt.request<MeowAccDeviceStartPayload>("meowaccDeviceStart", startParams, {
			signal: options.signal,
		})
		return { payload: payload ?? {}, via: "runtime" }
	}

	const transport = getMeowAccTransport()
	if (!transport) {
		return { payload: {}, via: "direct" }
	}
	const payload = await transport.startDeviceFlow({
		endpoint: options.endpoint,
		provider: options.provider,
		clientName: "MEOWACC-VS",
		signal: options.signal,
	})
	return { payload, via: "direct" }
}

export async function pollMeowAccDeviceFlowUnified(
	controller: IController,
	options: { deviceCode: string; endpoint?: string; via: "runtime" | "direct"; signal?: AbortSignal },
): Promise<MeowAccDevicePollPayload | undefined> {
	if (options.via === "runtime") {
		if (!controller.runtime?.isRunning()) return undefined
		const pollParams: Record<string, unknown> = { deviceCode: options.deviceCode }
		if (options.endpoint) pollParams.endpoint = options.endpoint
		return controller.runtime
			.request<MeowAccDevicePollPayload>("meowaccDevicePoll", pollParams, { signal: options.signal })
			.catch(() => undefined)
	}

	const transport = getMeowAccTransport()
	if (!transport) return undefined
	return transport
		.pollDeviceFlow({
			endpoint: options.endpoint,
			deviceCode: options.deviceCode,
			signal: options.signal,
		})
		.catch(() => undefined)
}

export async function fetchCreditWatchUnified(
	controller: IController,
	options: { provider?: string; signal?: AbortSignal } = {},
): Promise<unknown> {
	if (controller.runtime?.isRunning()) {
		const res = await controller.runtime
			.request<unknown>("meowaccCreditWatch", options.provider ? { provider: options.provider } : {}, {
				signal: options.signal,
			})
			.catch(() => null)
		if (res !== null) return res
	}
	const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
	const transport = getMeowAccTransport()
	if (!transport) return null
	return transport
		.getCreditWatch({
			endpoint: endpointUrl,
			bearerToken,
			provider: options.provider,
			signal: options.signal,
		})
		.catch(() => null)
}

export async function fetchHarnessTrendsUnified(
	controller: IController,
	options: { query?: Record<string, unknown>; signal?: AbortSignal } = {},
): Promise<unknown> {
	if (controller.runtime?.isRunning()) {
		const res = await controller.runtime
			.request<unknown>("meowaccHarnessTrends", options.query ?? {}, { signal: options.signal })
			.catch(() => null)
		if (res !== null) return res
	}
	const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
	const transport = getMeowAccTransport()
	if (!transport) return null
	return transport
		.getHarnessTrends({
			endpoint: endpointUrl,
			bearerToken,
			query: options.query,
			signal: options.signal,
		})
		.catch(() => null)
}
