// [LAYER: UI]
import { disposeDefaultRpcRuntime } from "@core/rpc/index"
import { WebviewProvider } from "@core/webview/WebviewProvider"
import type { IWebviewProvider } from "@domain/interfaces/index"
import { HostProvider } from "@infrastructure/hosts/host-provider"
import { Logger } from "@infrastructure/logger"

/**
 * Platform-agnostic initialization shared across all hosts (VS Code, CLI, standalone).
 * Must be called after `HostProvider.initialize(...)`.
 */
export async function initialize(): Promise<IWebviewProvider> {
	Logger.subscribe((msg) => {
		HostProvider.get().logToChannel(msg)
	})

	const webview = HostProvider.get().createWebviewProvider()
	Logger.info("[Framework] Backend initialized")
	return webview
}

/**
 * Platform-agnostic shutdown cleanup.
 */
export async function tearDown(): Promise<void> {
	await disposeDefaultRpcRuntime()
	await WebviewProvider.disposeAllInstances()
	Logger.clearSubscribers()
	Logger.clearSecrets()
}
