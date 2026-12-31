/** [LAYER: CORE] */
import { syncMcpSettingsToDisk } from "@core/controller/mcp/index"
import type { IController } from "@core/controller/types"
import { getDomainLogger, getMeowAccTransport } from "@domain/interfaces/index"
import type {
	MeowAccDevicePollPayload,
	MeowAccDeviceStartPayload,
	MeowAccSummaryPayload,
} from "@domain/runtime-types"
import { McpServer, McpServerStatus, McpServers } from "@shared/proto/dietcode/mcp"

const SECRET_BEARER_TOKEN_KEY = "meowaccBearerToken"
const STATE_ENDPOINT_URL_KEY = "meowaccEndpointUrl"
const STATE_INSTALL_HASH_KEY = "meowaccInstallHash"
const STATE_LAST_SUMMARY_KEY = "meowaccLastSummary"
const DEFAULT_MEOWACC_ENDPOINT = "https://meowacc.com"
const MEOWACC_MCP_SERVER_NAME = "meowacc"

interface StoredMeowAccCredentials {
	bearerToken?: string
	endpointUrl?: string
	installHash?: string
}

export function getStoredMeowAccCredentials(controller: IController): StoredMeowAccCredentials {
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

function stripSecretsFromSummary(
	summary: MeowAccSummaryPayload,
	endpointHint?: string,
): MeowAccSummaryPayload {
	const sanitized: MeowAccSummaryPayload = { ...summary }
	delete sanitized.bearerToken
	delete sanitized.bearer_token
	const endpoint = (summary.endpointUrl ?? summary.endpoint_url ?? endpointHint ?? "").trim()
	if (endpoint) {
		sanitized.endpointUrl = endpoint
	}
	return sanitized
}

export function getCachedMeowAccSummary(controller: IController): MeowAccSummaryPayload | undefined {
	const raw = controller.storage.globalState.get<unknown>(STATE_LAST_SUMMARY_KEY)
	if (!raw || typeof raw !== "object") return undefined
	const summary = raw as MeowAccSummaryPayload
	if (!summary.authenticated && !summary.accountId && !summary.account_id) return undefined
	return { ...summary, authenticated: true }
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
	const isAuthed = Boolean(
		summary.authenticated === true ||
			(summary.authenticated !== false && Boolean(summary.accountId ?? summary.account_id ?? token)),
	)
	if (isAuthed) {
		await controller.storage.globalState.update(
			STATE_LAST_SUMMARY_KEY,
			stripSecretsFromSummary(summary, endpointHint),
		)
	}
}

export async function clearMeowAccCredentials(controller: IController): Promise<void> {
	await controller.storage.secrets.update(SECRET_BEARER_TOKEN_KEY, undefined)
	await controller.storage.globalState.update(STATE_INSTALL_HASH_KEY, undefined)
	await controller.storage.globalState.update(STATE_LAST_SUMMARY_KEY, undefined)
}

export function isUnauthorizedError(err: unknown): boolean {
	return typeof err === "object" && err !== null && (err as { status?: number }).status === 401
}

/**
 * Keeps a managed `"meowacc"` Streamable HTTP MCP server entry aligned with the user's
 * active MEOW/ACC workspace and bearer token (never touching unrelated user MCP servers).
 */
export async function syncMeowAccMcpServerEntry(
	controller: IController,
	authenticated: boolean,
	endpointHint?: string,
): Promise<void> {
	try {
		const current = await controller.getMcpServers()
		const existing = current.mcpServers.find((s) => s.name === MEOWACC_MCP_SERVER_NAME)
		const existingConfig = existing
			? (() => {
					try {
						return JSON.parse(existing.config || "{}") as Record<string, unknown>
					} catch {
						return {}
					}
				})()
			: null
		const isManagedBySync = !existing || existingConfig?.managedBy === "meowacc-sync"
		if (!isManagedBySync) return

		if (!authenticated) {
			if (!existing) return
			const filtered = current.mcpServers.filter((s) => s.name !== MEOWACC_MCP_SERVER_NAME)
			const saved = await controller.setMcpServers(McpServers.create({ mcpServers: filtered }))
			await syncMcpSettingsToDisk(controller, saved).catch(() => undefined)
			return
		}

		const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
		const base = (endpointHint ?? endpointUrl ?? DEFAULT_MEOWACC_ENDPOINT).trim().replace(/\/+$/, "")
		const mcpUrl = `${base || DEFAULT_MEOWACC_ENDPOINT}/mcp`
		const configObj: Record<string, unknown> = {
			url: mcpUrl,
			type: "streamableHttp",
			managedBy: "meowacc-sync",
			headers: {
				"X-MEOWACC-Harness": "meowacc-vs",
				...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
			},
		}
		const nextConfigJson = JSON.stringify(configObj)
		if (existing && existing.config === nextConfigJson && !existing.disabled) {
			return
		}
		const nextServer = McpServer.create({
			name: MEOWACC_MCP_SERVER_NAME,
			config: nextConfigJson,
			status: McpServerStatus.MCP_SERVER_STATUS_CONNECTED,
			tools: existing?.tools ?? [],
			resources: existing?.resources ?? [],
			resourceTemplates: existing?.resourceTemplates ?? [],
			prompts: existing?.prompts ?? [],
			disabled: false,
		})
		const nextList = [
			...current.mcpServers.filter((s) => s.name !== MEOWACC_MCP_SERVER_NAME),
			nextServer,
		]
		const saved = await controller.setMcpServers(McpServers.create({ mcpServers: nextList }))
		await syncMcpSettingsToDisk(controller, saved).catch(() => undefined)
	} catch {
		// Best-effort MCP registration; never block auth or session sync.
	}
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
		try {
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
		} catch (rtErr) {
			const transport = getMeowAccTransport()
			if (!transport || !params.email?.trim() || !params.password) {
				throw rtErr
			}
			getDomainLogger().warn("[MEOWACC] Runtime sign-in failed, falling back to direct transport:", rtErr)
		}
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
	options: { sync: boolean; signal?: AbortSignal; allowCachedFallback?: boolean },
): Promise<MeowAccSummaryPayload | undefined> {
	const rt = controller.runtime?.isRunning()
		? controller.runtime
		: options.sync
			? await controller.ensureRuntime()
			: null
	let runtimeErr: unknown
	if (rt) {
		try {
			const summary = await rt.request<MeowAccSummaryPayload>(
				"meowaccStatus",
				{ sync: options.sync },
				{ signal: options.signal },
			)
			if (summary?.authenticated) {
				await persistMeowAccBinding(controller, summary)
				return summary
			}
		} catch (err) {
			runtimeErr = err
		}
	}

	const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
	const transport = getMeowAccTransport()
	if (!bearerToken || !transport) {
		if (runtimeErr) throw runtimeErr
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
			throw err
		}
		if (options.allowCachedFallback !== false && !options.sync) {
			const cached = getCachedMeowAccSummary(controller)
			if (cached) return cached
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
		try {
			const summary = await rt.request<MeowAccSummaryPayload>("meowaccSwitchOrg", { orgId }, { signal })
			if (summary?.authenticated || summary?.orgId || summary?.org_id) {
				await persistMeowAccBinding(controller, summary)
				return summary
			}
		} catch (rtErr) {
			const { bearerToken } = getStoredMeowAccCredentials(controller)
			if (!bearerToken || !getMeowAccTransport()) {
				throw rtErr
			}
			getDomainLogger().warn("[MEOWACC] Runtime workspace switch failed, falling back to direct transport:", rtErr)
		}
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
		try {
			const startParams: Record<string, unknown> = { clientName: "MEOWACC-VS" }
			if (options.endpoint?.trim()) startParams.endpoint = options.endpoint.trim()
			if (options.provider?.trim()) startParams.provider = options.provider.trim()
			const payload = await rt.request<MeowAccDeviceStartPayload>("meowaccDeviceStart", startParams, {
				signal: options.signal,
			})
			if (payload?.deviceCode || payload?.device_code || payload?.verificationUri || payload?.verification_uri) {
				return { payload, via: "runtime" }
			}
		} catch (rtErr) {
			if (!getMeowAccTransport()) throw rtErr
			getDomainLogger().warn("[MEOWACC] Runtime device start failed, falling back to direct transport:", rtErr)
		}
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

export async function fetchPersonalInsightsUnified(
	controller: IController,
	options: { days?: number; signal?: AbortSignal } = {},
): Promise<unknown> {
	const { bearerToken, endpointUrl } = getStoredMeowAccCredentials(controller)
	const transport = getMeowAccTransport()
	if (!bearerToken || !transport) return null
	return transport
		.getPersonalInsights({
			endpoint: endpointUrl,
			bearerToken,
			days: options.days,
			signal: options.signal,
		})
		.catch(() => null)
}
