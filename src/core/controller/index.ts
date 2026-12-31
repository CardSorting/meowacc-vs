// [LAYER: CORE]
import { getDomainLogger } from "@domain/interfaces/index"
import { SubscriptionManager } from "@core/rpc/index"
import type { ExecutionTelemetrySnapshot } from "@core/runtime/executionTelemetry"
import { ExecutionTelemetryTracker } from "@core/runtime/executionTelemetryTracker"
import { RpcRequestRegistry } from "@plumbing/rpc-request-registry"
import { MeowAccSessionManager, type NormalizedMeowAccStatus } from "@core/runtime/meowaccSession"
import { WalkthroughProjectionStore } from "@core/runtime/walkthroughProjection"
import type {
	ExecutionPostureSlug,
	IHeav3nsRuntimeClient,
	MeowAccSummaryPayload,
	RuntimeCheckpointItem,
	RuntimeModelCatalog,
	RuntimePushEvent,
	SpiderCheckReport,
} from "@domain/runtime-types"
import type { DietCodeMessage, ExtensionStateData, HistoryItem } from "@domain/messages-dietcode"
import type { AuthState } from "@shared/proto/dietcode/account"
import { Empty, String as ProtoString } from "@shared/proto/dietcode/common"
import { McpServers } from "@shared/proto/dietcode/mcp"
import { OpenRouterCompatibleModelInfo } from "@shared/proto/dietcode/models"
import { RuntimeEventMessage } from "@shared/proto/dietcode/runtime"
import { State } from "@shared/proto/dietcode/state"
import type { AskResponseRequest, NewTaskRequest } from "@shared/proto/dietcode/task"
import {
	DietCodeMessage as ProtoDietCodeMessage,
	ShowWebviewEvent,
} from "@shared/proto/dietcode/ui"
import type { IStorageContext } from "@domain/interfaces/index"
import { applyMeowAccSummaryToController, dispatchCompletedRunTelemetry, hydrateControllerMeowAccSession } from "./meowaccSync"
import {
	DEFAULT_FALLBACK_MODELS,
	mapRuntimeCatalogToOpenRouterModels,
	resolveExecutionPosture,
	resolveInitialPostureFromState,
} from "./providerMapping"
import { processRuntimeEvent } from "./runtimeEventHandler"
import {
	hydrateControllerAuthAndPosture,
	reconcileWalkthroughSnapshot,
	resyncControllerRuntimeState,
	syncApiConfiguration,
} from "./runtimeSync"
import { deleteTasksFromStorage, persistTaskHistoryItemInStorage, saveTaskMessagesInStorage, selectTaskFromStorage, toggleTaskFavoriteInStorage } from "./taskHistory"
import { cancelActiveTaskLifecycle, handleAskResponseLifecycle, startTaskLifecycle, type TaskLifecycleHost } from "./taskLifecycle"
import { buildExtensionStateData, toProtoDietCodeMessage } from "./stateBuilder"
import type { IController } from "./types"

export { resolveExecutionPosture, toProtoDietCodeMessage }
export { mapRuntimeCatalogToOpenRouterModels, normalizeProviderId, normalizeWebviewProviderId, PROTO_PROVIDER_TO_RUNTIME_ID, resolveSelectedModelId } from "./providerMapping"
export { deleteTasksFromStorage, listTaskHistoryFromStorage, persistTaskHistoryItemInStorage, saveTaskMessagesInStorage, selectTaskFromStorage } from "./taskHistory"
export type { IController }

export interface ControllerOptions {
	storage: IStorageContext
	requestRegistry?: RpcRequestRegistry
	runtime?: IHeav3nsRuntimeClient | null
}

export class Controller implements IController {
	public readonly storage: IStorageContext
	public readonly requestRegistry: RpcRequestRegistry
	private _runtime: IHeav3nsRuntimeClient | null

	public get runtime(): IHeav3nsRuntimeClient | null {
		return this._runtime
	}

