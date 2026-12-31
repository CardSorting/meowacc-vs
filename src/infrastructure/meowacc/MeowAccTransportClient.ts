/** [LAYER: INFRASTRUCTURE] */
import { createHash } from "node:crypto"
import {
	getDomainLogger,
	type IMeowAccTransportClient,
	type MeowAccDeviceStartParams,
	type MeowAccEnrollParams,
	type MeowAccTelemetryIngestResult,
	registerMeowAccTransport,
} from "@domain/interfaces/index"
import type {
	MeowAccDevicePollPayload,
	MeowAccDeviceStartPayload,
	MeowAccSummaryPayload,
} from "@domain/runtime-types"
import { assertPublicHttpUrl } from "@infrastructure/security"
import { detectArch, detectOsFamily } from "@plumbing/registry"

const DEFAULT_MEOWACC_ENDPOINT = "https://meowacc.com"
const DEFAULT_TIMEOUT_MS = 15_000
const EXTENSION_ID = "meowacc.meowacc-vs"
const CLIENT_NAME = "MEOWACC-VS"
const CLIENT_VERSION = "0.1.10"

export class MeowAccHttpError extends Error {
	public readonly status: number
	public readonly code?: string

	constructor(status: number, message: string, code?: string) {
		super(message)
		this.name = "MeowAccHttpError"
		this.status = status
		this.code = code
	}
}

function isLoopbackEndpoint(parsed: URL): boolean {
	const host = parsed.hostname.replace(/^\[/, "").replace(/\]$/, "").toLowerCase()
	return host === "localhost" || host === "127.0.0.1" || host === "::1"
}

async function resolveSafeEndpoint(rawEndpoint?: string): Promise<string> {
	const trimmed = (rawEndpoint ?? "").trim()
	const candidate = trimmed || DEFAULT_MEOWACC_ENDPOINT
	let parsed: URL
	try {
		parsed = new URL(candidate)
	} catch {
		throw new Error(`Invalid MEOW/ACC endpoint URL: ${candidate}`)
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		throw new Error(`Unsupported MEOW/ACC endpoint protocol: ${parsed.protocol}`)
	}
	if (parsed.username || parsed.password) {
		throw new Error("MEOW/ACC endpoint URL must not contain embedded credentials")
	}
	if (!isLoopbackEndpoint(parsed)) {
		await assertPublicHttpUrl(parsed.toString())
	}
	return parsed.toString().replace(/\/+$/, "")
}

function composeSignal(external?: AbortSignal, timeoutMs = DEFAULT_TIMEOUT_MS): {
	signal: AbortSignal
	cleanup: () => void
} {
	const controller = new AbortController()
	const timer = setTimeout(() => {
		controller.abort(new Error(`MEOW/ACC request timed out after ${timeoutMs}ms`))
	}, timeoutMs)
	timer.unref?.()

	const onExternalAbort = () => controller.abort(external?.reason)
	if (external) {
		if (external.aborted) {
			controller.abort(external.reason)
		} else {
			external.addEventListener("abort", onExternalAbort, { once: true })
		}
	}

	return {
		signal: controller.signal,
		cleanup: () => {
			clearTimeout(timer)
			external?.removeEventListener("abort", onExternalAbort)
		},
	}
}

type FetchLike = typeof fetch

export class MeowAccTransportClient implements IMeowAccTransportClient {
	private readonly fetchImpl: FetchLike
	private readonly timeoutMs: number

	constructor(options: { fetchImpl?: FetchLike; timeoutMs?: number } = {}) {
		this.fetchImpl = options.fetchImpl ?? globalThis.fetch
		this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
	}

	private async requestJson<T>(options: {
		endpoint?: string
		path: string
		method: "GET" | "POST" | "PATCH"
		bearerToken?: string
		body?: unknown
		extraHeaders?: Record<string, string>
		includePayloadSha256?: boolean
		signal?: AbortSignal
	}): Promise<{ data: T; baseUrl: string }> {
		const baseUrl = await resolveSafeEndpoint(options.endpoint)
		const url = `${baseUrl}${options.path}`
		const headers: Record<string, string> = {
			Accept: "application/json",
			"User-Agent": `${CLIENT_NAME}/${CLIENT_VERSION}`,
			"X-Client-Name": CLIENT_NAME,
			"X-Extension-Id": EXTENSION_ID,
			"X-MEOWACC-Harness": "meowacc-vs",
			...options.extraHeaders,
		}

		if (options.bearerToken?.trim()) {
			const token = options.bearerToken.trim()
			getDomainLogger().registerSecret(token)
			headers.Authorization = `Bearer ${token}`
		}

		let bodyStr: string | undefined
		if (options.body !== undefined) {
			bodyStr = JSON.stringify(options.body)
			headers["Content-Type"] = "application/json"
			if (options.includePayloadSha256) {
				headers["X-HEAV3NS-Payload-SHA256"] = createHash("sha256").update(bodyStr, "utf8").digest("hex")
			}
		}

		const { signal, cleanup } = composeSignal(options.signal, this.timeoutMs)
		try {
			const response = await this.fetchImpl(url, {
				method: options.method,
				headers,
				body: bodyStr,
				signal,
			})
			const rawText = await response.text()
			let parsed: unknown = {}
			if (rawText.trim()) {
				try {
					parsed = JSON.parse(rawText)
				} catch {
					parsed = { message: rawText }
				}
			}
			if (!response.ok) {
				const errObj = (parsed && typeof parsed === "object" ? parsed : {}) as {
					error?: string
					message?: string
				}
				const message =
					(typeof errObj.message === "string" && errObj.message.trim()) ||
					(typeof errObj.error === "string" && errObj.error.trim()) ||
					`MEOW/ACC request failed (${response.status})`
				throw new MeowAccHttpError(response.status, message, typeof errObj.error === "string" ? errObj.error : undefined)
			}
			return { data: parsed as T, baseUrl }
		} finally {
			cleanup()
		}
	}

