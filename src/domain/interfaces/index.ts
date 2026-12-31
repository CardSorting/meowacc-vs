// [LAYER: DOMAIN]
import type { HostBridgeClientProvider } from "@domain/host-provider-types"
import type { DietCodeMessage, HistoryItem } from "@domain/messages-dietcode"
import type {
	IHeav3nsRuntimeClient,
	MeowAccDevicePollPayload,
	MeowAccDeviceStartPayload,
	MeowAccSummaryPayload,
} from "@domain/runtime-types"

export interface ChatHistoryStoreOptions {
	/** Maximum number of recent chat metadata items retained (defaults to 100). */
	maxHistoryItems?: number
	/** Maximum total on-disk bytes across all chat shards before favorite-preserving eviction (defaults to 256 MiB). */
	maxTotalDiskBytes?: number
	/** Maximum number of transcripts held in RAM LRU cache (defaults to 24). */
	maxCacheEntries?: number
	/** Maximum byte budget of transcripts held in RAM LRU cache (defaults to 16 MiB). */
	maxCacheBytes?: number
	/** Number of WAL records before automatic sealed-WAL snapshot compaction (defaults to 64). */
	walCompactionThreshold?: number
	/** Minimum free disk bytes required before running snapshot compaction (defaults to 64 MiB). */
	minFreeDiskBytes?: number
	/** Minimum age in ms before orphaned `.tmp.*`/`.baklink.*` files are swept on startup. */
	staleTempMinAgeMs?: number
}

export interface ChatHistoryStoreStats {
	historyCount: number
	objectCount: number
	totalDiskBytes: number
	maxTotalDiskBytes: number
	cacheEntries: number
	cacheBytes: number
	maxCacheEntries: number
	maxCacheBytes: number
	cacheHits: number
	cacheMisses: number
	cacheEvictions: number
	dedupedWrites: number
	recoveredFromBackup: number
	singleFlightCoalescedReads: number
	authoritativeSeq: number
	walRecords: number
	compactions: number
	compactionSkippedLowDisk: number
	replayedRecords: number
	externalSyncs: number
	truncatedTornTailBytes: number
	corruptWalRecords: number
	quarantinedFiles: number
	orphanTempsCleaned: number
}

export interface PutMessagesResult {
	storedBytes: number
	rawBytes: number
	compressed: boolean
	deduped: boolean
	sha256Hex: string
}

/**
 * Formal Contractual Sovereignty (`I<ClassName>`) interfaces for the `MEOWACC-VS`
 * 5-Zone Joyzoning architecture (`SPI-107`).
 *
 * Concrete `INFRASTRUCTURE` adapters implement these contracts; `CORE` and `UI`
 * depend on them instead of coupling across zone boundaries.
 */

export type LogLevel = "ERROR" | "WARN" | "INFO" | "LOG" | "DEBUG" | "TRACE"
export type LogSubscriber = (formattedMessage: string, level: LogLevel) => void

export interface ILogger {
	error(message: string, ...args: unknown[]): void
	warn(message: string, ...args: unknown[]): void
	info(message: string, ...args: unknown[]): void
	log(message: string, ...args: unknown[]): void
	debug(message: string, ...args: unknown[]): void
	trace(message: string, ...args: unknown[]): void
	registerSecret(secret: string): () => void
}

export interface IWebviewProvider {
	readonly clientId: string
	getWebviewUrl(localPath: string): string
	getCspSource(): string
	isVisible(): boolean
	dispose(): Promise<void>
}

export interface IHostProvider {
	readonly hostBridge: HostBridgeClientProvider
	readonly extensionFsPath: string
	readonly globalStorageFsPath: string
	createWebviewProvider(): IWebviewProvider
	logToChannel(message: string): void
}

export interface IKeyValueChangeEvent {
	key: string
}

export interface IKeyValueStore<TValue = unknown> {
	get<T = TValue>(key: string): T | undefined
	get<T = TValue>(key: string, defaultValue: T): T
	update(key: string, value: TValue | undefined): Promise<void>
	updateBatch(entries: Record<string, TValue | undefined>): Promise<void>
	clear(): Promise<void>
	flush(): Promise<void>
	keys(): readonly string[]
	getAll(): Record<string, TValue>
	onDidChange(listener: (event: IKeyValueChangeEvent) => void): () => void
}

