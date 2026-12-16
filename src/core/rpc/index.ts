/** [LAYER: CORE] */
import { serviceHandlers } from "@generated/protobus/services"
import { RpcHandler } from "./handler"
import { RpcRequestRegistry } from "@plumbing/rpc-request-registry"

let defaultRegistry: RpcRequestRegistry | null = null
let defaultRpcHandler: RpcHandler | null = null

function ensureDefaultRuntime(): { registry: RpcRequestRegistry; handler: RpcHandler } {
	if (!defaultRegistry || !defaultRpcHandler) {
		defaultRegistry = new RpcRequestRegistry()
		defaultRpcHandler = new RpcHandler({
			serviceHandlers,
			registry: defaultRegistry,
		})
	}
	defaultRegistry.startStalePurge()
	return { registry: defaultRegistry, handler: defaultRpcHandler }
}

export function getDefaultRpcHandler(): RpcHandler {
	return ensureDefaultRuntime().handler
}

export function getDefaultRequestRegistry(): RpcRequestRegistry {
	return ensureDefaultRuntime().registry
}

/**
 * Gracefully drains and resets the default RPC runtime so subsequent
 * extension activations in the same process start with a fresh, non-drained handler.
 */
export async function disposeDefaultRpcRuntime(drainTimeoutMs = 2000): Promise<void> {
	const handler = defaultRpcHandler
	defaultRpcHandler = null
	defaultRegistry = null
	if (handler) {
		await handler.drain(drainTimeoutMs)
	}
}

export * from "./abort"
export * from "./handler"
export * from "./middleware"
export * from "./recorder"
export * from "@plumbing/rpc-request-registry"
export * from "./subscription"
export * from "./types"