	public async enroll(params: MeowAccEnrollParams): Promise<MeowAccSummaryPayload> {
		if (params.password) {
			getDomainLogger().registerSecret(params.password)
		}
		const payload: Record<string, unknown> = {
			mode: params.mode,
			email: params.email.trim(),
			password: params.password,
			device_label: params.deviceLabel?.trim() || `${CLIENT_NAME} (${detectOsFamily()}/${detectArch()})`,
			accept_terms: Boolean(params.acceptTerms),
			accept_privacy: Boolean(params.acceptPrivacy),
			accept_telemetry_policy: Boolean(params.acceptTelemetryPolicy),
		}
		if (params.displayName?.trim()) payload.display_name = params.displayName.trim()
		if (params.workspaceName?.trim()) payload.workspace_name = params.workspaceName.trim()
		if (params.orgId?.trim()) payload.org_id = params.orgId.trim()
		if (params.tier?.trim()) payload.tier = params.tier.trim().toLowerCase()

		const { data, baseUrl } = await this.requestJson<MeowAccSummaryPayload>({
			endpoint: params.endpoint,
			path: "/api/auth/client-enroll",
			method: "POST",
			body: payload,
			signal: params.signal,
		})
		const token = data.bearer_token ?? data.bearerToken
		if (token) getDomainLogger().registerSecret(token)
		return { ...data, authenticated: true, endpointUrl: baseUrl }
	}

	public async startDeviceFlow(params: MeowAccDeviceStartParams): Promise<MeowAccDeviceStartPayload> {
		const body: Record<string, unknown> = {
			client_name: params.clientName?.trim() || CLIENT_NAME,
			app_version: params.appVersion?.trim() || CLIENT_VERSION,
			os_family: params.osFamily?.trim() || detectOsFamily(),
			arch: params.arch?.trim() || detectArch(),
		}
		if (params.provider?.trim()) {
			body.provider = params.provider.trim().toLowerCase()
		}
		const { data, baseUrl } = await this.requestJson<MeowAccDeviceStartPayload>({
			endpoint: params.endpoint,
			path: "/api/auth/device/start",
			method: "POST",
			body,
			signal: params.signal,
		})
		return {
			endpointUrl: baseUrl,
			deviceCode: data.deviceCode ?? data.device_code,
			userCode: data.userCode ?? data.user_code,
			verificationUri: data.verificationUri ?? data.verification_uri,
			expiresInSecs: data.expiresInSecs ?? data.expires_in_secs,
			intervalSecs: data.intervalSecs ?? data.interval_secs,
			authProvider: data.authProvider ?? data.auth_provider,
		}
	}

	public async pollDeviceFlow(params: {
		endpoint?: string
		deviceCode: string
		signal?: AbortSignal
	}): Promise<MeowAccDevicePollPayload> {
		const { data, baseUrl } = await this.requestJson<MeowAccDevicePollPayload>({
			endpoint: params.endpoint,
			path: "/api/auth/device/poll",
			method: "POST",
			body: { device_code: params.deviceCode },
			signal: params.signal,
		})
		const rawBinding = data.binding ?? data.summary
		if (rawBinding) {
			const token = rawBinding.bearer_token ?? rawBinding.bearerToken
			if (token) getDomainLogger().registerSecret(token)
			const enriched: MeowAccSummaryPayload = {
				...rawBinding,
				authenticated: true,
				endpointUrl: baseUrl,
			}
			return {
				status: data.status,
				authenticated: data.status === "approved" || data.authenticated,
				binding: enriched,
				summary: enriched,
			}
		}
		return data
	}

	public async getEntitlement(params: {
		endpoint?: string
		bearerToken: string
		signal?: AbortSignal
	}): Promise<MeowAccSummaryPayload> {
		const { data, baseUrl } = await this.requestJson<MeowAccSummaryPayload>({
			endpoint: params.endpoint,
			path: "/api/auth/client-entitlement",
			method: "GET",
			bearerToken: params.bearerToken,
			extraHeaders: { "Cache-Control": "no-store" },
			signal: params.signal,
		})
		return { ...data, authenticated: true, endpointUrl: baseUrl }
	}

