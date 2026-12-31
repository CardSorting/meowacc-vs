/** [LAYER: CORE] */
import type { IController } from "@core/controller/types"
import type { SubscriptionManager } from "@core/rpc/index"
import type { MeowAccSessionManager, NormalizedMeowAccStatus } from "@core/runtime/meowaccSession"
import { enqueueRunTelemetryEvent, flushTelemetryOutbox } from "@core/runtime/meowaccTelemetrySync"
import { getMeowAccTransport, type IStorageContext } from "@domain/interfaces/index"
import type {
	ExecutionPostureSlug,
	IHeav3nsRuntimeClient,
	MeowAccSummaryPayload,
	RuntimeRunPayload,
} from "@domain/runtime-types"
import { AuthState, UserInfo } from "@shared/proto/dietcode/account"
import { RuntimeEventMessage } from "@shared/proto/dietcode/runtime"
import {
	clearMeowAccCredentials,
	fetchMeowAccEntitlementUnified,
	getCachedMeowAccSummary,
	getStoredMeowAccCredentials,
	isUnauthorizedError,
	persistMeowAccBinding,
	syncMeowAccMcpServerEntry,
} from "./meowaccTransportBridge"

interface MeowAccSyncHost {
	controller?: IController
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

	if (host.controller && summary && status.authenticated) {
		await persistMeowAccBinding(host.controller, summary, status.endpointUrl)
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

	if (host.controller) {
		await syncMeowAccMcpServerEntry(host.controller, status.authenticated, status.endpointUrl)
	}

	if (status.authenticated) {
		if (status.telemetryOptIn || host.storage.globalState.get<boolean>("telemetryOptIn")) {
			void flushTelemetryOutbox(host.storage).catch(() => undefined)
		}
		host.meowaccSession.startHeartbeat(async () => {
			const heartbeatEpoch = host.getEpoch()
			const rt = host.getRuntime()
			if (rt?.isRunning()) {
				try {
					const synced = await rt.request<MeowAccSummaryPayload>("meowaccStatus", { sync: true })
					if (synced?.authenticated) {
						await applyMeowAccSummaryToController(host, synced, heartbeatEpoch)
						return
					}
				} catch {
					// Fall through to direct transport heartbeat if runtime sync failed.
				}
			}
			const bearerToken = host.storage.secrets.get("meowaccBearerToken")?.trim()
			const transport = getMeowAccTransport()
			if (!bearerToken || !transport) return
			const endpointUrl = host.storage.globalState.get<string>("meowaccEndpointUrl") || status.endpointUrl
			try {
				const synced = await transport.getEntitlement({ endpoint: endpointUrl, bearerToken })
				await applyMeowAccSummaryToController(host, synced, heartbeatEpoch)
			} catch (err) {
				if (isUnauthorizedError(err)) {
					if (host.controller) {
						await clearMeowAccCredentials(host.controller)
					} else {
						await host.storage.secrets.update("meowaccBearerToken", undefined)
					}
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
							email: status.email ?? status.seatHandle ?? "",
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

/**
 * Restores any persisted MEOW/ACC session on extension activation (cache-first for instant
 * offline availability, then live entitlement sync + telemetry outbox flush).
 */
export async function hydrateControllerMeowAccSession(
	controller: IController,
): Promise<NormalizedMeowAccStatus> {
	const { bearerToken } = getStoredMeowAccCredentials(controller)
	const cached = bearerToken ? getCachedMeowAccSummary(controller) : undefined
	if (cached && !controller.meowaccSession.getStatus().authenticated) {
		await controller.applyMeowAccSummary(cached)
	}

	try {
		const live = await fetchMeowAccEntitlementUnified(controller, {
			sync: false,
			allowCachedFallback: true,
		})
		if (live?.authenticated) {
			return await controller.applyMeowAccSummary(live)
		}
	} catch {
		// Transient offline failure already preserves cached session; 401 cleared credentials.
	}
	return controller.meowaccSession.getStatus()
}

export function dispatchCompletedRunTelemetry(
	controller: IController,
	run: RuntimeRunPayload,
	sessionSeed?: string,
): void {
	const installHash =
		controller.meowaccSession.getStatus().clientInstallHash ??
		String(controller.storage.globalState.get("meowaccInstallHash") ?? "")
	if (!installHash) return
	const apiCfg = (controller.storage.globalState.get<Record<string, unknown>>("apiConfiguration") ?? {}) as Record<
		string,
		unknown
	>
	void enqueueRunTelemetryEvent(controller.storage, {
		run,
		clientInstallHash: installHash,
		fallbackProvider: String(apiCfg.actModeApiProvider ?? ""),
		fallbackModel: String(apiCfg.actModeApiModelId ?? ""),
		fallbackPosture: controller.getActivePosture(),
		runtimeVersion: controller.runtime?.getInfo().version,
		sessionSeed,
	}).catch(() => undefined)
}
