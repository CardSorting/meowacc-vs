// [LAYER: PLUMBING]
import { RpcError, RpcErrorCode } from "@plumbing/errors";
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
    activeRequests = new Map();
    purgeInterval = null;
    onLog;
    constructor(onLog) {
        this.onLog = onLog;
    }
    get size() {
        return this.activeRequests.size;
    }
    registerRequest(requestId, cleanup, metadata, responseStream, options = {}) {
        const existing = this.activeRequests.get(requestId);
        if (existing && options.allowChain === false) {
            throw new RpcError(RpcErrorCode.ALREADY_EXISTS, `An active RPC request with id "${requestId}" is already in progress`);
        }
        const abortController = existing?.abortController ?? options.abortController ?? new AbortController();
        this.activeRequests.set(requestId, {
            cleanup: existing
                ? () => {
                    try {
                        existing.cleanup();
                    }
                    finally {
                        cleanup();
                    }
                }
                : cleanup,
            abortController,
            metadata: metadata ?? existing?.metadata,
            timestamp: existing?.timestamp ?? new Date(),
            persistent: existing?.persistent || options.persistent === true,
            scopeId: existing?.scopeId ?? options.scopeId,
            responseStream: responseStream ?? existing?.responseStream,
        });
        return abortController;
    }
    getSignal(requestId) {
        return this.activeRequests.get(requestId)?.abortController.signal;
    }
    /**
     * Marks a request as cleanly finished, running its cleanup hooks WITHOUT aborting its `AbortSignal`.
     */
    completeRequest(requestId) {
        const info = this.activeRequests.get(requestId);
        if (!info) {
            return false;
        }
        this.activeRequests.delete(requestId);
        try {
            info.cleanup();
        }
        catch (error) {
            this.onLog?.("error", `Error running completion cleanup for RPC request ${requestId}:`, error);
        }
        return true;
    }
    /**
     * Cancels an active request, aborting its `AbortSignal` before running cleanup hooks.
     */
    cancelRequest(requestId, reason) {
        const info = this.activeRequests.get(requestId);
        if (!info) {
            return false;
        }
        this.activeRequests.delete(requestId);
        if (!info.abortController.signal.aborted) {
            info.abortController.abort(reason ?? new RpcError(RpcErrorCode.CANCELLED, `RPC request ${requestId} cancelled`));
        }
        try {
            info.cleanup();
        }
        catch (error) {
            this.onLog?.("error", `Error cleaning up cancelled RPC request ${requestId}:`, error);
        }
        return true;
    }
    cancelByScope(scopeId, reason) {
        let cancelled = 0;
        for (const [requestId, info] of Array.from(this.activeRequests.entries())) {
            if (info.scopeId === scopeId) {
                if (this.cancelRequest(requestId, reason)) {
                    cancelled++;
                }
            }
        }
        return cancelled;
    }
    unregisterRequest(requestId) {
        return this.cancelRequest(requestId);
    }
    getRequestInfo(requestId) {
        return this.activeRequests.get(requestId);
    }
    hasRequest(requestId) {
        return this.activeRequests.has(requestId);
    }
    getAllRequests() {
        return Array.from(this.activeRequests.entries());
    }
    cleanupStaleRequests(maxAgeMs) {
        const now = Date.now();
        let cleaned = 0;
        for (const [requestId, info] of Array.from(this.activeRequests.entries())) {
            if (!info.persistent && now - info.timestamp.getTime() > maxAgeMs) {
                this.cancelRequest(requestId, new RpcError(RpcErrorCode.DEADLINE_EXCEEDED, `RPC request ${requestId} purged as stale`));
                cleaned++;
            }
        }
        return cleaned;
    }
    startStalePurge(intervalMs = 15 * 60 * 1000, maxAgeMs = 2 * 60 * 60 * 1000) {
        if (this.purgeInterval) {
            return;
        }
        this.purgeInterval = setInterval(() => {
            const cleaned = this.cleanupStaleRequests(maxAgeMs);
            if (cleaned > 0) {
                this.onLog?.("info", `[RpcRequestRegistry] Purged ${cleaned} stale requests.`);
            }
        }, intervalMs);
        this.purgeInterval.unref?.();
    }
    dispose() {
        if (this.purgeInterval) {
            clearInterval(this.purgeInterval);
            this.purgeInterval = null;
        }
        const disposeReason = new RpcError(RpcErrorCode.UNAVAILABLE, "RPC registry disposed");
        for (const requestId of Array.from(this.activeRequests.keys())) {
            this.cancelRequest(requestId, disposeReason);
        }
    }
}
//# sourceMappingURL=rpc-request-registry.js.map