	public readonly stateSubscriptions = new SubscriptionManager<State>("state", { mode: "state" })
	public readonly partialMessageSubscriptions = new SubscriptionManager<ProtoDietCodeMessage>("partialMessage", {
		mode: "event",
	})
	public readonly mcpServersSubscriptions = new SubscriptionManager<McpServers>("mcpServers", { mode: "state" })
	public readonly openRouterModelsSubscriptions = new SubscriptionManager<OpenRouterCompatibleModelInfo>(
		"openRouterModels",
		{ mode: "state" },
	)
	public readonly authStatusSubscriptions = new SubscriptionManager<AuthState>("authStatus", { mode: "state" })
	public readonly runtimeEventsSubscriptions = new SubscriptionManager<RuntimeEventMessage>("runtimeEvents", {
		mode: "event",
	})

	public readonly addToInputSubscriptions = new SubscriptionManager<ProtoString>("addToInput", { mode: "event" })
	public readonly mcpButtonClickedSubscriptions = new SubscriptionManager<Empty>("mcpButtonClicked", { mode: "event" })
	public readonly historyButtonClickedSubscriptions = new SubscriptionManager<Empty>("historyButtonClicked", {
		mode: "event",
	})
	public readonly chatButtonClickedSubscriptions = new SubscriptionManager<Empty>("chatButtonClicked", { mode: "event" })
	public readonly accountButtonClickedSubscriptions = new SubscriptionManager<Empty>("accountButtonClicked", {
		mode: "event",
	})
	public readonly settingsButtonClickedSubscriptions = new SubscriptionManager<Empty>("settingsButtonClicked", {
		mode: "event",
	})
	public readonly worktreesButtonClickedSubscriptions = new SubscriptionManager<Empty>("worktreesButtonClicked", {
		mode: "event",
	})
	public readonly relinquishControlSubscriptions = new SubscriptionManager<Empty>("relinquishControl", {
		mode: "event",
	})
	public readonly showWebviewSubscriptions = new SubscriptionManager<ShowWebviewEvent>("showWebview", { mode: "event" })

	private broadcastChain: Promise<State> = Promise.resolve(State.create({ stateJson: "{}" }))
	private runtimeEventChain: Promise<void> = Promise.resolve()
	private disposed = false
	private runtimeUnsubscribe: (() => void) | null = null
	private runtimeHydrated = false
	private cachedOpenRouterModels: OpenRouterCompatibleModelInfo = OpenRouterCompatibleModelInfo.create({
		models: { ...DEFAULT_FALLBACK_MODELS },
	})

	private activePosture: ExecutionPostureSlug = "accept_edits"
	private readonly postureListeners = new Set<(posture: ExecutionPostureSlug) => void>()
	private readonly runtimeHealthListeners = new Set<(healthy: boolean) => void>()
	private readonly spiderReportListeners = new Set<(report: SpiderCheckReport) => void>()
	private readonly cleanups = new Set<() => void>()
	private readonly checkpointIdByTs = new Map<number, string>()

	private dietcodeMessages: DietCodeMessage[] = []
	private currentTaskItem: HistoryItem | undefined
	private activeRunId: string | undefined
	private activeApiReqTs: number | undefined
	private activeApiReqText: string | undefined
	private pendingApprovalId: string | undefined
	private readonly activityTsById = new Map<string, number>()
	private readonly telemetryTracker = new ExecutionTelemetryTracker()
	public readonly walkthroughProjection = new WalkthroughProjectionStore()
	public readonly meowaccSession = new MeowAccSessionManager()
	private meowaccEpoch = 0
	private snapshotReconcileInFlight = false

	constructor(options: ControllerOptions) {
		this.storage = options.storage
		this.requestRegistry = options.requestRegistry ?? new RpcRequestRegistry()
		this._runtime = options.runtime ?? null

		this.activePosture = resolveInitialPostureFromState((k) => this.storage.globalState.get(k))

		const info = this._runtime?.getInfo()
		if (info?.workspacePath) {
			const name = info.workspacePath.split("/").filter(Boolean).pop() || info.workspacePath
			this.telemetryTracker.setWorkspace(info.workspacePath, name)
		}
		this.bindRuntimeListener()
	}

