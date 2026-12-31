/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index"
import {
	fetchMeowAccEntitlementUnified,
	persistMeowAccBinding,
	pollMeowAccDeviceFlowUnified,
	signOutMeowAccUnified,
	startMeowAccDeviceFlowUnified,
	switchMeowAccWorkspaceUnified,
} from "@core/controller/meowaccTransportBridge"
import type { IController } from "@core/controller/types"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import type { MeowAccDeviceStartPayload, MeowAccSummaryPayload } from "@domain/runtime-types"
import {
	AuthState,
	type GetOrganizationCreditsRequest,
	OrganizationCreditsData,
	UserCreditsBalance,
	UserCreditsData,
	UserInfo,
	UserOrganization,
	UserOrganizationsResponse,
	type UserOrganizationUpdateRequest,
} from "@shared/proto/dietcode/account"
import { Empty, type EmptyRequest, String as ProtoString, type StringRequest } from "@shared/proto/dietcode/common"
import { RuntimeEventMessage } from "@shared/proto/dietcode/runtime"

const activePollCancels = new WeakMap<IController, () => void>()

function toAuthState(summary: {
	authenticated?: boolean
	accountId?: string
	seatId?: string
	displayName?: string
	email?: string
	seatHandle?: string
	endpointUrl?: string
} | undefined): AuthState {
	if (!summary?.authenticated) {
		return AuthState.create({ user: undefined })
	}
	return AuthState.create({
		user: UserInfo.create({
			uid: summary.accountId ?? summary.seatId ?? "meowacc",
			displayName: summary.displayName ?? summary.seatHandle ?? "MEOWACC User",
			email: summary.email ?? summary.seatHandle ?? "",
			appBaseUrl: summary.endpointUrl ?? "",
		}),
	})
}

export async function subscribeToAuthStatusUpdate(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<AuthState>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.authStatusSubscriptions.subscribe(
		responseStream,
		async () => {
			const current = controller.meowaccSession.getStatus()
			if (current.authenticated) {
				return toAuthState(current)
			}
			const summary = await fetchMeowAccEntitlementUnified(controller, {
				sync: false,
				signal: context?.signal,
				allowCachedFallback: true,
			}).catch(() => undefined)
			if (summary?.authenticated) {
				const normalized = await controller.applyMeowAccSummary(summary)
				return toAuthState(normalized)
			}
			return AuthState.create({ user: undefined })
		},
		{
			registry: controller.requestRegistry,
			requestId,
			signal: context?.signal,
		},
	)
}

export function cancelMeowAccDeviceLinkFlow(controller: IController): void {
	const cancel = activePollCancels.get(controller)
	if (cancel) {
		activePollCancels.delete(controller)
		cancel()
	}
	controller.meowaccSession.clearDeviceFlow()
}

