import { RpcRequestRegistry } from "@plumbing/rpc-request-registry";
import { Logger } from "@infrastructure/logger";
import { RpcError, RpcErrorCode, toRpcError } from "@plumbing/errors";
import { isSubscriptionMethod } from "@plumbing/protobus";
/**
 * In-process HostBridge RPC dispatcher.
 * Routes typed `host.*` service calls to the registered IDE implementation
 * with structured errors, optional unary deadlines, sync-throw isolation, and AbortSignal cancellation.
 */
export class HostBridgeRpcHandler {
    serviceHandlers;
    registry = new RpcRequestRegistry();
    constructor(serviceHandlers) {
        this.serviceHandlers = serviceHandlers;
    }
    async handleUnary(service, method, request, options) {
        const config = this.getServiceConfig(service);
        const call = Promise.resolve().then(() => config.requestHandler(method, request));
        if (!options?.timeoutMs) {
            return (await call);
        }
        let timer;
        const deadline = new Promise((_resolve, reject) => {
            timer = setTimeout(() => {
                reject(new RpcError(RpcErrorCode.DEADLINE_EXCEEDED, `HostBridge call ${service}.${method} exceeded ${options.timeoutMs}ms deadline`));
            }, options.timeoutMs);
            timer.unref?.();
        });
        // Suppress unhandled rejection if deadline wins the race and `call` later rejects.
        call.catch((postDeadlineError) => {
            Logger.debug(`Suppressed post-deadline HostBridge error for ${service}.${method}:`, postDeadlineError);
        });
        try {
            return (await Promise.race([call, deadline]));
        }
        finally {
            if (timer) {
                clearTimeout(timer);
            }
        }
    }
    handleStreaming(service, method, request, requestId, callbacks) {
        let terminated = false;
        let completionCalled = false;
        const notifyComplete = () => {
            if (!completionCalled) {
                completionCalled = true;
                callbacks.onComplete?.();
            }
        };
        const responseStream = async (response, isLast = false) => {
            if (terminated) {
                return;
            }
            try {
                callbacks.onResponse(response);
                if (isLast) {
                    terminated = true;
                    notifyComplete();
                    this.registry.completeRequest(requestId);
                }
            }
            catch (error) {
                terminated = true;
                callbacks.onError?.(toRpcError(error, RpcErrorCode.INTERNAL));
                this.registry.cancelRequest(requestId);
            }
        };
        const persistent = isSubscriptionMethod(method);
        const abortController = this.registry.registerRequest(requestId, () => {
            terminated = true;
            notifyComplete();
        }, { type: "host_streaming_request", service, method }, responseStream, { persistent, allowChain: false });
        // Defer via Promise.resolve().then(...) so even synchronous throws in unknown-service
        // lookup or handler setup route cleanly to callbacks.onError instead of escaping synchronously.
        Promise.resolve()
            .then(() => {
            const config = this.getServiceConfig(service);
            return config.streamingHandler(method, request, responseStream, requestId, abortController.signal);
        })
            .then(() => {
            if (!terminated && !persistent) {
                terminated = true;
                notifyComplete();
                this.registry.completeRequest(requestId);
            }
        })
            .catch((error) => {
            if (terminated) {
                return;
            }
            terminated = true;
            const rpcError = toRpcError(error, RpcErrorCode.INTERNAL);
            Logger.warn(`HostBridge streaming error (${service}.${method}):`, rpcError);
            callbacks.onError?.(rpcError);
            this.registry.cancelRequest(requestId);
        });
        return () => {
            this.cancelRequest(requestId);
        };
    }
    cancelRequest(requestId) {
        return this.registry.cancelRequest(requestId);
    }
    getRegistry() {
        return this.registry;
    }
    dispose() {
        this.registry.dispose();
    }
    getServiceConfig(serviceName) {
        const config = Object.hasOwn(this.serviceHandlers, serviceName)
            ? this.serviceHandlers[serviceName]
            : undefined;
        if (!config) {
            throw new RpcError(RpcErrorCode.UNIMPLEMENTED, `Unknown host service: ${serviceName}`);
        }
        return config;
    }
}
//# sourceMappingURL=handler.js.map