/** [LAYER: CORE] */
import { getDomainLogger } from "@domain/interfaces/index";
import { RpcError, RpcErrorCode, toRpcError } from "@plumbing/errors";
import { isRpcCancel, isRpcRequest } from "@domain/messages";
import { isSubscriptionMethod } from "@plumbing/protobus";
import { NoopRpcRecorder } from "./recorder";
import { RpcRequestRegistry } from "@plumbing/rpc-request-registry";
const DEFAULT_MAX_CONCURRENT_REQUESTS = 256;
export function defineMethodDescriptor(descriptor) {
    return {
        isStreaming: descriptor.isStreaming,
        decodeRequest: descriptor.decodeRequest ?? ((raw) => raw),
        encodeResponse: descriptor.encodeResponse ?? ((res) => res),
        handler: descriptor.handler,
    };
}
/**
 * Core ProtoBus RPC dispatcher featuring:
 * - Strict runtime envelope validation & unary/streaming symmetry checks
 * - Schema-driven protobuf request hydration & response encoding ("none" and "json" modes)
 * - Cooperative `AbortSignal` cancellation for BOTH unary and streaming RPCs (never spuriously
 *   aborted on clean completion)
 * - Per-stream serialized outbound frame delivery with dead-transport auto-abort
 * - Per-request deadline enforcement (`timeout_ms`) & `maxConcurrentRequests` backpressure
 * - Automatic monotonic `sequence_number` assignment & auto-terminal completion for 0-chunk streams
 * - Composable middleware pipeline & structured `RpcErrorCode` wire propagation
 */