export async function startMeowAccDeviceLinkFlow(
	controller: IController,
	options: { endpoint?: string; provider?: string } = {},
): Promise<MeowAccDeviceStartPayload> {
	const { payload: res, via } = await startMeowAccDeviceFlowUnified(controller, options).catch(() => ({
		payload: {} as MeowAccDeviceStartPayload,
		via: "direct" as const,
	}))
	const verificationUri = res?.verificationUri ?? res?.verification_uri ?? ""
	if (verificationUri) {
		await getHostProvider().hostBridge.envClient.openExternal({ value: verificationUri }).catch(() => undefined)
	}

	const deviceCode = res?.deviceCode ?? res?.device_code
	if (deviceCode) {
		cancelMeowAccDeviceLinkFlow(controller)
		const endpointUrl = res.endpointUrl ?? options.endpoint?.trim() ?? ""
		const intervalMs = Math.max(1500, (res.intervalSecs ?? res.interval_secs ?? 2) * 1000)
		const expiresInMs = Math.max(30_000, (res.expiresInSecs ?? res.expires_in_secs ?? 300) * 1000)
		const startedAt = Date.now()
		let timer: ReturnType<typeof setTimeout> | undefined
		let cancelled = false
		let unregisterCleanup: (() => void) | undefined

		const flowState = {
			deviceCode,
			userCode: res.userCode ?? res.user_code ?? "",
			verificationUri,
			endpointUrl,
			authProvider: res.authProvider ?? res.auth_provider ?? options.provider,
			expiresAtMs: startedAt + expiresInMs,
			status: "waiting" as const,
		}
		controller.meowaccSession.setDeviceFlow(flowState)
		await controller.runtimeEventsSubscriptions
			.broadcast(
				RuntimeEventMessage.create({
					eventType: "meowacc.device",
					payloadJson: JSON.stringify(flowState),
					seq: 0,
				}),
			)
			.catch(() => undefined)

		const cancelPoll = () => {
			cancelled = true
			if (timer) {
				clearTimeout(timer)
				timer = undefined
			}
			unregisterCleanup?.()
			unregisterCleanup = undefined
			if (activePollCancels.get(controller) === cancelPoll) {
				activePollCancels.delete(controller)
			}
		}

		unregisterCleanup = controller.registerCleanup(cancelPoll)
		activePollCancels.set(controller, cancelPoll)

		const emitDeviceStatus = async (status: "approved" | "expired" | "cancelled") => {
			const next = { ...flowState, status }
			if (status === "approved") {
				controller.meowaccSession.clearDeviceFlow()
			} else {
				controller.meowaccSession.setDeviceFlow(next)
			}
			await controller.runtimeEventsSubscriptions
				.broadcast(
					RuntimeEventMessage.create({
						eventType: "meowacc.device",
						payloadJson: JSON.stringify(next),
						seq: 0,
					}),
				)
				.catch(() => undefined)
		}

		const pollOnce = async () => {
			if (cancelled || Date.now() - startedAt > expiresInMs || (via === "runtime" && !controller.runtime?.isRunning())) {
				cancelPoll()
				if (!cancelled) {
					await emitDeviceStatus("expired")
				}
				return
			}
			const pollRes = await pollMeowAccDeviceFlowUnified(controller, {
				deviceCode,
				endpoint: endpointUrl || undefined,
				via,
			})
			if (cancelled) return

			if (pollRes?.status === "approved" || pollRes?.authenticated) {
				const summary =
					pollRes.binding ??
					pollRes.summary ??
					(via === "runtime"
						? await controller.runtime?.request<MeowAccSummaryPayload>("meowaccStatus", { sync: true }).catch(() => undefined)
						: undefined)
				cancelPoll()
				if (summary) {
					await persistMeowAccBinding(controller, summary, endpointUrl)
					await emitDeviceStatus("approved")
					await controller.applyMeowAccSummary(summary)
				} else {
					await emitDeviceStatus("approved")
				}
				return
			}
			if (pollRes?.status === "expired" || pollRes?.status === "denied") {
				cancelPoll()
				await emitDeviceStatus("expired")
				return
			}
			timer = setTimeout(() => {
				void pollOnce()
			}, intervalMs)
			timer.unref?.()
		}
		timer = setTimeout(() => {
			void pollOnce()
		}, intervalMs)
		timer.unref?.()
	}

	return res ?? {}
}

export async function accountLoginClicked(controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	const res = await startMeowAccDeviceLinkFlow(controller, {})
	return ProtoString.create({ value: res.verificationUri ?? "" })
}

export async function accountLogoutClicked(controller: IController, _request: EmptyRequest): Promise<Empty> {
	cancelMeowAccDeviceLinkFlow(controller)
	await signOutMeowAccUnified(controller)
	await controller.applyMeowAccSummary(null)
	return Empty.create({})
}

export async function getUserCredits(controller: IController, _request: EmptyRequest): Promise<UserCreditsData> {
	const current = controller.meowaccSession.getStatus()
	const summary = current.authenticated
		? current
		: await fetchMeowAccEntitlementUnified(controller, { sync: false, allowCachedFallback: true }).catch(() => undefined)
	const cap = summary?.monthlyBudgetCapUsd ?? 0
	const spend = summary?.currentMonthSpendUsd ?? 0
	const remaining = cap > 0 ? Math.max(0, cap - spend) : 0
	return UserCreditsData.create({
		balance: UserCreditsBalance.create({ currentBalance: remaining }),
		usageTransactions: [],
		paymentTransactions: [],
	})
}

export async function getOrganizationCredits(
	controller: IController,
	request: GetOrganizationCreditsRequest,
): Promise<OrganizationCreditsData> {
	const current = controller.meowaccSession.getStatus()
	const summary = current.authenticated
		? current
		: await fetchMeowAccEntitlementUnified(controller, { sync: false, allowCachedFallback: true }).catch(() => undefined)
	const cap = summary?.monthlyBudgetCapUsd ?? 0
	const spend = summary?.currentMonthSpendUsd ?? 0
	const remaining = cap > 0 ? Math.max(0, cap - spend) : 0
	return OrganizationCreditsData.create({
		balance: UserCreditsBalance.create({ currentBalance: remaining }),
		organizationId: request.organizationId,
		usageTransactions: [],
	})
}

