/** [LAYER: INFRASTRUCTURE] */
import { randomUUID } from "node:crypto";
/**
 * Dynamically creates a strongly-typed HostBridge client proxy from a `ts-proto` ServiceDefinition.
 */
export function createHostRpcClient(service, rpcHandler) {
    const client = {};
    for (const method of Object.values(service.methods)) {
        const methodKey = method.name.charAt(0).toLowerCase() + method.name.slice(1);
        if (method.responseStream) {
            client[methodKey] = (request, callbacks) => {
                const requestId = randomUUID();
                return rpcHandler.handleStreaming(service.fullName, methodKey, request, requestId, callbacks);
            };
        }
        else {
            client[methodKey] = async (request) => {
                return rpcHandler.handleUnary(service.fullName, methodKey, request);
            };
        }
    }
    return client;
}
//# sourceMappingURL=host-rpc-client-base.js.map