import { RpcError, RpcErrorCode } from "@plumbing/errors";
/**
 * Per-service method registry for HostBridge handlers (WindowService, WorkspaceService, EnvService, ...).
 */
export class HostServiceRegistry {
    serviceName;
    unaryHandlers = new Map();
    streamingHandlers = new Map();
    metadata = new Map();
    constructor(serviceName) {
        this.serviceName = serviceName;
    }
    registerMethod(methodName, handler, meta = { isStreaming: false }) {
        if (meta.isStreaming) {
            this.streamingHandlers.set(methodName, handler);
        }
        else {
            this.unaryHandlers.set(methodName, handler);
        }
        this.metadata.set(methodName, meta);
    }
    isStreamingMethod(methodName) {
        return this.metadata.get(methodName)?.isStreaming ?? false;
    }
    handleRequest = async (methodName, message) => {
        const handler = this.unaryHandlers.get(methodName);
        if (!handler) {
            if (this.isStreamingMethod(methodName)) {
                throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Host method ${this.serviceName}.${methodName} is streaming and requires handleStreamingRequest`);
            }
            throw new RpcError(RpcErrorCode.UNIMPLEMENTED, `Unknown host method: ${this.serviceName}.${methodName}`);
        }
        return handler(message);
    };
    handleStreamingRequest = async (methodName, message, responseStream, requestId, signal) => {
        const handler = this.streamingHandlers.get(methodName);
        if (!handler) {
            if (this.unaryHandlers.has(methodName)) {
                throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Host method ${this.serviceName}.${methodName} is unary and requires handleRequest`);
            }
            throw new RpcError(RpcErrorCode.UNIMPLEMENTED, `Unknown host streaming method: ${this.serviceName}.${methodName}`);
        }
        await handler(message, responseStream, requestId, signal);
    };
}
export function createHostServiceRegistry(serviceName) {
    const registry = new HostServiceRegistry(serviceName);
    return {
        registerMethod: registry.registerMethod.bind(registry),
        handleRequest: registry.handleRequest,
        handleStreamingRequest: registry.handleStreamingRequest,
        isStreamingMethod: registry.isStreamingMethod.bind(registry),
    };
}
//# sourceMappingURL=service-registry.js.map