	private bindRuntimeListener(): void {
		this.runtimeUnsubscribe?.()
		this.runtimeUnsubscribe = null
		if (!this._runtime) return
		this.runtimeUnsubscribe = this._runtime.onEvent((event) => {
			if (event.type === "runtime.exited") {
				this.notifyRuntimeHealth(false)
			} else if (event.type === "runtime.reconnected") {
				this.notifyRuntimeHealth(true)
			}
			this.runtimeEventChain = this.runtimeEventChain
				.catch(() => undefined)
				.then(() => {
					if (this.disposed) return
					return this.handleRuntimeEvent(event)
				})
		})
	}

	public onRuntimeHealthChanged(listener: (healthy: boolean) => void): () => void {
		this.runtimeHealthListeners.add(listener)
		return () => this.runtimeHealthListeners.delete(listener)
	}

	private notifyRuntimeHealth(healthy: boolean): void {
		for (const listener of this.runtimeHealthListeners) {
			try {
				listener(healthy)
			} catch {
				// ignore listener errors
			}
		}
	}

	public getActivePosture(): ExecutionPostureSlug {
		return this.activePosture
	}

	public registerCleanup(fn: () => void): () => void {
		if (this.disposed) {
			try {
				fn()
			} catch {
				// ignore cleanup error
			}
			return () => {}
		}
		this.cleanups.add(fn)
		return () => {
			this.cleanups.delete(fn)
		}
	}

	public async truncateMessagesAtTs(ts: number): Promise<void> {
		this.dietcodeMessages = this.dietcodeMessages.filter((m) => m.ts <= ts)
		this.pendingApprovalId = undefined
		this.activeRunId = undefined
		this.activeApiReqTs = undefined
		this.activeApiReqText = undefined
		if (this.currentTaskItem) {
			await saveTaskMessagesInStorage(this.storage, this.currentTaskItem.id, [...this.dietcodeMessages])
		}
		await this.broadcastState()
	}

	public onPostureChanged(listener: (posture: ExecutionPostureSlug) => void): () => void {
		this.postureListeners.add(listener)
		return () => this.postureListeners.delete(listener)
	}

	public onSpiderReport(listener: (report: SpiderCheckReport) => void): () => void {
		this.spiderReportListeners.add(listener)
		return () => this.spiderReportListeners.delete(listener)
	}

	public async emitSpiderReport(report: SpiderCheckReport): Promise<void> {
		for (const listener of this.spiderReportListeners) {
			try {
				listener(report)
			} catch {
				// ignore listener errors
			}
		}
		if (!this.disposed) {
			const findings = Array.isArray(report.findings) ? report.findings : []
			await this.runtimeEventsSubscriptions.broadcast(
				RuntimeEventMessage.create({
					eventType: "spider.checked",
					payloadJson: JSON.stringify({ findingsCount: findings.length, findings }),
					seq: 0,
				}),
			)
		}
	}

	public getExecutionTelemetrySnapshot(): ExecutionTelemetrySnapshot {
		this.telemetryTracker.setConnected(Boolean(this._runtime?.isRunning()))
		return this.telemetryTracker.getSnapshot()
	}

	public async emitTelemetryUpdated(): Promise<void> {
		if (this.disposed) return
		const snapshot = this.getExecutionTelemetrySnapshot()
		await this.runtimeEventsSubscriptions.broadcast(
			RuntimeEventMessage.create({
				eventType: "telemetry.updated",
				payloadJson: JSON.stringify({
					snapshot,
					telemetryOptIn: Boolean(this.storage.globalState.get("telemetryOptIn") ?? false),
					legalAccepted: Boolean(this.storage.globalState.get("legalAccepted") ?? false),
				}),
				seq: 0,
			}),
		)
	}

