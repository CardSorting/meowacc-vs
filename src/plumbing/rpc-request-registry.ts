// [LAYER: PLUMBING]
import { RpcError, RpcErrorCode } from "@plumbing/errors"

type RegistryLogCallback = (level: "info" | "error", message: string, detail?: unknown) => void
type RegistryStreamCallback<TResponse = any> = (
	response: TResponse,
	isLast?: boolean,
	sequenceNumber?: number,
) => Promise<void>

interface RequestInfo {
	/** Cleanup function invoked when the request completes, is cancelled, or is disposed. */
	cleanup: () => void
	/** Cooperative abort controller signalled ONLY on cancel, timeout, or disposal (never on clean completion). */
	abortController: AbortController
	/** Optional request metadata (e.g. service/method name). */
	metadata?: unknown
	/** Registration timestamp used for age-based stale request purging. */
	timestamp: Date
	/** Persistent subscriptions live until explicit cancellation or disposal. */
	persistent: boolean
	/** Optional lifecycle scope identifier (e.g. webview view ID). */
	scopeId?: string
	/** Associated response stream handler, if streaming. */
	responseStream?: RegistryStreamCallback<any>
}

interface RegisterRequestOptions {
	persistent?: boolean
	scopeId?: string
	abortController?: AbortController
	/**
	 * When false, rejects registering an ID that is already active with `RpcError(ALREADY_EXISTS)`.
	 * Defaults to true so handlers can chain additional cleanup onto a transport-registered request.
	 */
	allowChain?: boolean
}

/**
 * Centralized lifecycle tracker for active unary calls, finite streams, and persistent subscriptions.
 *
 * Guarantees:
 * - Clean completion (`completeRequest`) runs cleanup WITHOUT aborting `AbortSignal`.
 * - Cancellation (`cancelRequest`) aborts `AbortSignal` FIRST, then runs chained cleanup.
 * - Duplicate request ID protection when creating new requests (`allowChain: false`).
 * - Scope-based bulk cancellation (e.g. when a Webview view is closed/re-resolved).
 * - Persistent subscriptions are exempt from age-based stale purging.
 */
export class RpcRequestRegistry {
	private activeRequests = new Map<string, RequestInfo>()
	private purgeInterval: ReturnType<typeof setInterval> | null = null
	private readonly onLog?: RegistryLogCallback

	constructor(onLog?: RegistryLogCallback) {
		this.onLog = onLog
	}

	public get size(): number {
		return this.activeRequests.size
	}

	public registerRequest(
		requestId: string,
		cleanup: () => void,
		metadata?: unknown,
		responseStream?: RegistryStreamCallback<any>,
		options: RegisterRequestOptions = {},
	): AbortController {
		const existing = this.activeRequests.get(requestId)
		if (existing && options.allowChain === false) {
			throw new RpcError(
				RpcErrorCode.ALREADY_EXISTS,
				`An active RPC request with id "${requestId}" is already in progress`,
			)
		}

		const abortController = existing?.abortController ?? options.abortController ?? new AbortController()
		this.activeRequests.set(requestId, {
			cleanup: existing
				? () => {
						try {
							existing.cleanup()
						} finally {
							cleanup()
						}
					}
				: cleanup,
			abortController,
			metadata: metadata ?? existing?.metadata,
			timestamp: existing?.timestamp ?? new Date(),
			persistent: existing?.persistent || options.persistent === true,
			scopeId: existing?.scopeId ?? options.scopeId,
			responseStream: responseStream ?? existing?.responseStream,
		})

		return abortController
	}

	public getSignal(requestId: string): AbortSignal | undefined {
		return this.activeRequests.get(requestId)?.abortController.signal
	}

	/**
	 * Marks a request as cleanly finished, running its cleanup hooks WITHOUT aborting its `AbortSignal`.
	 */
	public completeRequest(requestId: string): boolean {
		const info = this.activeRequests.get(requestId)
		if (!info) {
			return false
		}
		this.activeRequests.delete(requestId)
		try {
			info.cleanup()
		} catch (error) {
			this.onLog?.("error", `Error running completion cleanup for RPC request ${requestId}:`, error)
		}
		return true
	}

	/**
	 * Cancels an active request, aborting its `AbortSignal` before running cleanup hooks.
	 */
	public cancelRequest(requestId: string, reason?: unknown): boolean {
		const info = this.activeRequests.get(requestId)
		if (!info) {
			return false
		}
		this.activeRequests.delete(requestId)

		if (!info.abortController.signal.aborted) {
			info.abortController.abort(
				reason ?? new RpcError(RpcErrorCode.CANCELLED, `RPC request ${requestId} cancelled`),
			)
		}

		try {
			info.cleanup()
		} catch (error) {
			this.onLog?.("error", `Error cleaning up cancelled RPC request ${requestId}:`, error)
		}
		return true
	}

	public cancelByScope(scopeId: string, reason?: unknown): number {
		let cancelled = 0
		for (const [requestId, info] of Array.from(this.activeRequests.entries())) {
			if (info.scopeId === scopeId) {
				if (this.cancelRequest(requestId, reason)) {
					cancelled++
				}
			}
		}
		return cancelled
	}

	public unregisterRequest(requestId: string): boolean {
		return this.cancelRequest(requestId)
	}

	public getRequestInfo(requestId: string): RequestInfo | undefined {
		return this.activeRequests.get(requestId)
	}

	public hasRequest(requestId: string): boolean {
		return this.activeRequests.has(requestId)
	}

	public getAllRequests(): [string, RequestInfo][] {
		return Array.from(this.activeRequests.entries())
	}

	public cleanupStaleRequests(maxAgeMs: number): number {
		const now = Date.now()
		let cleaned = 0

		for (const [requestId, info] of Array.from(this.activeRequests.entries())) {
			if (!info.persistent && now - info.timestamp.getTime() > maxAgeMs) {
				this.cancelRequest(
					requestId,
					new RpcError(RpcErrorCode.DEADLINE_EXCEEDED, `RPC request ${requestId} purged as stale`),
				)
				cleaned++
			}
		}

		return cleaned
	}

	public startStalePurge(intervalMs: number = 15 * 60 * 1000, maxAgeMs: number = 2 * 60 * 60 * 1000): void {
		if (this.purgeInterval) {
			return
		}
		this.purgeInterval = setInterval(() => {
			const cleaned = this.cleanupStaleRequests(maxAgeMs)
			if (cleaned > 0) {
				this.onLog?.("info", `[RpcRequestRegistry] Purged ${cleaned} stale requests.`)
			}
		}, intervalMs)
		this.purgeInterval.unref?.()
	}

	public dispose(): void {
		if (this.purgeInterval) {
			clearInterval(this.purgeInterval)
			this.purgeInterval = null
		}
		const disposeReason = new RpcError(RpcErrorCode.UNAVAILABLE, "RPC registry disposed")
		for (const requestId of Array.from(this.activeRequests.keys())) {
			this.cancelRequest(requestId, disposeReason)
		}
	}
}