export async function getUserOrganizations(
	controller: IController,
	_request: EmptyRequest,
): Promise<UserOrganizationsResponse> {
	let status = controller.meowaccSession.getStatus()
	if (!status.authenticated) {
		const fetched = await fetchMeowAccEntitlementUnified(controller, {
			sync: false,
			allowCachedFallback: true,
		}).catch(() => undefined)
		if (fetched?.authenticated) {
			status = await controller.applyMeowAccSummary(fetched)
		}
	}
	if (!status.authenticated) {
		return UserOrganizationsResponse.create({ organizations: [] })
	}
	const organizations = (status.workspaces ?? []).map((ws) =>
		UserOrganization.create({
			active: Boolean(ws.active || ws.orgId === status.orgId),
			memberId: status.seatId ?? "",
			name: ws.name || ws.orgId,
			organizationId: ws.orgId,
			roles: ws.role ? [ws.role] : ["member"],
		}),
	)
	return UserOrganizationsResponse.create({ organizations })
}

export async function setUserOrganization(
	controller: IController,
	request: UserOrganizationUpdateRequest,
): Promise<Empty> {
	if (request.organizationId) {
		const summary = await switchMeowAccWorkspaceUnified(controller, request.organizationId).catch(() => undefined)
		if (summary) {
			await controller.applyMeowAccSummary(summary)
		}
	}
	return Empty.create({})
}

export async function openrouterAuthClicked(_controller: IController, _request: EmptyRequest): Promise<Empty> {
	await getHostProvider().hostBridge.envClient.openExternal({ value: "https://openrouter.ai/keys" })
	return Empty.create({})
}

export async function getRedirectUrl(_controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	return ProtoString.create({ value: "vscode://meowacc.meowacc-vs/auth" })
}

export async function openAiCodexSignIn(controller: IController, _request: EmptyRequest): Promise<Empty> {
	await controller.updatePersistedSettings({ openAiCodexAuthInProgress: true })
	try {
		const rt = await controller.ensureRuntime()
		if (rt) {
			await rt.request("signIn", {})
			await controller.updatePersistedSettings({
				openAiCodexIsAuthenticated: true,
				openAiCodexAuthInProgress: false,
			})
		}
	} finally {
		await controller.updatePersistedSettings({ openAiCodexAuthInProgress: false })
	}
	return Empty.create({})
}

export async function openAiCodexSignOut(controller: IController, _request: EmptyRequest): Promise<Empty> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		await rt.request("signOut", { all: true }).catch(() => undefined)
	}
	await controller.updatePersistedSettings({ openAiCodexIsAuthenticated: false })
	return Empty.create({})
}

export async function refreshOpenAiCodexModels(controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		const res = await rt.request<unknown>("models.discover", { provider: "openai-codex", refresh: true }).catch(() => ({}))
		return ProtoString.create({ value: JSON.stringify(res ?? {}) })
	}
	return ProtoString.create({ value: JSON.stringify({ models: [] }) })
}

export async function getClaudeSubscriptionDirectSdkStatus(
	_controller: IController,
	_request: StringRequest,
): Promise<ProtoString> {
	return ProtoString.create({ value: JSON.stringify({ available: false, status: "unconfigured" }) })
}

export async function refreshClaudeSubscriptionDirectSdkModels(
	_controller: IController,
	_request: StringRequest,
): Promise<ProtoString> {
	return ProtoString.create({ value: JSON.stringify({ models: [] }) })
}

function extractXaiAuthenticated(payload: unknown): boolean {
	if (!payload || typeof payload !== "object") return false
	const record = payload as Record<string, unknown>
	if (record.active && typeof record.active === "object") return true
	if (typeof record.active === "string" && record.active.trim().length > 0) return true
	if (typeof record.activeAccountId === "string" && record.activeAccountId.trim().length > 0) return true
	if (Array.isArray(record.accounts) && record.accounts.length > 0) return true
	return record.authenticated === true || record.status === "approved"
}

export async function getXaiAuthStatus(controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return ProtoString.create({ value: JSON.stringify({ authenticated: false, accounts: [] }) })
	}
	const res = await rt.request<unknown>("xai.accounts", {}).catch(() => ({ authenticated: false, accounts: [] }))
	const authenticated = extractXaiAuthenticated(res)
	await controller.updatePersistedSettings({ xaiAuthIsAuthenticated: authenticated })
	return ProtoString.create({ value: JSON.stringify(res ?? { authenticated, accounts: [] }) })
}