	public async applyMeowAccSummary(
		summary?: MeowAccSummaryPayload | null,
		options?: { expectedEpoch?: number },
	): Promise<NormalizedMeowAccStatus> {
		return applyMeowAccSummaryToController(
			{
				controller: this,
				storage: this.storage,
				meowaccSession: this.meowaccSession,
				getRuntime: () => this._runtime,
				isDisposed: () => this.disposed,
				getEpoch: () => this.meowaccEpoch,
				bumpEpoch: () => ++this.meowaccEpoch,
				getActivePosture: () => this.activePosture,
				notifyPostureChanged: (posture) => this.notifyPostureChanged(posture),
				authStatusSubscriptions: this.authStatusSubscriptions,
				runtimeEventsSubscriptions: this.runtimeEventsSubscriptions,
				emitTelemetryUpdated: () => this.emitTelemetryUpdated(),
				broadcastState: () => this.broadcastState(),
			},
			summary,
			options?.expectedEpoch,
		)
	}

	public async hydrateMeowAccSession(): Promise<NormalizedMeowAccStatus> {
		return hydrateControllerMeowAccSession(this)
	}

	public async appendInfoMessage(text: string): Promise<void> {
		this.upsertMessage({ ts: Date.now(), type: "say", say: "info", text, partial: false })
		if (this.currentTaskItem) {
			await saveTaskMessagesInStorage(this.storage, this.currentTaskItem.id, [...this.dietcodeMessages])
		}
		await this.broadcastState()
	}

	private notifyPostureChanged(posture: ExecutionPostureSlug): void {
		const changed = this.activePosture !== posture
		this.activePosture = posture
		for (const listener of this.postureListeners) {
			try {
				listener(posture)
			} catch {
				// ignore listener errors
			}
		}
		if (changed && !this.disposed) {
			void this.runtimeEventsSubscriptions
				.broadcast(
					RuntimeEventMessage.create({
						eventType: "posture.changed",
						payloadJson: JSON.stringify({ posture }),
						seq: 0,
					}),
				)
				.catch(() => undefined)
		}
	}

	public async setActivePosture(posture: ExecutionPostureSlug): Promise<ExecutionPostureSlug> {
		const effective = this.meowaccSession.clampPostureIfEnforced(posture)
		this.notifyPostureChanged(effective)
		await this.storage.globalState.update("executionPosture", effective)
		if (this.runtime?.isRunning()) {
			const res = await this.runtime
				.request<{ posture?: string }>("posture.set", { posture: effective })
				.catch(() => undefined)
			if (res?.posture) {
				const parsed = resolveExecutionPosture("act", false, false, res.posture)
				this.notifyPostureChanged(this.meowaccSession.clampPostureIfEnforced(parsed))
			}
		}
		await this.broadcastState()
		return this.activePosture
	}

	public async stepActivePosture(): Promise<ExecutionPostureSlug> {
		if (this.runtime?.isRunning()) {
			const res = await this.runtime.request<{ posture?: string }>("posture.step", {}).catch(() => undefined)
			if (res?.posture) {
				const next = resolveExecutionPosture("act", false, false, res.posture)
				await this.syncPostureFromRuntime(this.meowaccSession.clampPostureIfEnforced(next))
				return this.activePosture
			}
		}
		const next = this.meowaccSession.nextAllowedPostureIfEnforced(this.activePosture)
		return this.setActivePosture(next)
	}

	public async syncPostureFromRuntime(posture: ExecutionPostureSlug): Promise<void> {
		this.notifyPostureChanged(posture)
		await this.storage.globalState.update("executionPosture", posture)
		await this.broadcastState()
	}

	public recordCheckpointForTs(ts: number, snapshotId: string): void {
		if (!snapshotId) return
		this.checkpointIdByTs.set(ts, snapshotId)
		if (this.checkpointIdByTs.size > 256) {
			const oldest = this.checkpointIdByTs.keys().next().value
			if (oldest !== undefined) this.checkpointIdByTs.delete(oldest)
		}
	}