export class RpcHandler {
    serviceHandlers;
    registry;
    recorder;
    encoding;
    middlewares;
    maxConcurrentRequests;
    isDraining = false;
    drainWaiters = new Set();
    constructor(options) {
        this.serviceHandlers = options.serviceHandlers;
        this.registry = options.registry ?? new RpcRequestRegistry();
        this.recorder = options.recorder ?? new NoopRpcRecorder();
        this.encoding = options.encoding ?? "none";
        this.middlewares = options.middlewares ? [...options.middlewares] : [];
        this.maxConcurrentRequests = options.maxConcurrentRequests ?? DEFAULT_MAX_CONCURRENT_REQUESTS;
    }
    getRegistry() {
        return this.registry;
    }
    use(middleware) {
        this.middlewares.push(middleware);
    }
    cancelScope(scopeId) {
        return this.registry.cancelByScope(scopeId);
    }
    async handleRequest(controller, postMessage, request, options = {}) {
        if (!isRpcRequest(request)) {
            const requestId = typeof request?.request_id === "string"
                ? request.request_id
                : "unknown";
            await this.sendError(postMessage, requestId, new RpcError(RpcErrorCode.INVALID_ARGUMENT, "Malformed RPC request envelope"));
            return;
        }
        if (this.isDraining) {
            await this.sendError(postMessage, request.request_id, new RpcError(RpcErrorCode.UNAVAILABLE, "RPC handler is shutting down"));
            return;
        }
        this.safeRecordRequest(request);
        const wrappedPost = this.withRecording(postMessage);
        const encoding = options.encoding ?? this.encoding;
        if (this.registry.hasRequest(request.request_id)) {
            await this.sendError(wrappedPost, request.request_id, new RpcError(RpcErrorCode.ALREADY_EXISTS, `Duplicate active RPC request_id: ${request.request_id}`));
            return;
        }
        if (this.registry.size >= this.maxConcurrentRequests) {
            await this.sendError(wrappedPost, request.request_id, new RpcError(RpcErrorCode.RESOURCE_EXHAUSTED, `Maximum concurrent RPC requests (${this.maxConcurrentRequests}) exceeded`));
            return;
        }
        let descriptor;
        try {
            descriptor = this.resolveDescriptor(request.service, request.method);
        }
        catch (error) {
            await this.sendError(wrappedPost, request.request_id, toRpcError(error, RpcErrorCode.UNIMPLEMENTED));
            return;
        }
        if (descriptor.isStreaming !== request.is_streaming) {
            const expected = descriptor.isStreaming ? "streaming" : "unary";
            const actual = request.is_streaming ? "streaming" : "unary";
            await this.sendError(wrappedPost, request.request_id, new RpcError(RpcErrorCode.INVALID_ARGUMENT, `RPC ${request.service}.${request.method} expects a ${expected} request, received ${actual}`));
            return;
        }
        let decodedPayload;
        try {
            decodedPayload = descriptor.decodeRequest(request.message ?? {}, encoding);
        }
        catch (error) {
            await this.sendError(wrappedPost, request.request_id, new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Invalid request payload for ${request.service}.${request.method}: ${error instanceof Error ? error.message : String(error)}`));
            return;
        }
        if (descriptor.isStreaming) {
            await this.handleStreamingRequest(controller, wrappedPost, request, descriptor, decodedPayload, encoding, options.scopeId);
        }
        else {
            await this.handleUnaryRequest(controller, wrappedPost, request, descriptor, decodedPayload, encoding, options.scopeId);
        }
    }
    async handleCancel(postMessage, request) {
        if (!isRpcCancel(request)) {
            getDomainLogger().warn("Ignored malformed RPC cancel envelope");
            return;
        }
        const cancelled = this.registry.cancelRequest(request.request_id);
        if (!cancelled) {
            getDomainLogger().debug(`RPC cancel ignored (request not found): ${request.request_id}`);
            return;
        }
        try {
            await postMessage({
                type: "grpc_response",
                grpc_response: {
                    message: { cancelled: true },
                    request_id: request.request_id,
                    is_streaming: false,
                },
            });
        }
        catch (error) {
            getDomainLogger().debug(`Failed to send cancel confirmation for ${request.request_id}:`, error);
        }
    }
    /**
     * Gracefully drains the RPC handler:
     * 1. Immediately rejects new incoming requests with `UNAVAILABLE`.
     * 2. Waits up to `timeoutMs` for in-flight non-persistent requests (unary & finite streams) to finish cleanly.
     * 3. Cancels any remaining active requests and persistent subscriptions.
     */
    async drain(timeoutMs = 2000) {
        this.isDraining = true;
        const hasNonPersistent = () => this.registry.getAllRequests().some(([, info]) => !info.persistent);
        if (hasNonPersistent() && timeoutMs > 0) {
            await new Promise((resolve) => {
                const finish = () => {
                    clearTimeout(timer);
                    this.drainWaiters.delete(check);
                    resolve();
                };
                const check = () => {
                    if (!hasNonPersistent()) {
                        finish();
                    }
                };
                const timer = setTimeout(finish, timeoutMs);
                timer.unref?.();
                this.drainWaiters.add(check);
                check();
            });
        }
        this.registry.dispose();
    }
    dispose() {
        this.isDraining = true;
        this.registry.dispose();
        this.notifyDrainWaiters();
    }
    notifyDrainWaiters() {
        for (const check of Array.from(this.drainWaiters)) {
            check();
        }
    }
    async handleUnaryRequest(controller, postMessage, request, descriptor, decodedPayload, encoding, scopeId) {
        let settled = false;
        let failed = false;
        let deadlineTimer;
        const deadlineMs = request.timeout_ms ? Date.now() + request.timeout_ms : undefined;
        const abortController = this.registry.registerRequest(request.request_id, () => {
            if (deadlineTimer) {
                clearTimeout(deadlineTimer);
                deadlineTimer = undefined;
            }
        }, { service: request.service, method: request.method, isStreaming: false }, undefined, { persistent: false, scopeId, allowChain: false });
        const context = {
            requestId: request.request_id,
            service: request.service,
            method: request.method,
            isStreaming: false,
            signal: abortController.signal,
            deadlineMs,
            scopeId,
        };
        const deadlinePromise = request.timeout_ms
            ? new Promise((_resolve, reject) => {
                deadlineTimer = setTimeout(() => {
                    const err = new RpcError(RpcErrorCode.DEADLINE_EXCEEDED, `RPC ${request.service}.${request.method} exceeded deadline of ${request.timeout_ms}ms`);
                    abortController.abort(err);
                    reject(err);
                }, request.timeout_ms);
                deadlineTimer.unref?.();
            })
            : null;
        try {
            const invoke = async () => {
                const handler = descriptor.handler;
                const response = await handler(controller, decodedPayload, context);
                if (settled || abortController.signal.aborted) {
                    return;
                }
                const encoded = descriptor.encodeResponse(response, encoding);
                settled = true;
                await postMessage({
                    type: "grpc_response",
                    grpc_response: {
                        message: encoded,
                        request_id: request.request_id,
                    },
                });
            };
            const run = this.runWithMiddleware(context, request, invoke);
            if (deadlinePromise) {
                // Prevent unhandled rejection if deadline wins the race and `run` later throws (e.g. AbortError).
                run.catch((postDeadlineError) => {
                    getDomainLogger().debug(`Suppressed post-deadline error for ${request.service}.${request.method}:`, postDeadlineError);
                });
                await Promise.race([run, deadlinePromise]);
            }
            else {
                await run;
            }
        }
        catch (error) {
            failed = true;
            if (settled) {
                return;
            }
            settled = true;
            const rpcError = toRpcError(error, RpcErrorCode.INTERNAL);
            // If the client explicitly cancelled, handleCancel already posted the cancel ack.
            if (rpcError.code === RpcErrorCode.CANCELLED && !this.registry.hasRequest(request.request_id)) {
                return;
            }
            getDomainLogger().warn(`ProtoBus unary error (${request.service}.${request.method}):`, rpcError);
            await this.sendError(postMessage, request.request_id, rpcError);
        }
        finally {
            if (deadlineTimer) {
                clearTimeout(deadlineTimer);
                deadlineTimer = undefined;
            }
            if (this.registry.hasRequest(request.request_id)) {
                if (failed) {
                    this.registry.cancelRequest(request.request_id);
                }
                else {
                    // Clean completion: run cleanup WITHOUT aborting context.signal.
                    this.registry.completeRequest(request.request_id);
                }
            }
            this.notifyDrainWaiters();
        }
    }
    async handleStreamingRequest(controller, postMessage, request, descriptor, decodedPayload, encoding, scopeId) {
        let isTerminated = false;
        let abortedOrFailed = false;
        let completedWithTerminalResponse = false;
        let nextSeq = 0;
        let sendChain = Promise.resolve();
        const responseStream = (response, isLast = false, sequenceNumber) => {
            if (isTerminated || abortedOrFailed) {
                return Promise.resolve();
            }
            // Encode BEFORE mutating termination flags so encoding errors propagate cleanly
            // to the outer catch block, notify the client, and clean up the registry.
            const encoded = descriptor.encodeResponse(response, encoding);
            const seq = sequenceNumber ?? nextSeq++;
            if (isLast) {
                isTerminated = true;
                completedWithTerminalResponse = true;
            }
            // Serialize outbound frames per stream so sequence numbers and terminal frames
            // are always delivered in exact producer order, and suppress any queued frames
            // if the stream is cancelled or the transport closes mid-flight.
            const delivery = sendChain.then(async () => {
                if (abortedOrFailed) {
                    return;
                }
                try {
                    const delivered = await postMessage({
                        type: "grpc_response",
                        grpc_response: {
                            message: encoded,
                            request_id: request.request_id,
                            is_streaming: !isLast,
                            sequence_number: seq,
                        },
                    });
                    if (delivered === false) {
                        abortedOrFailed = true;
                        isTerminated = true;
                        this.registry.cancelRequest(request.request_id, new RpcError(RpcErrorCode.UNAVAILABLE, "Webview transport closed while streaming"));
                        this.notifyDrainWaiters();
                        return;
                    }
                    if (isLast) {
                        this.registry.completeRequest(request.request_id);
                        this.notifyDrainWaiters();
                    }
                }
                catch (error) {
                    abortedOrFailed = true;
                    isTerminated = true;
                    this.registry.cancelRequest(request.request_id, toRpcError(error, RpcErrorCode.UNAVAILABLE));
                    this.notifyDrainWaiters();
                }
            });
            sendChain = delivery;
            return delivery;
        };
        const persistent = isSubscriptionMethod(request.method);
        const abortController = new AbortController();
        this.registry.registerRequest(request.request_id, () => {
            isTerminated = true;
            if (abortController.signal.aborted) {
                abortedOrFailed = true;
            }
        }, { service: request.service, method: request.method, isStreaming: true }, responseStream, { persistent, scopeId, abortController, allowChain: false });
        const context = {
            requestId: request.request_id,
            service: request.service,
            method: request.method,
            isStreaming: true,
            signal: abortController.signal,
            scopeId,
        };
        try {
            const invoke = async () => {
                const handler = descriptor.handler;
                await handler(controller, decodedPayload, responseStream, request.request_id, context);
            };
            await this.runWithMiddleware(context, request, invoke);
            await sendChain;
            // Finite streams that finish without sending an explicit `isLast: true` chunk
            // (for example, a 0-item stream) must still emit a clean terminal completion frame
            // so the client resolves `onComplete` instead of hanging until idle timeout.
            if (!completedWithTerminalResponse && !persistent && !isTerminated) {
                isTerminated = true;
                completedWithTerminalResponse = true;
                await postMessage({
                    type: "grpc_response",
                    grpc_response: {
                        request_id: request.request_id,
                        is_streaming: false,
                    },
                });
                this.registry.completeRequest(request.request_id);
                this.notifyDrainWaiters();
            }
        }
        catch (error) {
            await sendChain;
            if (isTerminated) {
                return;
            }
            abortedOrFailed = true;
            isTerminated = true;
            const rpcError = toRpcError(error, RpcErrorCode.INTERNAL);
            getDomainLogger().warn(`ProtoBus streaming error (${request.service}.${request.method}):`, rpcError);
            await this.sendError(postMessage, request.request_id, rpcError);
            this.registry.cancelRequest(request.request_id, rpcError);
            this.notifyDrainWaiters();
        }
    }
    runWithMiddleware(context, request, target) {
        if (this.middlewares.length === 0) {
            return target();
        }
        let index = -1;
        const dispatch = (i) => {
            if (i <= index) {
                return Promise.reject(new Error("RPC middleware called next() more than once"));
            }
            index = i;
            const middleware = this.middlewares[i];
            if (!middleware) {
                return target();
            }
            return middleware(context, request, () => dispatch(i + 1));
        };
        return dispatch(0);
    }
    resolveDescriptor(serviceName, methodName) {
        if (!Object.hasOwn(this.serviceHandlers, serviceName)) {
            throw new RpcError(RpcErrorCode.UNIMPLEMENTED, `Unknown service: ${serviceName}`);
        }
        const service = this.serviceHandlers[serviceName];
        const descriptor = service && Object.hasOwn(service, methodName) ? service[methodName] : undefined;
        if (!descriptor) {
            throw new RpcError(RpcErrorCode.UNIMPLEMENTED, `Unknown rpc: ${serviceName}.${methodName}`);
        }
        return descriptor;
    }
    async sendError(postMessage, requestId, error) {
        try {
            await postMessage({
                type: "grpc_response",
                grpc_response: {
                    error: error.message,
                    error_code: error.code,
                    error_details: error.details,
                    request_id: requestId,
                    is_streaming: false,
                },
            });
        }
        catch (postError) {
            getDomainLogger().warn(`Failed to deliver RPC error for ${requestId}:`, postError);
        }
    }
    safeRecordRequest(request) {
        try {
            this.recorder.recordRequest(request);
        }
        catch (error) {
            getDomainLogger().warn("Failed to record RPC request:", error);
        }
    }
    withRecording(postMessage) {
        return async (message) => {
            if (message.type === "grpc_response") {
                try {
                    this.recorder.recordResponse(message.grpc_response.request_id, message.grpc_response);
                }
                catch (error) {
                    getDomainLogger().warn("Failed to record RPC response:", error);
                }
            }
            return postMessage(message);
        };
    }
}
//# sourceMappingURL=handler.js.map