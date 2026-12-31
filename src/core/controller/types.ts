/** [LAYER: CORE] */
import type { RpcRequestRegistry } from "@plumbing/rpc-request-registry"
import type { SubscriptionManager } from "@core/rpc/index"
import type { ExecutionTelemetrySnapshot } from "@core/runtime/executionTelemetry"
import type { MeowAccSessionManager, NormalizedMeowAccStatus } from "@core/runtime/meowaccSession"
import type { ExecutionPostureSlug, IHeav3nsRuntimeClient, MeowAccSummaryPayload, SpiderCheckReport } from "@domain/runtime-types"
import type { DietCodeMessage, ExtensionStateData, HistoryItem } from "@domain/messages-dietcode"
import type { AuthState } from "@shared/proto/dietcode/account"
import type { Empty, String as ProtoString } from "@shared/proto/dietcode/common"
import type { McpServers } from "@shared/proto/dietcode/mcp"
import type { OpenRouterCompatibleModelInfo } from "@shared/proto/dietcode/models"
import type { RuntimeEventMessage } from "@shared/proto/dietcode/runtime"
import type { State } from "@shared/proto/dietcode/state"
import type { AskResponseRequest, NewTaskRequest } from "@shared/proto/dietcode/task"
import type { DietCodeMessage as ProtoDietCodeMessage, ShowWebviewEvent } from "@shared/proto/dietcode/ui"
import type { IStorageContext } from "@domain/interfaces/index"

export interface IController {
	readonly storage: IStorageContext
	readonly requestRegistry: RpcRequestRegistry
	readonly runtime: IHeav3nsRuntimeClient | null
	readonly meowaccSession: MeowAccSessionManager

	readonly stateSubscriptions: SubscriptionManager<State>
	readonly partialMessageSubscriptions: SubscriptionManager<ProtoDietCodeMessage>
	readonly mcpServersSubscriptions: SubscriptionManager<McpServers>
	readonly openRouterModelsSubscriptions: SubscriptionManager<OpenRouterCompatibleModelInfo>
	readonly authStatusSubscriptions: SubscriptionManager<AuthState>
	readonly runtimeEventsSubscriptions: SubscriptionManager<RuntimeEventMessage>

	readonly addToInputSubscriptions: SubscriptionManager<ProtoString>
	readonly mcpButtonClickedSubscriptions: SubscriptionManager<Empty>
	readonly historyButtonClickedSubscriptions: SubscriptionManager<Empty>
	readonly chatButtonClickedSubscriptions: SubscriptionManager<Empty>
	readonly accountButtonClickedSubscriptions: SubscriptionManager<Empty>
	readonly settingsButtonClickedSubscriptions: SubscriptionManager<Empty>
	readonly worktreesButtonClickedSubscriptions: SubscriptionManager<Empty>
	readonly relinquishControlSubscriptions: SubscriptionManager<Empty>
	readonly showWebviewSubscriptions: SubscriptionManager<ShowWebviewEvent>

	getExtensionState(): Promise<ExtensionStateData>
	getStateProto(): Promise<State>
	broadcastState(): Promise<void>
	postPartialMessage(message: DietCodeMessage): Promise<void>
	updatePersistedSettings(patch: Record<string, unknown>): Promise<void>
	updateApiConfiguration(config: Record<string, unknown>, maskPaths?: string[]): Promise<void>
	resetState(global?: boolean): Promise<void>

	ensureRuntime(): Promise<IHeav3nsRuntimeClient | null>
	replaceRuntime(nextRuntime: IHeav3nsRuntimeClient | null): Promise<void>
	onRuntimeHealthChanged(listener: (healthy: boolean) => void): () => void
	getActivePosture(): ExecutionPostureSlug
	setActivePosture(posture: ExecutionPostureSlug): Promise<ExecutionPostureSlug>
	stepActivePosture(): Promise<ExecutionPostureSlug>
	syncPostureFromRuntime(posture: ExecutionPostureSlug): Promise<void>
	onPostureChanged(listener: (posture: ExecutionPostureSlug) => void): () => void
	onSpiderReport(listener: (report: SpiderCheckReport) => void): () => void
	emitSpiderReport(report: SpiderCheckReport): Promise<void>
	getExecutionTelemetrySnapshot(): ExecutionTelemetrySnapshot
	emitTelemetryUpdated(): Promise<void>
	applyMeowAccSummary(summary?: MeowAccSummaryPayload | null, options?: { expectedEpoch?: number }): Promise<NormalizedMeowAccStatus>
	hydrateMeowAccSession(): Promise<NormalizedMeowAccStatus>
	appendInfoMessage(text: string): Promise<void>
	registerCleanup(fn: () => void): () => void
	truncateMessagesAtTs(ts: number): Promise<void>
	recordCheckpointForTs(ts: number, snapshotId: string): void
	resolveCheckpointIdForTs(ts: number): Promise<string | undefined>

	startTask(request: NewTaskRequest): Promise<string>
	handleAskResponse(request: AskResponseRequest): Promise<void>
	cancelActiveTask(): Promise<void>
	clearActiveTask(): Promise<void>
	selectTask(taskId: string): Promise<HistoryItem | undefined>
	deleteTasks(taskIds: string[]): Promise<void>
	toggleTaskFavorite(taskId: string, isFavorited: boolean): Promise<void>

	getOpenRouterModels(): Promise<OpenRouterCompatibleModelInfo>
	refreshOpenRouterModels(): Promise<OpenRouterCompatibleModelInfo>
	getMcpServers(): Promise<McpServers>
	setMcpServers(servers: McpServers): Promise<McpServers>

	dispose(): Promise<void>
}