	public async resolveCheckpointIdForTs(ts: number): Promise<string | undefined> {
		const mapped = this.checkpointIdByTs.get(ts)
		if (mapped) return mapped
		const fromMsg = this.dietcodeMessages.find((m) => m.ts === ts)?.lastCheckpointHash
		if (fromMsg) return fromMsg
		const rt = await this.ensureRuntime()
		if (!rt) return undefined
		const list = await rt.request<{ checkpoints?: RuntimeCheckpointItem[] }>("checkpoint.list", {}).catch(() => undefined)
		return list?.checkpoints?.[0]?.id
	}

	public async ensureRuntime(): Promise<IHeav3nsRuntimeClient | null> {
		if (!this._runtime || this.disposed) {
			return null
		}
		if (!this._runtime.isRunning()) {
			try {
				await this._runtime.start()
				this.notifyRuntimeHealth(true)
			} catch (error) {
				this.notifyRuntimeHealth(false)
				getDomainLogger().warn("[Controller] Failed to start heav3ns-micro runtime:", error)
				return null
			}
		}
		if (!this.runtimeHydrated) {
			this.runtimeHydrated = true
			void this.hydrateFromRuntime()
		}
		return this._runtime
	}

	public async replaceRuntime(nextRuntime: IHeav3nsRuntimeClient | null): Promise<void> {
		this.runtimeUnsubscribe?.()
		this.runtimeUnsubscribe = null
		await this._runtime?.dispose().catch(() => undefined)
		await this.runtimeEventChain.catch(() => undefined)

		this.runtimeHydrated = false
		this.activeRunId = undefined
		this.pendingApprovalId = undefined
		this.walkthroughProjection.reset()
		this._runtime = nextRuntime
		const info = this._runtime?.getInfo()
		if (info?.workspacePath) {
			const name = info.workspacePath.split("/").filter(Boolean).pop() || info.workspacePath
			this.telemetryTracker.setWorkspace(info.workspacePath, name)
		}
		this.bindRuntimeListener()

		if (nextRuntime && !this.disposed) {
			const started = await this.ensureRuntime()
			if (started) {
				await this.resyncRuntimeState()
			}
			const healthy = Boolean(started?.isRunning())
			this.notifyRuntimeHealth(healthy)
			await this.runtimeEventsSubscriptions.broadcast(
				RuntimeEventMessage.create({
					eventType: healthy ? "runtime.reconnected" : "runtime.exited",
					payloadJson: JSON.stringify({ hotSwapped: true }),
					seq: 0,
				}),
			)
		} else {
			this.notifyRuntimeHealth(false)
			if (!this.disposed) {
				await this.runtimeEventsSubscriptions.broadcast(
					RuntimeEventMessage.create({
						eventType: "runtime.exited",
						payloadJson: JSON.stringify({ hotSwapped: true }),
						seq: 0,
					}),
				)
			}
		}
		await this.broadcastState()
	}

	private async hydrateFromRuntime(): Promise<void> {
		if (this.disposed) return
		const epochAtStart = this.meowaccEpoch
		await hydrateControllerAuthAndPosture(
			this._runtime,
			this.storage,
			this.authStatusSubscriptions,
			(posture) => this.notifyPostureChanged(posture),
			(signedIn) => this.updatePersistedSettings({ openAiCodexIsAuthenticated: signedIn }),
			(snapshot) => {
				this.telemetryTracker.ingestSnapshot(snapshot)
				this.walkthroughProjection.applySnapshot(snapshot)
			},
			(meow) => this.applyMeowAccSummary(meow, { expectedEpoch: epochAtStart }),
		)
		await this.emitTelemetryUpdated()
	}

	public async getExtensionState(): Promise<ExtensionStateData> {
		return buildExtensionStateData({
			storage: this.storage,
			dietcodeMessages: this.dietcodeMessages,
			currentTaskItem: this.currentTaskItem,
		})
	}

	public async getStateProto(): Promise<State> {
		const extState = await this.getExtensionState()
		return State.create({ stateJson: JSON.stringify(extState) })
	}

