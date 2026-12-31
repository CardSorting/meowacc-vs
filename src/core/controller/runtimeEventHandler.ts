// [LAYER: CORE]
import { getDomainLogger, getHostProvider } from "@domain/interfaces/index"
import type { ExecutionTelemetryTracker } from "@core/runtime/executionTelemetryTracker"
import {
	extractPendingApprovalId,
	extractReceiptMetrics,
	translateActivityToMessage,
	translateApprovalToMessage,
	translateRunTerminalToMessage,
} from "@core/runtime/eventTranslator"
import type {
	ExecutionPostureSlug,
	RuntimeActivityPayload,
	RuntimePushEvent,
	RuntimeRunPayload,
} from "@domain/runtime-types"
import type { WalkthroughProjectionDelta, WalkthroughProjectionStore } from "@core/runtime/walkthroughProjection"
import type { DietCodeMessage, HistoryItem } from "@domain/messages-dietcode"
import { RuntimeEventMessage } from "@shared/proto/dietcode/runtime"
import type { IStorageContext } from "@domain/interfaces/index"
import { resolveExecutionPosture } from "./providerMapping"
import { applyRuntimeModelSelectionToStorage } from "./runtimeSync"
import { saveTaskMessagesInStorage } from "./taskHistory"

interface RuntimeEventContext {
	storage: IStorageContext
	getMessages: () => DietCodeMessage[]
	upsertMessage: (msg: DietCodeMessage) => void
	getActivityTs: (activityId: string) => number | undefined
	setActivityTs: (activityId: string, ts: number) => void
	getCurrentTask: () => HistoryItem | undefined
	setCurrentTask: (task: HistoryItem) => void
	getActiveApiReq: () => { ts: number | undefined; text: string | undefined }
	telemetryTracker: ExecutionTelemetryTracker
	walkthroughProjection?: WalkthroughProjectionStore
	requestSnapshotReconcile?: () => Promise<void>
	emitTelemetryUpdated: () => Promise<void>
	clearActiveRun: () => void
	setPendingApprovalId: (id: string | undefined) => void
	setRuntimeHydrated: (hydrated: boolean) => void
	recordCheckpointForTs: (ts: number, snapshotId: string) => void
	notifyPostureChanged: (posture: ExecutionPostureSlug) => void
	persistTaskHistoryItem: (item: HistoryItem) => Promise<void>
	resyncRuntimeState: () => Promise<void>
	refreshOpenRouterModels: () => Promise<unknown>
	runPostTurnJoyCheck?: (touchedFiles: string[]) => Promise<void>
	broadcastState: () => Promise<void>
	postPartialMessage: (msg: DietCodeMessage) => Promise<void>
	broadcastRuntimeEvent: (event: RuntimeEventMessage) => Promise<void>
	onRunCompleted?: (run: RuntimeRunPayload) => void
}

async function emitWalkthroughUpdated(
	ctx: RuntimeEventContext,
	runId?: string,
	delta?: WalkthroughProjectionDelta,
): Promise<void> {
	if (!ctx.walkthroughProjection) return
	await ctx.broadcastRuntimeEvent(
		RuntimeEventMessage.create({
			eventType: "walkthrough.updated",
			payloadJson: JSON.stringify({
				runId,
				state: ctx.walkthroughProjection.getState(),
				...(delta ? { delta } : {}),
			}),
			seq: ctx.walkthroughProjection.getState().lastSeq,
		}),
	)
}

