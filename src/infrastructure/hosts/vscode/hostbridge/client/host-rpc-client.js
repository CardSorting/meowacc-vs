/** [LAYER: INFRASTRUCTURE] */
import { hostServiceHandlers } from "@generated/hostbridge/service-config";
import { HostBridgeRpcHandler } from "@infrastructure/hosts/vscode/hostbridge/handler";
import * as hostProto from "@shared/proto/index.host";
import { createHostRpcClient } from "./host-rpc-client-base";
const defaultHostBridgeHandler = new HostBridgeRpcHandler(hostServiceHandlers);
export function getHostBridgeRpcHandler() {
    return defaultHostBridgeHandler;
}
export const vscodeHostBridgeClient = {
    workspaceClient: createHostRpcClient(hostProto.WorkspaceServiceDefinition, defaultHostBridgeHandler),
    envClient: createHostRpcClient(hostProto.EnvServiceDefinition, defaultHostBridgeHandler),
    windowClient: createHostRpcClient(hostProto.WindowServiceDefinition, defaultHostBridgeHandler),
};
//# sourceMappingURL=host-rpc-client.js.map