export async function xaiAuthSignIn(controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	await controller.updatePersistedSettings({ xaiAuthInProgress: true })
	try {
		const rt = await controller.ensureRuntime()
		if (!rt) {
			throw new Error("HEAV3NS-MICRO runtime is not running. Start the runtime to sign in with Grok OAuth.")
		}
		const res = await rt.request<unknown>("xai.signIn", {})
		const authenticated = extractXaiAuthenticated(res)
		await controller.updatePersistedSettings({
			xaiAuthIsAuthenticated: authenticated,
			xaiAuthInProgress: false,
		})
		return ProtoString.create({ value: JSON.stringify(res ?? { authenticated }) })
	} finally {
		await controller.updatePersistedSettings({ xaiAuthInProgress: false })
	}
}

export async function xaiAuthCancelSignIn(controller: IController, _request: EmptyRequest): Promise<Empty> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		await rt.request("xai.cancel", {}).catch(() => undefined)
	}
	await controller.updatePersistedSettings({ xaiAuthInProgress: false })
	return Empty.create({})
}

export async function xaiAuthSignOut(controller: IController, _request: EmptyRequest): Promise<Empty> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		await rt.request("xai.signOut", { all: true }).catch(() => undefined)
	}
	await controller.updatePersistedSettings({
		xaiAuthIsAuthenticated: false,
		xaiAuthInProgress: false,
	})
	return Empty.create({})
}

export async function xaiAuthImportGrokCli(controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	const rt = await controller.ensureRuntime()
	if (!rt) {
		throw new Error("HEAV3NS-MICRO runtime is not running. Start the runtime to import ~/.grok/auth.json.")
	}
	const res = await rt.request<unknown>("xai.importGrokCli", {})
	const authenticated = extractXaiAuthenticated(res)
	await controller.updatePersistedSettings({ xaiAuthIsAuthenticated: authenticated })
	return ProtoString.create({ value: JSON.stringify(res ?? { authenticated }) })
}

export async function xaiAuthDeviceStart(controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	await controller.updatePersistedSettings({ xaiAuthInProgress: true })
	const rt = await controller.ensureRuntime()
	if (!rt) {
		await controller.updatePersistedSettings({ xaiAuthInProgress: false })
		throw new Error("HEAV3NS-MICRO runtime is not running. Start the runtime to use Grok device code sign-in.")
	}
	try {
		const res = await rt.request<unknown>("xai.deviceStart", {})
		const verificationUri =
			res && typeof res === "object"
				? ((res as Record<string, unknown>).verification_uri ?? (res as Record<string, unknown>).verificationUri)
				: undefined
		if (typeof verificationUri === "string" && verificationUri.trim()) {
			await getHostProvider().hostBridge.envClient.openExternal({ value: verificationUri.trim() }).catch(() => undefined)
		}
		return ProtoString.create({ value: JSON.stringify(res ?? {}) })
	} catch (err) {
		await controller.updatePersistedSettings({ xaiAuthInProgress: false })
		throw err
	}
}

export async function xaiAuthDevicePoll(controller: IController, request: StringRequest): Promise<ProtoString> {
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return ProtoString.create({ value: JSON.stringify({ status: "error", error: "Runtime unavailable" }) })
	}
	const res = await rt.request<unknown>("xai.devicePoll", { deviceCode: request.value ?? "" })
	const approved = extractXaiAuthenticated(res)
	if (approved) {
		await controller.updatePersistedSettings({
			xaiAuthIsAuthenticated: true,
			xaiAuthInProgress: false,
		})
	}
	return ProtoString.create({ value: JSON.stringify(res ?? {}) })
}

export async function xaiAuthCompleteRedirect(controller: IController, request: StringRequest): Promise<ProtoString> {
	const rt = await controller.ensureRuntime()
	if (!rt) {
		throw new Error("HEAV3NS-MICRO runtime is not running.")
	}
	const res = await rt.request<unknown>("xai.completeRedirect", { redirectUrl: request.value ?? "" })
	const authenticated = extractXaiAuthenticated(res)
	await controller.updatePersistedSettings({
		xaiAuthIsAuthenticated: authenticated,
		xaiAuthInProgress: false,
	})
	return ProtoString.create({ value: JSON.stringify(res ?? { authenticated }) })
}

export async function refreshXaiAuthModels(controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		const res = await rt.request<unknown>("models.discover", { provider: "xai-auth", refresh: true }).catch(() => ({}))
		return ProtoString.create({ value: JSON.stringify(res ?? {}) })
	}
	return ProtoString.create({ value: JSON.stringify({ models: [] }) })
}

export async function getXaiAuthUsage(controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return ProtoString.create({ value: JSON.stringify({}) })
	}
	const res = await rt.request<unknown>("xai.usage", {}).catch(() => ({}))
	return ProtoString.create({ value: JSON.stringify(res ?? {}) })
}