	public async broadcastState(): Promise<void> {
		const next = this.broadcastChain
			.catch(() => State.create({ stateJson: "{}" }))
			.then(async () => {
				const snapshot = await this.getStateProto()
				await this.stateSubscriptions.broadcast(snapshot)
				return snapshot
			})
		this.broadcastChain = next
		await next
	}

	public async postPartialMessage(message: DietCodeMessage): Promise<void> {
		await this.partialMessageSubscriptions.broadcast(toProtoDietCodeMessage(message))
	}

	public async updatePersistedSettings(patch: Record<string, unknown>): Promise<void> {
		for (const [key, value] of Object.entries(patch)) {
			if (value === undefined) continue
			await this.storage.globalState.update(key, value)
		}
		await this.broadcastState()
	}

	public async updateApiConfiguration(config: Record<string, unknown>, maskPaths?: string[]): Promise<void> {
		await syncApiConfiguration(this.storage, () => this.ensureRuntime(), config, maskPaths)
		await this.broadcastState()
	}

	public async resetState(global = false): Promise<void> {
		this.dietcodeMessages = []
		this.currentTaskItem = undefined
		this.activeRunId = undefined
		this.pendingApprovalId = undefined
		this.activityTsById.clear()
		this.checkpointIdByTs.clear()
		this.walkthroughProjection.reset()

		await this.storage.workspaceState.clear()
		if (global) {
			await this.storage.globalState.clear()
			await this.storage.chatHistory.clear()
		}
		await this.broadcastState()
	}

	private resolveCurrentPosture(): ExecutionPostureSlug {
		const mode = this.storage.globalState.get<string>("mode") === "plan" ? "plan" : "act"
		const yolo = Boolean(this.storage.globalState.get<boolean>("yoloModeToggled"))
		const autoApprove = this.storage.globalState.get<{ actions?: { editFiles?: boolean } }>("autoApprovalSettings")
		return resolveExecutionPosture(mode, yolo, Boolean(autoApprove?.actions?.editFiles), this.activePosture)
	}

	private taskLifecycleHost(): TaskLifecycleHost {
		return {
			storage: this.storage,
			getMessages: () => this.dietcodeMessages,
			setMessages: (messages) => {
				this.dietcodeMessages = messages
			},
			getCurrentTask: () => this.currentTaskItem,
			setCurrentTask: (task) => {
				this.currentTaskItem = task
			},
			setActiveRunId: (id) => {
				this.activeRunId = id
			},
			getActiveRunId: () => this.activeRunId,
			setActiveApiReq: (ts, text) => {
				this.activeApiReqTs = ts
				this.activeApiReqText = text
			},
			getPendingApprovalId: () => this.pendingApprovalId,
			setPendingApprovalId: (id) => {
				this.pendingApprovalId = id
			},
			clearActivityMap: () => this.activityTsById.clear(),
			resolveCurrentPosture: () => this.resolveCurrentPosture(),
			persistTaskHistoryItem: (item) => this.persistTaskHistoryItem(item),
			ensureRuntime: () => this.ensureRuntime(),
			broadcastState: () => this.broadcastState(),
		}
	}

	public async startTask(request: NewTaskRequest): Promise<string> {
		this.telemetryTracker.setPendingSubmission(true)
		await this.emitTelemetryUpdated()
		try {
			return await startTaskLifecycle(this.taskLifecycleHost(), request)
		} finally {
			this.telemetryTracker.setPendingSubmission(false)
		}
	}

	public async handleAskResponse(request: AskResponseRequest): Promise<void> {
		return handleAskResponseLifecycle(this.taskLifecycleHost(), request)
	}

	public async cancelActiveTask(): Promise<void> {
		this.telemetryTracker.setCancelRequested(true)
		await this.emitTelemetryUpdated()
		await cancelActiveTaskLifecycle(this.taskLifecycleHost(), this.runtime, (m, e) => getDomainLogger().warn(m, e))
	}

	public async clearActiveTask(): Promise<void> {
		this.dietcodeMessages = []
		this.currentTaskItem = undefined
		this.activeRunId = undefined
		this.pendingApprovalId = undefined
		this.activityTsById.clear()
		if (this.runtime?.isRunning()) {
			await this.runtime.request("conversation.create", {}).catch(() => undefined)
		}
		await this.broadcastState()
	}

