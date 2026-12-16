/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index"
import type { IController } from "@core/controller/types"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import type { MeowAccDevicePollPayload, MeowAccDeviceStartPayload, MeowAccSummaryPayload } from "@domain/runtime-types"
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

function toAuthState(summary: MeowAccSummaryPayload | undefined): AuthState {
	if (!summary?.authenticated) {
		return AuthState.create({ user: undefined })
	}
	return AuthState.create({
		user: UserInfo.create({
			uid: summary.accountId ?? summary.seatId ?? "meowacc",
			displayName: summary.displayName ?? summary.seatHandle ?? "MEOWACC User",
			email: summary.seatHandle ?? "",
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
			if (!controller.runtime?.isRunning()) {
				return AuthState.create({ user: undefined })
			}
			const summary = await controller.runtime
				.request<MeowAccSummaryPayload>("meowaccStatus", { sync: false })
				.catch(() => undefined)
			return toAuthState(summary)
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
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return {}
	}

	const startParams: Record<string, unknown> = {}
	if (options.endpoint?.trim()) startParams.endpoint = options.endpoint.trim()
	if (options.provider?.trim()) startParams.provider = options.provider.trim()

	const res = await rt.request<MeowAccDeviceStartPayload>("meowaccDeviceStart", startParams).catch(() => undefined)
	const verificationUri = res?.verificationUri ?? ""
	if (verificationUri) {
		await getHostProvider().hostBridge.envClient.openExternal({ value: verificationUri }).catch(() => undefined)
	}

	if (res?.deviceCode) {
		cancelMeowAccDeviceLinkFlow(controller)
		const deviceCode = res.deviceCode
		const endpointUrl = res.endpointUrl ?? options.endpoint?.trim() ?? ""
		const intervalMs = Math.max(1500, (res.intervalSecs ?? 2) * 1000)
		const expiresInMs = Math.max(30_000, (res.expiresInSecs ?? 300) * 1000)
		const startedAt = Date.now()
		let timer: ReturnType<typeof setTimeout> | undefined
		let cancelled = false
		let unregisterCleanup: (() => void) | undefined

		const flowState = {
			deviceCode,
			userCode: res.userCode ?? "",
			verificationUri,
			endpointUrl,
			authProvider: res.authProvider ?? options.provider,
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
			if (cancelled || Date.now() - startedAt > expiresInMs || !controller.runtime?.isRunning()) {
				cancelPoll()
				if (!cancelled) {
					await emitDeviceStatus("expired")
				}
				return
			}
			const pollParams: Record<string, unknown> = { deviceCode }
			if (endpointUrl) pollParams.endpoint = endpointUrl
			const pollRes = await controller.runtime
				.request<MeowAccDevicePollPayload>("meowaccDevicePoll", pollParams)
				.catch(() => undefined)
			if (cancelled) return

			if (pollRes?.status === "approved" || pollRes?.authenticated) {
				const summary =
					pollRes.summary ??
					(await controller.runtime.request<MeowAccSummaryPayload>("meowaccStatus", { sync: true }).catch(() => undefined))
				cancelPoll()
				await emitDeviceStatus("approved")
				if (summary) {
					await controller.applyMeowAccSummary(summary)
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
	if (controller.runtime?.isRunning()) {
		await controller.runtime.request("meowaccSignOut", {}).catch(() => undefined)
	}
	await controller.applyMeowAccSummary(null)
	return Empty.create({})
}

export async function getUserCredits(controller: IController, _request: EmptyRequest): Promise<UserCreditsData> {
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return UserCreditsData.create({
			balance: UserCreditsBalance.create({ currentBalance: 0 }),
			usageTransactions: [],
			paymentTransactions: [],
		})
	}
	const summary = await rt.request<MeowAccSummaryPayload>("meowaccStatus", { sync: false }).catch(() => undefined)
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
	const rt = await controller.ensureRuntime()
	const summary = rt
		? await rt.request<MeowAccSummaryPayload>("meowaccStatus", { sync: false }).catch(() => undefined)
		: undefined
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
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return UserOrganizationsResponse.create({ organizations: [] })
	}
	const summary = await rt.request<MeowAccSummaryPayload>("meowaccStatus", { sync: false }).catch(() => undefined)
	const organizations = (summary?.workspaces ?? []).map((ws) =>
		UserOrganization.create({
			active: Boolean(ws.active || ws.orgId === summary?.orgId),
			memberId: summary?.seatId ?? "",
			name: ws.name || ws.orgName || ws.orgId,
			organizationId: ws.orgId,
			roles: ws.role ? [ws.role] : ws.tier ? [ws.tier] : ["member"],
		}),
	)
	return UserOrganizationsResponse.create({ organizations })
}

export async function setUserOrganization(
	controller: IController,
	request: UserOrganizationUpdateRequest,
): Promise<Empty> {
	const rt = await controller.ensureRuntime()
	if (rt && request.organizationId) {
		const summary = await rt
			.request<MeowAccSummaryPayload>("meowaccSwitchOrg", { orgId: request.organizationId })
			.catch(() => undefined)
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

export async function getOpencodeStatus(_controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	return ProtoString.create({ value: JSON.stringify({ authenticated: false }) })
}

export async function refreshOpencodeModels(_controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	return ProtoString.create({ value: JSON.stringify({ models: [] }) })
}

export async function opencodeSignIn(_controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	return ProtoString.create({ value: JSON.stringify({ started: false }) })
}

export async function opencodeSignOut(_controller: IController, _request: EmptyRequest): Promise<Empty> {
	return Empty.create({})
}

export async function cancelOpencodeSignIn(_controller: IController, _request: EmptyRequest): Promise<Empty> {
	return Empty.create({})
}

export async function getOpencodeOrganizations(_controller: IController, _request: EmptyRequest): Promise<ProtoString> {
	return ProtoString.create({ value: JSON.stringify({ organizations: [] }) })
}

export async function switchOpencodeOrganization(_controller: IController, _request: StringRequest): Promise<Empty> {
	return Empty.create({})
}