export interface IChatHistoryStore {
	readonly rootDir: string
	readonly objectsDir: string
	syncFromDisk(): boolean
	listHistory(): HistoryItem[]
	getHistoryItem(taskId: string): HistoryItem | undefined
	hasMessages(taskId: string): boolean
	getObjectSize(taskId: string): number | undefined
	getMessages(taskId: string): Promise<DietCodeMessage[] | undefined>
	putMessages(
		taskId: string,
		messages: DietCodeMessage[],
		options?: { skipWalSizeSync?: boolean },
	): Promise<PutMessagesResult>
	upsertHistoryItem(item: HistoryItem): Promise<string[]>
	toggleFavorite(taskId: string, isFavorited: boolean): Promise<boolean>
	deleteTasks(taskIds: string[]): Promise<void>
	clear(): Promise<void>
	compact(options?: { force?: boolean }): Promise<boolean>
	flush(): Promise<void>
	getStats(): ChatHistoryStoreStats
}

export interface IStorageContext {
	readonly globalState: IKeyValueStore<unknown>
	readonly workspaceState: IKeyValueStore<unknown>
	readonly secrets: IKeyValueStore<string>
	readonly chatHistory: IChatHistoryStore
	readonly dataDir: string
	readonly workspaceStoragePath: string
	flushAll(): Promise<void>
}

export interface IHostBridgeRpcHandler {
	handleUnary<TResponse = unknown>(
		service: string,
		method: string,
		request: unknown,
		options?: { timeoutMs?: number },
	): Promise<TResponse>
	cancelRequest(requestId: string): boolean
	dispose(): void
}

export interface IHostServiceRegistry {
	isStreamingMethod(methodName: string): boolean
	handleRequest(methodName: string, message: unknown): Promise<unknown>
}

export interface IMeowAccDiffContentProvider {
	dispose(): void
}

export interface ISecurityGuard {
	resolveSafeWorkspacePath(workspaceRoot: string, userPath: string): Promise<string | null>
	assertPublicHttpUrl(rawUrl: string): Promise<URL>
	assertSafeBrowserCdpUrl(rawUrl: string): Promise<URL>
	readBoundedText(response: Response, maxBytes?: number): Promise<string>
	assertSafeGitPath(filePath: string, label?: string): string
	assertSafeGitRef(ref: string, label?: string): string
}

export interface AudioTranscriptionInput {
	audio: Buffer
	mimeType: string
	ext: string
	language?: string
	prompt?: string
	apiKeys: {
		groqApiKey?: string
		openAiApiKey?: string
		openAiNativeApiKey?: string
		geminiApiKey?: string
	}
}

export interface AudioTranscriptionResult {
	text: string
	provider: string
	model: string
	durationMs: number
}

export interface IAudioTranscriber {
	transcribe(input: AudioTranscriptionInput, signal?: AbortSignal): Promise<AudioTranscriptionResult>
}

export interface NativeVoiceCaptureStatus {
	capturing: boolean
	backend?: string
	available: boolean
	availableBackend?: string
	hasRetryAudio?: boolean
}

export interface NativeVoiceCaptureResult {
	audio: Buffer
	mimeType: string
	ext: string
	backend: string
	durationMs: number
}

export interface MeowAccEnrollParams {
	endpoint?: string
	mode: "login" | "signup"
	email: string
	password: string
	displayName?: string
	workspaceName?: string
	orgId?: string
	tier?: string
	deviceLabel?: string
	acceptTerms: boolean
	acceptPrivacy: boolean
	acceptTelemetryPolicy: boolean
	signal?: AbortSignal
}

export interface MeowAccDeviceStartParams {
	endpoint?: string
	provider?: string
	clientName?: string
	appVersion?: string
	osFamily?: string
	arch?: string
	signal?: AbortSignal
}

export interface MeowAccTelemetryIngestResult {
	accepted: number
	enriched?: number
	deduplicated?: number
	rejectedPrivacy?: number
	rejectedInvalid?: number
}

