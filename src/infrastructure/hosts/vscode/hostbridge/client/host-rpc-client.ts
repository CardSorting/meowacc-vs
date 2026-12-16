/** [LAYER: INFRASTRUCTURE] */
import { hostServiceHandlers } from "@generated/hostbridge/service-config"
import type { HostBridgeClientProvider } from "@domain/host-provider-types"
import { HostBridgeRpcHandler } from "@infrastructure/hosts/vscode/hostbridge/handler"
import * as hostProto from "@shared/proto/index.host"
import { createHostRpcClient } from "./host-rpc-client-base"

const defaultHostBridgeHandler = new HostBridgeRpcHandler(hostServiceHandlers)

export function getHostBridgeRpcHandler(): HostBridgeRpcHandler {
	return defaultHostBridgeHandler
}

export const vscodeHostBridgeClient: HostBridgeClientProvider = {
	workspaceClient: createHostRpcClient(hostProto.WorkspaceServiceDefinition, defaultHostBridgeHandler),
	envClient: createHostRpcClient(hostProto.EnvServiceDefinition, defaultHostBridgeHandler),
	windowClient: createHostRpcClient(hostProto.WindowServiceDefinition, defaultHostBridgeHandler),
}