export async function processRuntimeEvent(ctx: RuntimeEventContext, event: RuntimePushEvent): Promise<void> {
	// Monotonic sequence gate: deterministically drop stale/duplicate frames and
	// trigger snapshot reconciliation when a sequence gap is detected.
	if (ctx.walkthroughProjection && typeof event.seq === "number" && event.seq > 0) {
		const gate = ctx.walkthroughProjection.gateEventSeq(event.seq)
		if (gate === "drop_stale") {
			return
		}
		if (gate === "gap_resync" && ctx.requestSnapshotReconcile) {
			void ctx.requestSnapshotReconcile().catch(() => undefined)
		}
	}

	if (event.type) {
		await ctx.broadcastRuntimeEvent(
			RuntimeEventMessage.create({
				eventType: event.type,
				payloadJson: JSON.stringify(event.payload ?? {}),
				seq: event.seq ?? 0,
			}),
		)
	}

	if (event.type === "runtime.exited") {
		ctx.setRuntimeHydrated(false)
		ctx.telemetryTracker.setConnected(false)
		await ctx.emitTelemetryUpdated()
		return
	}

	if (event.type === "runtime.reconnected") {
		ctx.walkthroughProjection?.reset()
		ctx.telemetryTracker.setConnected(true)
		await ctx.resyncRuntimeState()
		await ctx.emitTelemetryUpdated()
		return
	}

	if (event.event === "browser" && event.url) {
		await getHostProvider().hostBridge.envClient.openExternal({ value: event.url }).catch((err) => {
			getDomainLogger().warn("[Controller] Failed to open OAuth URL:", err)
		})
		return
	}

	if ((event.type === "activity" || event.type === "activity.batch") && event.payload) {
		const rawActivities: RuntimeActivityPayload[] =
			event.type === "activity.batch"
				? Array.isArray((event.payload as { activities?: unknown }).activities)
					? ((event.payload as { activities: RuntimeActivityPayload[] }).activities)
					: []
				: [event.payload as RuntimeActivityPayload]

		if (rawActivities.length === 0) return

		let activitiesToTranslate = rawActivities
		let delta: WalkthroughProjectionDelta | undefined
		const runId = event.run ?? ctx.walkthroughProjection?.getPreferredRun()?.id ?? "active-run"
		if (ctx.walkthroughProjection) {
			const applied = ctx.walkthroughProjection.applyActivities(runId, rawActivities)
			if (!applied.changed) {
				// Terminal run freeze or stale/out-of-order activity sequence
				return
			}
			delta = applied.delta
			const acceptedIds = new Set(applied.accepted.map((a) => `${a.activityId}:${a.sequence}`))
			activitiesToTranslate = rawActivities.filter((a) => {
				const seq = typeof a.sequence === "number" ? Math.trunc(a.sequence) : 0
				return seq <= 0 || acceptedIds.has(`${a.activityId}:${seq}`)
			})
		}

		ctx.telemetryTracker.setConnected(true)
		let shouldBroadcastFull = false
		const partialMessagesByTs = new Map<number, DietCodeMessage>()
		for (const activity of activitiesToTranslate) {
			ctx.telemetryTracker.ingestActivity(event.run, activity)
			const existingTs = ctx.getActivityTs(activity.activityId)
			const isNew = existingTs === undefined
			const msg = translateActivityToMessage(activity, existingTs)
			ctx.setActivityTs(activity.activityId, msg.ts)
			ctx.upsertMessage(msg)
			if (isNew || !msg.partial) {
				shouldBroadcastFull = true
			}
			if (!isNew) {
				partialMessagesByTs.set(msg.ts, msg)
			}
		}
		if (shouldBroadcastFull) {
			await ctx.broadcastState()
			await ctx.emitTelemetryUpdated()
		}
		for (const partialMsg of partialMessagesByTs.values()) {
			await ctx.postPartialMessage(partialMsg)
		}
		await emitWalkthroughUpdated(ctx, runId, delta)
		return
	}

	if (event.type === "approval.requested" && event.payload) {
		const run = event.payload as RuntimeRunPayload
		ctx.walkthroughProjection?.applyRun(run)
		ctx.telemetryTracker.setConnected(true)
		ctx.telemetryTracker.ingestApprovalRequested(run)
		ctx.setPendingApprovalId(extractPendingApprovalId(event.payload))
		ctx.upsertMessage(translateApprovalToMessage(run))
		await ctx.emitTelemetryUpdated()
		await emitWalkthroughUpdated(ctx, run.id)
		await ctx.broadcastState()
		return
	}

	if (event.type === "approval.resolved") {
		const payload = event.payload as (RuntimeRunPayload & { decision?: string; choice?: string }) | undefined
		if (payload && typeof payload.id === "string") {
			ctx.walkthroughProjection?.applyRun(payload)
		}
		const resolvedChoice = String(payload?.decision ?? payload?.choice ?? payload?.approval?.decision ?? "").toLowerCase()
		const denied = resolvedChoice.includes("deny")
		const msgs = ctx.getMessages()
		const lastMsg = msgs.at(-1)
		if (lastMsg?.type === "ask" && lastMsg.ask === "command") {
			ctx.upsertMessage({
				...lastMsg,
				commandCompleted: denied ? true : false,
				commandExecution: denied
					? { status: "cancelled", detail: "Approval declined." }
					: { status: "running", detail: "Approved — running command." },
			})
		}
		ctx.telemetryTracker.ingestApprovalResolved()
		ctx.setPendingApprovalId(undefined)
		await ctx.emitTelemetryUpdated()
		await emitWalkthroughUpdated(ctx, payload?.id)
		await ctx.broadcastState()
		return
	}

	if ((event.type === "run.state" || event.type === "run.accepted") && event.payload) {
		const run = event.payload as RuntimeRunPayload
		ctx.walkthroughProjection?.applyRun(run)
		ctx.telemetryTracker.setConnected(true)
		ctx.telemetryTracker.ingestRun(run)
		if (run.posture) {
			ctx.notifyPostureChanged(resolveExecutionPosture("act", false, false, run.posture))
		}
		if (run.state === "awaiting_approval" && run.approval) {
			const pendingId = extractPendingApprovalId(run)
			if (pendingId) {
				ctx.setPendingApprovalId(pendingId)
			}
			const lastMsg = ctx.getMessages().at(-1)
			if (lastMsg?.type !== "ask" || (lastMsg.ask !== "command" && lastMsg.ask !== "tool")) {
				ctx.upsertMessage(translateApprovalToMessage(run))
				await ctx.broadcastState()
			}
		}
		await ctx.emitTelemetryUpdated()
		await emitWalkthroughUpdated(ctx, run.id)
		const terminal = translateRunTerminalToMessage(run)
		if (terminal) {
			if (run.checkpointAfter) {
				ctx.recordCheckpointForTs(terminal.ts, run.checkpointAfter)
			}
			const metrics = extractReceiptMetrics(run)
			const { ts: apiTs, text: apiText } = ctx.getActiveApiReq()
			if (apiTs !== undefined) {
				const msgs = ctx.getMessages()
				const apiMsgIdx = msgs.findIndex((m) => m.ts === apiTs)
				if (apiMsgIdx !== -1) {
					msgs[apiMsgIdx] = {
						...msgs[apiMsgIdx]!,
						text: JSON.stringify({
							request: apiText ?? "",
							tokensIn: metrics.tokensIn,
							tokensOut: metrics.tokensOut,
							cacheWrites: metrics.cacheWrites,
							cacheReads: metrics.cacheReads,
							cost: metrics.totalCost,
						}),
					}
				}
			}
			ctx.upsertMessage(terminal)
			if (run.state === "completed") {
				const writeFiles = new Set<string>()
				for (const act of run.activities ?? []) {
					if (act.metadata?.operation === "write" && Array.isArray(act.metadata.files)) {
						for (const f of act.metadata.files) {
							if (typeof f === "string" && f.trim()) writeFiles.add(f.trim())
						}
					}
				}
				const hasChanges =
					Boolean(run.checkpointAfter && run.checkpointAfter !== run.checkpointBefore) ||
					writeFiles.size > 0 ||
					(run.activities ?? []).some((a) => a.metadata?.operation === "write")
				if (hasChanges && ctx.runPostTurnJoyCheck) {
					void ctx.runPostTurnJoyCheck(Array.from(writeFiles)).catch(() => undefined)
				}
				const askCompletionTs = terminal.ts + 1
				if (run.checkpointAfter) {
					ctx.recordCheckpointForTs(askCompletionTs, run.checkpointAfter)
				}
				ctx.upsertMessage({
					ts: askCompletionTs,
					type: "ask",
					ask: "completion_result",
					text: hasChanges ? "HAS_CHANGES" : "",
					lastCheckpointHash: run.checkpointAfter,
					partial: false,
				})
			}
			const currentTask = ctx.getCurrentTask()
			if (currentTask) {
				const messagesSnapshot = [...ctx.getMessages()]
				const storedBytes = await saveTaskMessagesInStorage(ctx.storage, currentTask.id, messagesSnapshot, {
					skipWalSizeSync: true,
				})
				const updatedTask: HistoryItem = { ...currentTask, ...metrics, size: storedBytes }
				ctx.setCurrentTask(updatedTask)
				await ctx.persistTaskHistoryItem(updatedTask)
			}
			ctx.clearActiveRun()
			ctx.onRunCompleted?.(run)
			await ctx.broadcastState()
		}
		return
	}

	if (event.type === "models.changed") {
		const changed = await applyRuntimeModelSelectionToStorage(
			ctx.storage,
			event.payload as { provider?: string; model?: string; reasoningEffort?: string } | undefined,
		)
		await ctx.refreshOpenRouterModels()
		if (changed) {
			await ctx.broadcastState()
		}
		return
	}

	if (event.type === "deprecation.notice" && event.payload) {
		const notice = event.payload as { method?: string; replacement?: string; message?: string }
		getDomainLogger().warn(
			"[Runtime] Deprecation notice:",
			notice.message ?? `${notice.method ?? "unknown"} -> ${notice.replacement ?? ""}`,
		)
	}
}