	public async selectTask(taskId: string): Promise<HistoryItem | undefined> {
		const res = await selectTaskFromStorage(this.storage, this._runtime, taskId)
		if (res) {
			this.currentTaskItem = res.item
			this.dietcodeMessages = res.messages
			await this.broadcastState()
		}
		return res?.item
	}

	public async deleteTasks(taskIds: string[]): Promise<void> {
		const dropSet = new Set(taskIds)
		await deleteTasksFromStorage(this.storage, this._runtime, taskIds)
		if (this.currentTaskItem && dropSet.has(this.currentTaskItem.id)) {
			this.currentTaskItem = undefined
			this.dietcodeMessages = []
		}
		await this.broadcastState()
	}

	public async toggleTaskFavorite(taskId: string, isFavorited: boolean): Promise<void> {
		await toggleTaskFavoriteInStorage(this.storage, taskId, isFavorited)
		if (this.currentTaskItem?.id === taskId) {
			this.currentTaskItem = { ...this.currentTaskItem, isFavorited }
		}
		await this.broadcastState()
	}

	public async getOpenRouterModels(): Promise<OpenRouterCompatibleModelInfo> {
		return this.cachedOpenRouterModels
	}

	public async refreshOpenRouterModels(): Promise<OpenRouterCompatibleModelInfo> {
		const rt = await this.ensureRuntime()
		if (!rt) {
			await this.openRouterModelsSubscriptions.broadcast(this.cachedOpenRouterModels)
			return this.cachedOpenRouterModels
		}

		try {
			const catalog = await rt.request<RuntimeModelCatalog>("models.list", {})
			const models = mapRuntimeCatalogToOpenRouterModels(catalog)
			this.cachedOpenRouterModels = OpenRouterCompatibleModelInfo.create({ models })
		} catch (error) {
			getDomainLogger().warn("[Controller] Failed to refresh models from runtime:", error)
		}

		await this.openRouterModelsSubscriptions.broadcast(this.cachedOpenRouterModels)
		return this.cachedOpenRouterModels
	}

	public async getMcpServers(): Promise<McpServers> {
		const raw = this.storage.globalState.get<McpServers>("mcpServers")
		return McpServers.create(raw ?? { mcpServers: [] })
	}

	public async setMcpServers(servers: McpServers): Promise<McpServers> {
		const normalized = McpServers.create(servers)
		await this.storage.globalState.update("mcpServers", normalized)
		await this.mcpServersSubscriptions.broadcast(normalized)
		return normalized
	}

