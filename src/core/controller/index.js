// [LAYER: CORE]
import { getDomainLogger } from "@domain/interfaces/index";
import { SubscriptionManager } from "@core/rpc/index";
import { ExecutionTelemetryTracker } from "@core/runtime/executionTelemetryTracker";
import { RpcRequestRegistry } from "@plumbing/rpc-request-registry";
import { MeowAccSessionManager } from "@core/runtime/meowaccSession";
import { WalkthroughProjectionStore } from "@core/runtime/walkthroughProjection";
import { McpServers } from "@shared/proto/dietcode/mcp";
import { OpenRouterCompatibleModelInfo } from "@shared/proto/dietcode/models";
import { RuntimeEventMessage } from "@shared/proto/dietcode/runtime";
import { State } from "@shared/proto/dietcode/state";
import { applyMeowAccSummaryToController } from "./meowaccSync";
import { DEFAULT_FALLBACK_MODELS, mapRuntimeCatalogToOpenRouterModels, resolveExecutionPosture, } from "./providerMapping";
import { processRuntimeEvent } from "./runtimeEventHandler";
import { hydrateControllerAuthAndPosture, reconcileWalkthroughSnapshot, resyncControllerRuntimeState, syncApiConfiguration, } from "./runtimeSync";
import { deleteTasksFromStorage, persistTaskHistoryItemInStorage, saveTaskMessagesInStorage, selectTaskFromStorage, toggleTaskFavoriteInStorage } from "./taskHistory";
import { handleAskResponseLifecycle, startTaskLifecycle } from "./taskLifecycle";
import { buildExtensionStateData, toProtoDietCodeMessage } from "./stateBuilder";
export { resolveExecutionPosture, toProtoDietCodeMessage };
export { mapRuntimeCatalogToOpenRouterModels, normalizeProviderId, normalizeWebviewProviderId, PROTO_PROVIDER_TO_RUNTIME_ID, resolveSelectedModelId } from "./providerMapping";
export { deleteTasksFromStorage, listTaskHistoryFromStorage, persistTaskHistoryItemInStorage, saveTaskMessagesInStorage, selectTaskFromStorage } from "./taskHistory";
export class Controller {
    storage;
    requestRegistry;
    _runtime;
    get runtime() {
        return this._runtime;
    }
    stateSubscriptions = new SubscriptionManager("state", { mode: "state" });
    partialMessageSubscriptions = new SubscriptionManager("partialMessage", {
        mode: "event",
    });
    mcpServersSubscriptions = new SubscriptionManager("mcpServers", { mode: "state" });
    openRouterModelsSubscriptions = new SubscriptionManager("openRouterModels", { mode: "state" });
    authStatusSubscriptions = new SubscriptionManager("authStatus", { mode: "state" });
    runtimeEventsSubscriptions = new SubscriptionManager("runtimeEvents", {
        mode: "event",
    });
    addToInputSubscriptions = new SubscriptionManager("addToInput", { mode: "event" });
    mcpButtonClickedSubscriptions = new SubscriptionManager("mcpButtonClicked", { mode: "event" });
    historyButtonClickedSubscriptions = new SubscriptionManager("historyButtonClicked", {
        mode: "event",
    });
    chatButtonClickedSubscriptions = new SubscriptionManager("chatButtonClicked", { mode: "event" });
    accountButtonClickedSubscriptions = new SubscriptionManager("accountButtonClicked", {
        mode: "event",
    });
    settingsButtonClickedSubscriptions = new SubscriptionManager("settingsButtonClicked", {
        mode: "event",
    });
    worktreesButtonClickedSubscriptions = new SubscriptionManager("worktreesButtonClicked", {
        mode: "event",
    });
    relinquishControlSubscriptions = new SubscriptionManager("relinquishControl", {
        mode: "event",
    });
    showWebviewSubscriptions = new SubscriptionManager("showWebview", { mode: "event" });
    broadcastChain = Promise.resolve(State.create({ stateJson: "{}" }));
    runtimeEventChain = Promise.resolve();
    disposed = false;
    runtimeUnsubscribe = null;
    runtimeHydrated = false;
    cachedOpenRouterModels = OpenRouterCompatibleModelInfo.create({
        models: { ...DEFAULT_FALLBACK_MODELS },
    });
    activePosture = "accept_edits";
    postureListeners = new Set();
    runtimeHealthListeners = new Set();
    spiderReportListeners = new Set();
    cleanups = new Set();
    checkpointIdByTs = new Map();
    dietcodeMessages = [];
    currentTaskItem;
    activeRunId;
    activeApiReqTs;
    activeApiReqText;
    pendingApprovalId;
    activityTsById = new Map();
    telemetryTracker = new ExecutionTelemetryTracker();
    walkthroughProjection = new WalkthroughProjectionStore();
    meowaccSession = new MeowAccSessionManager();
    meowaccEpoch = 0;
    snapshotReconcileInFlight = false;
    constructor(options) {
        this.storage = options.storage;
        this.requestRegistry = options.requestRegistry ?? new RpcRequestRegistry();
        this._runtime = options.runtime ?? null;
        const savedPosture = this.storage.globalState.get("executionPosture");
        if (savedPosture === "ask" ||
            savedPosture === "accept_edits" ||
            savedPosture === "plan" ||
            savedPosture === "auto_review" ||
            savedPosture === "full_access") {
            this.activePosture = savedPosture;
        }
        const info = this._runtime?.getInfo();
        if (info?.workspacePath) {
            const name = info.workspacePath.split("/").filter(Boolean).pop() || info.workspacePath;
            this.telemetryTracker.setWorkspace(info.workspacePath, name);
        }
        this.bindRuntimeListener();
    }
    bindRuntimeListener() {
        this.runtimeUnsubscribe?.();
        this.runtimeUnsubscribe = null;
        if (!this._runtime)
            return;
        this.runtimeUnsubscribe = this._runtime.onEvent((event) => {
            if (event.type === "runtime.exited") {
                this.notifyRuntimeHealth(false);
            }
            else if (event.type === "runtime.reconnected") {
                this.notifyRuntimeHealth(true);
            }
            this.runtimeEventChain = this.runtimeEventChain
                .catch(() => undefined)
                .then(() => {
                if (this.disposed)
                    return;
                return this.handleRuntimeEvent(event);
            });
        });
    }
    onRuntimeHealthChanged(listener) {
        this.runtimeHealthListeners.add(listener);
        return () => this.runtimeHealthListeners.delete(listener);
    }
    notifyRuntimeHealth(healthy) {
        for (const listener of this.runtimeHealthListeners) {
            try {
                listener(healthy);
            }
            catch {
                // ignore listener errors
            }
        }
    }
    getActivePosture() {
        return this.activePosture;
    }
    registerCleanup(fn) {
        if (this.disposed) {
            try {
                fn();
            }
            catch {
                // ignore cleanup error
            }
            return () => { };
        }
        this.cleanups.add(fn);
        return () => {
            this.cleanups.delete(fn);
        };
    }
    async truncateMessagesAtTs(ts) {
        this.dietcodeMessages = this.dietcodeMessages.filter((m) => m.ts <= ts);
        this.pendingApprovalId = undefined;
        this.activeRunId = undefined;
        this.activeApiReqTs = undefined;
        this.activeApiReqText = undefined;
        if (this.currentTaskItem) {
            await saveTaskMessagesInStorage(this.storage, this.currentTaskItem.id, [...this.dietcodeMessages]);
        }
        await this.broadcastState();
    }
    onPostureChanged(listener) {
        this.postureListeners.add(listener);
        return () => this.postureListeners.delete(listener);
    }
    onSpiderReport(listener) {
        this.spiderReportListeners.add(listener);
        return () => this.spiderReportListeners.delete(listener);
    }
    async emitSpiderReport(report) {
        for (const listener of this.spiderReportListeners) {
            try {
                listener(report);
            }
            catch {
                // ignore listener errors
            }
        }
        if (!this.disposed) {
            const findings = Array.isArray(report.findings) ? report.findings : [];
            await this.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
                eventType: "spider.checked",
                payloadJson: JSON.stringify({ findingsCount: findings.length, findings }),
                seq: 0,
            }));
        }
    }
    getExecutionTelemetrySnapshot() {
        this.telemetryTracker.setConnected(Boolean(this._runtime?.isRunning()));
        return this.telemetryTracker.getSnapshot();
    }
    async emitTelemetryUpdated() {
        if (this.disposed)
            return;
        const snapshot = this.getExecutionTelemetrySnapshot();
        await this.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
            eventType: "telemetry.updated",
            payloadJson: JSON.stringify({
                snapshot,
                telemetryOptIn: Boolean(this.storage.globalState.get("telemetryOptIn") ?? false),
                legalAccepted: Boolean(this.storage.globalState.get("legalAccepted") ?? false),
            }),
            seq: 0,
        }));
    }
    async applyMeowAccSummary(summary, options) {
        return applyMeowAccSummaryToController({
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
        }, summary, options?.expectedEpoch);
    }
    async appendInfoMessage(text) {
        this.upsertMessage({ ts: Date.now(), type: "say", say: "info", text, partial: false });
        if (this.currentTaskItem) {
            await saveTaskMessagesInStorage(this.storage, this.currentTaskItem.id, [...this.dietcodeMessages]);
        }
        await this.broadcastState();
    }
    notifyPostureChanged(posture) {
        const changed = this.activePosture !== posture;
        this.activePosture = posture;
        for (const listener of this.postureListeners) {
            try {
                listener(posture);
            }
            catch {
                // ignore listener errors
            }
        }
        if (changed && !this.disposed) {
            void this.runtimeEventsSubscriptions
                .broadcast(RuntimeEventMessage.create({
                eventType: "posture.changed",
                payloadJson: JSON.stringify({ posture }),
                seq: 0,
            }))
                .catch(() => undefined);
        }
    }
    async setActivePosture(posture) {
        const effective = this.meowaccSession.clampPostureIfEnforced(posture);
        this.notifyPostureChanged(effective);
        await this.storage.globalState.update("executionPosture", effective);
        if (this.runtime?.isRunning()) {
            const res = await this.runtime
                .request("posture.set", { posture: effective })
                .catch(() => undefined);
            if (res?.posture) {
                const parsed = resolveExecutionPosture("act", false, false, res.posture);
                this.notifyPostureChanged(this.meowaccSession.clampPostureIfEnforced(parsed));
            }
        }
        await this.broadcastState();
        return this.activePosture;
    }
    async stepActivePosture() {
        if (this.runtime?.isRunning()) {
            const res = await this.runtime.request("posture.step", {}).catch(() => undefined);
            if (res?.posture) {
                const next = resolveExecutionPosture("act", false, false, res.posture);
                await this.syncPostureFromRuntime(this.meowaccSession.clampPostureIfEnforced(next));
                return this.activePosture;
            }
        }
        const next = this.meowaccSession.nextAllowedPostureIfEnforced(this.activePosture);
        return this.setActivePosture(next);
    }
    async syncPostureFromRuntime(posture) {
        this.notifyPostureChanged(posture);
        await this.storage.globalState.update("executionPosture", posture);
        await this.broadcastState();
    }
    recordCheckpointForTs(ts, snapshotId) {
        if (!snapshotId)
            return;
        this.checkpointIdByTs.set(ts, snapshotId);
        if (this.checkpointIdByTs.size > 256) {
            const oldest = this.checkpointIdByTs.keys().next().value;
            if (oldest !== undefined)
                this.checkpointIdByTs.delete(oldest);
        }
    }
    async resolveCheckpointIdForTs(ts) {
        const mapped = this.checkpointIdByTs.get(ts);
        if (mapped)
            return mapped;
        const fromMsg = this.dietcodeMessages.find((m) => m.ts === ts)?.lastCheckpointHash;
        if (fromMsg)
            return fromMsg;
        const rt = await this.ensureRuntime();
        if (!rt)
            return undefined;
        const list = await rt.request("checkpoint.list", {}).catch(() => undefined);
        return list?.checkpoints?.[0]?.id;
    }
    async ensureRuntime() {
        if (!this._runtime || this.disposed) {
            return null;
        }
        if (!this._runtime.isRunning()) {
            try {
                await this._runtime.start();
                this.notifyRuntimeHealth(true);
            }
            catch (error) {
                this.notifyRuntimeHealth(false);
                getDomainLogger().warn("[Controller] Failed to start heav3ns-micro runtime:", error);
                return null;
            }
        }
        if (!this.runtimeHydrated) {
            this.runtimeHydrated = true;
            void this.hydrateFromRuntime();
        }
        return this._runtime;
    }
    async replaceRuntime(nextRuntime) {
        this.runtimeUnsubscribe?.();
        this.runtimeUnsubscribe = null;
        await this._runtime?.dispose().catch(() => undefined);
        await this.runtimeEventChain.catch(() => undefined);
        this.runtimeHydrated = false;
        this.activeRunId = undefined;
        this.pendingApprovalId = undefined;
        this.walkthroughProjection.reset();
        this._runtime = nextRuntime;
        const info = this._runtime?.getInfo();
        if (info?.workspacePath) {
            const name = info.workspacePath.split("/").filter(Boolean).pop() || info.workspacePath;
            this.telemetryTracker.setWorkspace(info.workspacePath, name);
        }
        this.bindRuntimeListener();
        if (nextRuntime && !this.disposed) {
            const started = await this.ensureRuntime();
            if (started) {
                await this.resyncRuntimeState();
            }
            const healthy = Boolean(started?.isRunning());
            this.notifyRuntimeHealth(healthy);
            await this.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
                eventType: healthy ? "runtime.reconnected" : "runtime.exited",
                payloadJson: JSON.stringify({ hotSwapped: true }),
                seq: 0,
            }));
        }
        else {
            this.notifyRuntimeHealth(false);
            if (!this.disposed) {
                await this.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
                    eventType: "runtime.exited",
                    payloadJson: JSON.stringify({ hotSwapped: true }),
                    seq: 0,
                }));
            }
        }
        await this.broadcastState();
    }
    async hydrateFromRuntime() {
        if (this.disposed)
            return;
        const epochAtStart = this.meowaccEpoch;
        await hydrateControllerAuthAndPosture(this._runtime, this.storage, this.authStatusSubscriptions, (posture) => this.notifyPostureChanged(posture), (signedIn) => this.updatePersistedSettings({ openAiCodexIsAuthenticated: signedIn }), (snapshot) => {
            this.telemetryTracker.ingestSnapshot(snapshot);
            this.walkthroughProjection.applySnapshot(snapshot);
        }, (meow) => this.applyMeowAccSummary(meow, { expectedEpoch: epochAtStart }));
        await this.emitTelemetryUpdated();
    }
    async getExtensionState() {
        return buildExtensionStateData({
            storage: this.storage,
            dietcodeMessages: this.dietcodeMessages,
            currentTaskItem: this.currentTaskItem,
        });
    }
    async getStateProto() {
        const extState = await this.getExtensionState();
        return State.create({ stateJson: JSON.stringify(extState) });
    }
    async broadcastState() {
        const next = this.broadcastChain
            .catch(() => State.create({ stateJson: "{}" }))
            .then(async () => {
            const snapshot = await this.getStateProto();
            await this.stateSubscriptions.broadcast(snapshot);
            return snapshot;
        });
        this.broadcastChain = next;
        await next;
    }
    async postPartialMessage(message) {
        await this.partialMessageSubscriptions.broadcast(toProtoDietCodeMessage(message));
    }
    async updatePersistedSettings(patch) {
        for (const [key, value] of Object.entries(patch)) {
            if (value === undefined)
                continue;
            await this.storage.globalState.update(key, value);
        }
        await this.broadcastState();
    }
    async updateApiConfiguration(config, maskPaths) {
        await syncApiConfiguration(this.storage, () => this.ensureRuntime(), config, maskPaths);
        await this.broadcastState();
    }
    async resetState(global = false) {
        this.dietcodeMessages = [];
        this.currentTaskItem = undefined;
        this.activeRunId = undefined;
        this.pendingApprovalId = undefined;
        this.activityTsById.clear();
        this.checkpointIdByTs.clear();
        this.walkthroughProjection.reset();
        await this.storage.workspaceState.clear();
        if (global) {
            await this.storage.globalState.clear();
            await this.storage.chatHistory.clear();
        }
        await this.broadcastState();
    }
    resolveCurrentPosture() {
        const mode = this.storage.globalState.get("mode") === "plan" ? "plan" : "act";
        const yolo = Boolean(this.storage.globalState.get("yoloModeToggled"));
        const autoApprove = this.storage.globalState.get("autoApprovalSettings");
        return resolveExecutionPosture(mode, yolo, Boolean(autoApprove?.actions?.editFiles), this.activePosture);
    }
    taskLifecycleHost() {
        return {
            storage: this.storage,
            getMessages: () => this.dietcodeMessages,
            setMessages: (messages) => {
                this.dietcodeMessages = messages;
            },
            getCurrentTask: () => this.currentTaskItem,
            setCurrentTask: (task) => {
                this.currentTaskItem = task;
            },
            setActiveRunId: (id) => {
                this.activeRunId = id;
            },
            setActiveApiReq: (ts, text) => {
                this.activeApiReqTs = ts;
                this.activeApiReqText = text;
            },
            getPendingApprovalId: () => this.pendingApprovalId,
            setPendingApprovalId: (id) => {
                this.pendingApprovalId = id;
            },
            clearActivityMap: () => this.activityTsById.clear(),
            resolveCurrentPosture: () => this.resolveCurrentPosture(),
            persistTaskHistoryItem: (item) => this.persistTaskHistoryItem(item),
            ensureRuntime: () => this.ensureRuntime(),
            broadcastState: () => this.broadcastState(),
        };
    }
    async startTask(request) {
        this.telemetryTracker.setPendingSubmission(true);
        await this.emitTelemetryUpdated();
        try {
            return await startTaskLifecycle(this.taskLifecycleHost(), request);
        }
        finally {
            this.telemetryTracker.setPendingSubmission(false);
        }
    }
    async handleAskResponse(request) {
        return handleAskResponseLifecycle(this.taskLifecycleHost(), request);
    }
    async cancelActiveTask() {
        this.telemetryTracker.setCancelRequested(true);
        await this.emitTelemetryUpdated();
        if (this.runtime?.isRunning()) {
            await this.runtime
                .request("task.cancel", this.activeRunId ? { run: this.activeRunId } : {})
                .catch((err) => getDomainLogger().warn("[Controller] task.cancel failed:", err));
        }
        this.pendingApprovalId = undefined;
    }
    async clearActiveTask() {
        this.dietcodeMessages = [];
        this.currentTaskItem = undefined;
        this.activeRunId = undefined;
        this.pendingApprovalId = undefined;
        this.activityTsById.clear();
        if (this.runtime?.isRunning()) {
            await this.runtime.request("conversation.create", {}).catch(() => undefined);
        }
        await this.broadcastState();
    }
    async selectTask(taskId) {
        const res = await selectTaskFromStorage(this.storage, this._runtime, taskId);
        if (res) {
            this.currentTaskItem = res.item;
            this.dietcodeMessages = res.messages;
            await this.broadcastState();
        }
        return res?.item;
    }
    async deleteTasks(taskIds) {
        const dropSet = new Set(taskIds);
        await deleteTasksFromStorage(this.storage, this._runtime, taskIds);
        if (this.currentTaskItem && dropSet.has(this.currentTaskItem.id)) {
            this.currentTaskItem = undefined;
            this.dietcodeMessages = [];
        }
        await this.broadcastState();
    }
    async toggleTaskFavorite(taskId, isFavorited) {
        await toggleTaskFavoriteInStorage(this.storage, taskId, isFavorited);
        if (this.currentTaskItem?.id === taskId) {
            this.currentTaskItem = { ...this.currentTaskItem, isFavorited };
        }
        await this.broadcastState();
    }
    async getOpenRouterModels() {
        return this.cachedOpenRouterModels;
    }
    async refreshOpenRouterModels() {
        const rt = await this.ensureRuntime();
        if (!rt) {
            await this.openRouterModelsSubscriptions.broadcast(this.cachedOpenRouterModels);
            return this.cachedOpenRouterModels;
        }
        try {
            const catalog = await rt.request("models.list", {});
            const models = mapRuntimeCatalogToOpenRouterModels(catalog);
            this.cachedOpenRouterModels = OpenRouterCompatibleModelInfo.create({ models });
        }
        catch (error) {
            getDomainLogger().warn("[Controller] Failed to refresh models from runtime:", error);
        }
        await this.openRouterModelsSubscriptions.broadcast(this.cachedOpenRouterModels);
        return this.cachedOpenRouterModels;
    }
    async getMcpServers() {
        const raw = this.storage.globalState.get("mcpServers");
        return McpServers.create(raw ?? { mcpServers: [] });
    }
    async setMcpServers(servers) {
        const normalized = McpServers.create(servers);
        await this.storage.globalState.update("mcpServers", normalized);
        await this.mcpServersSubscriptions.broadcast(normalized);
        return normalized;
    }
    async handleRuntimeEvent(event) {
        await processRuntimeEvent({
            storage: this.storage,
            getMessages: () => this.dietcodeMessages,
            upsertMessage: (msg) => this.upsertMessage(msg),
            getActivityTs: (id) => this.activityTsById.get(id),
            setActivityTs: (id, ts) => {
                this.activityTsById.set(id, ts);
            },
            getCurrentTask: () => this.currentTaskItem,
            setCurrentTask: (task) => {
                this.currentTaskItem = task;
            },
            getActiveApiReq: () => ({ ts: this.activeApiReqTs, text: this.activeApiReqText }),
            telemetryTracker: this.telemetryTracker,
            walkthroughProjection: this.walkthroughProjection,
            requestSnapshotReconcile: () => this.reconcileSnapshotGap(),
            emitTelemetryUpdated: () => this.emitTelemetryUpdated(),
            clearActiveRun: () => {
                this.activeRunId = undefined;
                this.activeApiReqTs = undefined;
                this.activeApiReqText = undefined;
                this.pendingApprovalId = undefined;
            },
            setPendingApprovalId: (id) => {
                this.pendingApprovalId = id;
            },
            setRuntimeHydrated: (hydrated) => {
                this.runtimeHydrated = hydrated;
            },
            recordCheckpointForTs: (ts, id) => this.recordCheckpointForTs(ts, id),
            notifyPostureChanged: (posture) => this.notifyPostureChanged(posture),
            persistTaskHistoryItem: (item) => this.persistTaskHistoryItem(item),
            resyncRuntimeState: () => this.resyncRuntimeState(),
            refreshOpenRouterModels: () => this.refreshOpenRouterModels(),
            runPostTurnJoyCheck: async (touchedFiles) => {
                if (!this._runtime?.isRunning() || this.disposed)
                    return;
                const params = touchedFiles.length > 0 ? { scope: touchedFiles, rotLocal: true } : { rot: true, theme: "zenith" };
                const res = await this._runtime
                    .request("joy.check", params)
                    .catch(() => undefined);
                if (!res || this.disposed)
                    return;
                await this.emitSpiderReport({
                    ...res,
                    findings: res.findings ?? res.violations ?? res.issues ?? [],
                    ...(touchedFiles.length > 0 ? { scopedPaths: touchedFiles } : {}),
                });
            },
            broadcastState: () => this.broadcastState(),
            postPartialMessage: (msg) => this.postPartialMessage(msg),
            broadcastRuntimeEvent: (ev) => this.runtimeEventsSubscriptions.broadcast(ev),
        }, event);
    }
    async resyncRuntimeState() {
        if (this.disposed)
            return;
        await resyncControllerRuntimeState(this.runtime, this.storage, this.activePosture);
    }
    async reconcileSnapshotGap() {
        if (this.snapshotReconcileInFlight || this.disposed)
            return;
        this.snapshotReconcileInFlight = true;
        try {
            await reconcileWalkthroughSnapshot(this._runtime, this.walkthroughProjection, (snap) => this.telemetryTracker.ingestSnapshot(snap), (payloadJson, seq) => this.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({ eventType: "walkthrough.updated", payloadJson, seq })));
        }
        finally {
            this.snapshotReconcileInFlight = false;
        }
    }
    upsertMessage(msg) {
        const idx = this.dietcodeMessages.findIndex((m) => m.ts === msg.ts);
        if (idx !== -1) {
            this.dietcodeMessages[idx] = msg;
        }
        else {
            this.dietcodeMessages.push(msg);
        }
    }
    async persistTaskHistoryItem(item) {
        await persistTaskHistoryItemInStorage(this.storage, item);
    }
    async dispose() {
        this.disposed = true;
        for (const fn of Array.from(this.cleanups)) {
            try {
                fn();
            }
            catch {
                // ignore cleanup error
            }
        }
        this.cleanups.clear();
        this.runtimeUnsubscribe?.();
        this.runtimeUnsubscribe = null;
        await this.runtime?.dispose();
        await this.runtimeEventChain.catch(() => undefined);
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
            clearable.clear();
        }
        this.requestRegistry.dispose();
        this.meowaccSession.dispose();
        await this.storage.flushAll();
    }
}
//# sourceMappingURL=index.js.map