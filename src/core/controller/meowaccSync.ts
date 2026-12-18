/** [LAYER: CORE] */
import type { SubscriptionManager } from "@core/rpc/index"
import type { MeowAccSessionManager, NormalizedMeowAccStatus } from "@core/runtime/meowaccSession"
import type { ExecutionPostureSlug, IHeav3nsRuntimeClient, MeowAccSummaryPayload } from "@domain/runtime-types"
import { AuthState, UserInfo } from "@shared/proto/dietcode/account"
import { RuntimeEventMessage } from "@shared/proto/dietcode/runtime"
import { getMeowAccTransport, type IStorageContext } from "@domain/interfaces/index"

interface MeowAccSyncHost {
	storage: IStorageContext
	meowaccSession: MeowAccSessionManager
	getRuntime: () => IHeav3nsRuntimeClient | null
	isDisposed: () => boolean
	getEpoch: () => number
	bumpEpoch: () => number
	getActivePosture: () => ExecutionPostureSlug
	notifyPostureChanged: (posture: ExecutionPostureSlug) => void
	authStatusSubscriptions: SubscriptionManager<AuthState>
	runtimeEventsSubscriptions: SubscriptionManager<RuntimeEventMessage>
	emitTelemetryUpdated: () => Promise<void>
	broadcastState: () => Promise<void>
}

export async function applyMeowAccSummaryToController(
	host: MeowAccSyncHost,
	summary?: MeowAccSummaryPayload | null,
	expectedEpoch?: number,
): Promise<NormalizedMeowAccStatus> {
	if (expectedEpoch !== undefined && expectedEpoch !== host.getEpoch()) {
		return host.meowaccSession.getStatus()
	}

	const epoch = host.bumpEpoch()
	const { status } = host.meowaccSession.updateFromSummary(summary)

	// Clamp active posture synchronously before any await so concurrent readers see the enforced posture immediately.
	let clampedPosture: ExecutionPostureSlug | undefined
	if (host.meowaccSession.enforcementActive()) {
		const current = host.getActivePosture()
		const clamped = host.meowaccSession.clampPostureIfEnforced(current)
		if (clamped !== current) {
			host.notifyPostureChanged(clamped)
			clampedPosture = clamped
		}
	}

	await host.storage.globalState.update("meowaccAuthenticated", status.authenticated)
	await host.storage.globalState.update("legalAccepted", status.legalAccepted)
	if (summary?.telemetryOptIn !== undefined || summary?.telemetry_opt_in !== undefined) {
		await host.storage.globalState.update("telemetryOptIn", status.telemetryOptIn)
	}
	if (status.planTier) {
		await host.storage.globalState.update("meowaccPlanTier", status.planTier)
	}
	if (clampedPosture) {
		await host.storage.globalState.update("executionPosture", clampedPosture)
	}

	if (epoch !== host.getEpoch()) {
		return host.meowaccSession.getStatus()
	}

	if (status.authenticated) {
		host.meowaccSession.startHeartbeat(async () => {
			const heartbeatEpoch = host.getEpoch()
			const rt = host.getRuntime()
			if (rt?.isRunning()) {
				const synced = await rt.request<MeowAccSummaryPayload>("meowaccStatus", { sync: true })
				await applyMeowAccSummaryToController(host, synced, heartbeatEpoch)
				return
			}
			const bearerToken = host.storage.secrets.get("meowaccBearerToken")?.trim()
			const transport = getMeowAccTransport()
			if (!bearerToken || !transport) return
			const endpointUrl = host.storage.globalState.get<string>("meowaccEndpointUrl") || status.endpointUrl
			try {
				const synced = await transport.getEntitlement({ endpoint: endpointUrl, bearerToken })
				await applyMeowAccSummaryToController(host, synced, heartbeatEpoch)
			} catch (err) {
				if (typeof err === "object" && err !== null && (err as { status?: number }).status === 401) {
					await host.storage.secrets.update("meowaccBearerToken", undefined)
					await applyMeowAccSummaryToController(host, null, heartbeatEpoch)
				}
			}
		})
	} else {
		host.meowaccSession.stopHeartbeat()
	}

	if (!host.isDisposed()) {
		await host.authStatusSubscriptions.broadcast(
			AuthState.create({
				user: status.authenticated
					? UserInfo.create({
							uid: status.accountId ?? status.seatId ?? "meowacc",
							displayName: status.displayName ?? status.seatHandle ?? "MEOWACC User",
							email: status.seatHandle ?? "",
							appBaseUrl: status.endpointUrl,
						})
					: undefined,
			}),
		)
		await host.runtimeEventsSubscriptions.broadcast(
			RuntimeEventMessage.create({
				eventType: "meowacc.changed",
				payloadJson: JSON.stringify(status),
				seq: 0,
			}),
		)
		await host.emitTelemetryUpdated()
	}
	await host.broadcastState()
	return status
}