	private async handleRuntimeEvent(event: RuntimePushEvent): Promise<void> {
		await processRuntimeEvent(
			{
				storage: this.storage,
				getMessages: () => this.dietcodeMessages,
				upsertMessage: (msg) => this.upsertMessage(msg),
				getActivityTs: (id) => this.activityTsById.get(id),
				setActivityTs: (id, ts) => {
					this.activityTsById.set(id, ts)
				},
				getCurrentTask: () => this.currentTaskItem,
				setCurrentTask: (task) => {
					this.currentTaskItem = task
				},
				getActiveApiReq: () => ({ ts: this.activeApiReqTs, text: this.activeApiReqText }),
				telemetryTracker: this.telemetryTracker,
				walkthroughProjection: this.walkthroughProjection,
				requestSnapshotReconcile: () => this.reconcileSnapshotGap(),
				emitTelemetryUpdated: () => this.emitTelemetryUpdated(),
				clearActiveRun: () => {
					this.activeRunId = undefined
					this.activeApiReqTs = undefined
					this.activeApiReqText = undefined
					this.pendingApprovalId = undefined
				},
				setPendingApprovalId: (id) => {
					this.pendingApprovalId = id
				},
				setRuntimeHydrated: (hydrated) => {
					this.runtimeHydrated = hydrated
				},
				recordCheckpointForTs: (ts, id) => this.recordCheckpointForTs(ts, id),
				notifyPostureChanged: (posture) => this.notifyPostureChanged(posture),
				persistTaskHistoryItem: (item) => this.persistTaskHistoryItem(item),
				resyncRuntimeState: () => this.resyncRuntimeState(),
				refreshOpenRouterModels: () => this.refreshOpenRouterModels(),
				runPostTurnJoyCheck: async (touchedFiles) => {
					if (!this._runtime?.isRunning() || this.disposed) return
					const params =
						touchedFiles.length > 0 ? { scope: touchedFiles, rotLocal: true } : { rot: true, theme: "zenith" }
					const res = await this._runtime
						.request<SpiderCheckReport & { violations?: SpiderCheckReport["findings"]; issues?: SpiderCheckReport["findings"] }>(
							"joy.check",
							params,
						)
						.catch(() => undefined)
					if (!res || this.disposed) return
					await this.emitSpiderReport({
						...res,
						findings: res.findings ?? res.violations ?? res.issues ?? [],
						...(touchedFiles.length > 0 ? { scopedPaths: touchedFiles } : {}),
					})
				},
				broadcastState: () => this.broadcastState(),
				postPartialMessage: (msg) => this.postPartialMessage(msg),
				broadcastRuntimeEvent: (ev) => this.runtimeEventsSubscriptions.broadcast(ev),
				onRunCompleted: (run) => dispatchCompletedRunTelemetry(this, run, this.currentTaskItem?.id),
			},
			event,
		)
	}

	private async resyncRuntimeState(): Promise<void> {
		if (this.disposed) return
		await resyncControllerRuntimeState(this.runtime, this.storage, this.activePosture)
	}

	private async reconcileSnapshotGap(): Promise<void> {
		if (this.snapshotReconcileInFlight || this.disposed) return
		this.snapshotReconcileInFlight = true
		try {
			await reconcileWalkthroughSnapshot(this._runtime, this.walkthroughProjection, (snap) => this.telemetryTracker.ingestSnapshot(snap), (payloadJson, seq) =>
				this.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({ eventType: "walkthrough.updated", payloadJson, seq })),
			)
		} finally {
			this.snapshotReconcileInFlight = false
		}
	}

	private upsertMessage(msg: DietCodeMessage): void {
		const idx = this.dietcodeMessages.findIndex((m) => m.ts === msg.ts)
		if (idx !== -1) {
			this.dietcodeMessages[idx] = msg
		} else {
			this.dietcodeMessages.push(msg)
		}
	}

	private async persistTaskHistoryItem(item: HistoryItem): Promise<void> {
		await persistTaskHistoryItemInStorage(this.storage, item)
	}

	public async dispose(): Promise<void> {
		this.disposed = true
		for (const fn of Array.from(this.cleanups)) {
			try {
				fn()
			} catch {
				// ignore cleanup error
			}
		}
		this.cleanups.clear()
		this.runtimeUnsubscribe?.()
		this.runtimeUnsubscribe = null
		await this.runtime?.dispose()
		await this.runtimeEventChain.catch(() => undefined)

		for (const clearable of [
			this.postureListeners,
			this.runtimeHealthListeners,
			this.spiderReportListeners,
			this.stateSubscriptions,
			this.partialMessageSubscriptions,
			this.mcpServersSubscriptions,
			this.openRouterModelsSubscriptions,
			this.authStatusSubscriptions,
			this.runtimeEventsSubscriptions,
			this.addToInputSubscriptions,
			this.mcpButtonClickedSubscriptions,
			this.historyButtonClickedSubscriptions,
			this.chatButtonClickedSubscriptions,
			this.accountButtonClickedSubscriptions,
			this.settingsButtonClickedSubscriptions,
			this.worktreesButtonClickedSubscriptions,
			this.relinquishControlSubscriptions,
			this.showWebviewSubscriptions,
		]) {
			clearable.clear()
		}

		this.requestRegistry.dispose()
		this.meowaccSession.dispose()
		await this.storage.flushAll()
	}
}