	public async switchWorkspace(params: {
		endpoint?: string
		bearerToken: string
		orgId: string
		signal?: AbortSignal
	}): Promise<MeowAccSummaryPayload> {
		const { data, baseUrl } = await this.requestJson<MeowAccSummaryPayload>({
			endpoint: params.endpoint,
			path: "/api/auth/client-switch-workspace",
			method: "POST",
			bearerToken: params.bearerToken,
			body: { org_id: params.orgId },
			signal: params.signal,
		})
		const token = data.bearer_token ?? data.bearerToken
		if (token) getDomainLogger().registerSecret(token)
		return { ...data, authenticated: true, endpointUrl: baseUrl }
	}

	public async updateTelemetryOptIn(params: {
		endpoint?: string
		bearerToken: string
		telemetryOptIn: boolean
		signal?: AbortSignal
	}): Promise<{ telemetryOptIn: boolean }> {
		const { data } = await this.requestJson<{ telemetry_contributor_opt_in?: boolean }>({
			endpoint: params.endpoint,
			path: "/api/auth/settings",
			method: "PATCH",
			bearerToken: params.bearerToken,
			body: { telemetry_contributor_opt_in: Boolean(params.telemetryOptIn) },
			signal: params.signal,
		})
		return {
			telemetryOptIn:
				data.telemetry_contributor_opt_in !== undefined
					? Boolean(data.telemetry_contributor_opt_in)
					: Boolean(params.telemetryOptIn),
		}
	}

	public async logout(params: { endpoint?: string; bearerToken: string; signal?: AbortSignal }): Promise<void> {
		await this.requestJson<{ ok?: boolean }>({
			endpoint: params.endpoint,
			path: "/api/auth/logout",
			method: "POST",
			bearerToken: params.bearerToken,
			signal: params.signal,
		})
	}

	public async getCreditWatch(params: {
		endpoint?: string
		bearerToken?: string
		provider?: string
		signal?: AbortSignal
	}): Promise<unknown> {
		const prov = params.provider?.trim()
		const path = prov
			? `/api/creditwatch/v1/providers/${encodeURIComponent(prov)}`
			: "/api/creditwatch/v1/overview"
		const { data } = await this.requestJson<unknown>({
			endpoint: params.endpoint,
			path,
			method: "GET",
			bearerToken: params.bearerToken,
			signal: params.signal,
		})
		return data
	}

	public async getHarnessTrends(params: {
		endpoint?: string
		bearerToken?: string
		query?: Record<string, unknown>
		signal?: AbortSignal
	}): Promise<unknown> {
		const search = new URLSearchParams()
		if (params.query) {
			for (const [k, v] of Object.entries(params.query)) {
				if (v !== undefined && v !== null && String(v).trim() !== "") {
					search.set(k, String(v))
				}
			}
		}
		const qs = search.toString()
		const { data } = await this.requestJson<unknown>({
			endpoint: params.endpoint,
			path: qs ? `/api/telemetry/trends?${qs}` : "/api/telemetry/trends",
			method: "GET",
			bearerToken: params.bearerToken,
			signal: params.signal,
		})
		return data
	}

	public async getPersonalInsights(params: {
		endpoint?: string
		bearerToken: string
		days?: number
		signal?: AbortSignal
	}): Promise<unknown> {
		const days = Math.max(1, Math.min(365, Math.trunc(params.days ?? 30)))
		const { data } = await this.requestJson<unknown>({
			endpoint: params.endpoint,
			path: `/api/account/insights?days=${days}&scope=personal`,
			method: "GET",
			bearerToken: params.bearerToken,
			extraHeaders: { "Cache-Control": "no-store" },
			signal: params.signal,
		})
		return data
	}

	public async ingestTelemetryEvents(params: {
		endpoint?: string
		bearerToken: string
		events: Record<string, unknown>[]
		signal?: AbortSignal
	}): Promise<MeowAccTelemetryIngestResult> {
		const { data } = await this.requestJson<{
			accepted?: number
			enriched?: number
			deduplicated?: number
			rejected_privacy?: number
			rejected_invalid?: number
		}>({
			endpoint: params.endpoint,
			path: "/api/telemetry/ingest",
			method: "POST",
			bearerToken: params.bearerToken,
			body: { events: params.events },
			includePayloadSha256: true,
			signal: params.signal,
		})
		return {
			accepted: data.accepted ?? 0,
			enriched: data.enriched,
			deduplicated: data.deduplicated,
			rejectedPrivacy: data.rejected_privacy,
			rejectedInvalid: data.rejected_invalid,
		}
	}
}

registerMeowAccTransport(new MeowAccTransportClient())
