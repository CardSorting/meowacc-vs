// [LAYER: INFRASTRUCTURE]
import type { HostBridgeClientProvider } from "@domain/host-provider-types"
import { type IHostProvider, type IWebviewProvider, registerDomainHostProvider } from "@domain/interfaces/index"

type WebviewProviderCreator = () => IWebviewProvider
type LogToChannel = (message: string) => void

interface HostProviderConfig {
	createWebviewProvider: WebviewProviderCreator
	hostBridge: HostBridgeClientProvider
	logToChannel: LogToChannel
	extensionFsPath: string
	globalStorageFsPath: string
}

/**
 * Dependency-injection singleton isolating platform-specific host capabilities
 * (VS Code APIs, webview creation, filesystem paths) from platform-agnostic core code.
 *
 * Usage:
 * - At activation: `HostProvider.initialize({ ... })`
 * - In core code:  `HostProvider.window.showMessage(...)`, `HostProvider.workspace.getWorkspacePaths({})`
 * - In unit tests: `HostProvider.reset()` + `HostProvider.initialize(mockConfig)`
 */
export class HostProvider implements IHostProvider {
	private static instance: HostProvider | null = null

	public readonly createWebviewProvider: WebviewProviderCreator
	public readonly hostBridge: HostBridgeClientProvider
	public readonly logToChannel: LogToChannel
	public readonly extensionFsPath: string
	public readonly globalStorageFsPath: string

	private constructor(config: HostProviderConfig) {
		this.createWebviewProvider = config.createWebviewProvider
		this.hostBridge = config.hostBridge
		this.logToChannel = config.logToChannel
		this.extensionFsPath = config.extensionFsPath
		this.globalStorageFsPath = config.globalStorageFsPath
	}

	public static initialize(config: HostProviderConfig): HostProvider {
		if (HostProvider.instance) {
			throw new Error("HostProvider has already been initialized. Call HostProvider.reset() first if reinitializing.")
		}
		HostProvider.instance = new HostProvider(config)
		registerDomainHostProvider(HostProvider.instance)
		return HostProvider.instance
	}

	public static get(): HostProvider {
		if (!HostProvider.instance) {
			throw new Error("HostProvider is not initialized. Call HostProvider.initialize() first.")
		}
		return HostProvider.instance
	}

	public static isInitialized(): boolean {
		return HostProvider.instance !== null
	}

	public static reset(): void {
		HostProvider.instance = null
		registerDomainHostProvider(null)
	}

	public static get workspace() {
		return HostProvider.get().hostBridge.workspaceClient
	}

	public static get env() {
		return HostProvider.get().hostBridge.envClient
	}

	public static get window() {
		return HostProvider.get().hostBridge.windowClient
	}
}