export interface IMeowAccTransportClient {
	enroll(params: MeowAccEnrollParams): Promise<MeowAccSummaryPayload>
	startDeviceFlow(params: MeowAccDeviceStartParams): Promise<MeowAccDeviceStartPayload>
	pollDeviceFlow(params: {
		endpoint?: string
		deviceCode: string
		signal?: AbortSignal
	}): Promise<MeowAccDevicePollPayload>
	getEntitlement(params: {
		endpoint?: string
		bearerToken: string
		signal?: AbortSignal
	}): Promise<MeowAccSummaryPayload>
	switchWorkspace(params: {
		endpoint?: string
		bearerToken: string
		orgId: string
		signal?: AbortSignal
	}): Promise<MeowAccSummaryPayload>
	updateTelemetryOptIn(params: {
		endpoint?: string
		bearerToken: string
		telemetryOptIn: boolean
		signal?: AbortSignal
	}): Promise<{ telemetryOptIn: boolean }>
	logout(params: { endpoint?: string; bearerToken: string; signal?: AbortSignal }): Promise<void>
	getCreditWatch(params: {
		endpoint?: string
		bearerToken?: string
		provider?: string
		signal?: AbortSignal
	}): Promise<unknown>
	getHarnessTrends(params: {
		endpoint?: string
		bearerToken?: string
		query?: Record<string, unknown>
		signal?: AbortSignal
	}): Promise<unknown>
	getPersonalInsights(params: {
		endpoint?: string
		bearerToken: string
		days?: number
		signal?: AbortSignal
	}): Promise<unknown>
	ingestTelemetryEvents(params: {
		endpoint?: string
		bearerToken: string
		events: Record<string, unknown>[]
		signal?: AbortSignal
	}): Promise<MeowAccTelemetryIngestResult>
}

export interface INativeVoiceCapture {
	start(): Promise<{ backend: string }>
	stop(): Promise<NativeVoiceCaptureResult>
	cancel(): Promise<void>
	getStatus(): NativeVoiceCaptureStatus
	getLastRecording(): NativeVoiceCaptureResult | null
	clearLastRecording(): void
	dispose(): Promise<void>
}

const NOOP_LOGGER: ILogger = {
	error() {},
	warn() {},
	info() {},
	log() {},
	debug() {},
	trace() {},
	registerSecret() {
		return () => {}
	},
}

let activeDomainLogger: ILogger = NOOP_LOGGER
let activeDomainHostProvider: IHostProvider | null = null
let activeDomainSecurityGuard: ISecurityGuard | null = null
let activeDomainAudioTranscriber: IAudioTranscriber | null = null
let activeDomainNativeVoiceCapture: INativeVoiceCapture | null = null
let activeDomainMeowAccTransport: IMeowAccTransportClient | null = null

export function registerDomainLogger(logger: ILogger): void {
	activeDomainLogger = logger
}

export function getDomainLogger(): ILogger {
	return activeDomainLogger
}

export function registerDomainHostProvider(provider: IHostProvider | null): void {
	activeDomainHostProvider = provider
}

export function getHostProvider(): IHostProvider {
	if (!activeDomainHostProvider) {
		throw new Error("HostProvider is not initialized. Call HostProvider.initialize() first.")
	}
	return activeDomainHostProvider
}

export function registerDomainSecurityGuard(guard: ISecurityGuard): void {
	activeDomainSecurityGuard = guard
}

export function getSecurityGuard(): ISecurityGuard {
	if (!activeDomainSecurityGuard) {
		throw new Error("SecurityGuard is not registered.")
	}
	return activeDomainSecurityGuard
}

export function registerAudioTranscriber(transcriber: IAudioTranscriber): void {
	activeDomainAudioTranscriber = transcriber
}

export function getAudioTranscriber(): IAudioTranscriber | null {
	return activeDomainAudioTranscriber
}

export function registerNativeVoiceCapture(capture: INativeVoiceCapture): void {
	activeDomainNativeVoiceCapture = capture
}

export function getNativeVoiceCapture(): INativeVoiceCapture | null {
	return activeDomainNativeVoiceCapture
}

export function registerMeowAccTransport(transport: IMeowAccTransportClient | null): void {
	activeDomainMeowAccTransport = transport
}

export function getMeowAccTransport(): IMeowAccTransportClient | null {
	return activeDomainMeowAccTransport
}

export type { IHeav3nsRuntimeClient }
