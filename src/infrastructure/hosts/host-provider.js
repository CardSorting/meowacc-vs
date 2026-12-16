import { registerDomainHostProvider } from "@domain/interfaces/index";
/**
 * Dependency-injection singleton isolating platform-specific host capabilities
 * (VS Code APIs, webview creation, filesystem paths) from platform-agnostic core code.
 *
 * Usage:
 * - At activation: `HostProvider.initialize({ ... })`
 * - In core code:  `HostProvider.window.showMessage(...)`, `HostProvider.workspace.getWorkspacePaths({})`
 * - In unit tests: `HostProvider.reset()` + `HostProvider.initialize(mockConfig)`
 */
export class HostProvider {
    static instance = null;
    createWebviewProvider;
    hostBridge;
    logToChannel;
    extensionFsPath;
    globalStorageFsPath;
    constructor(config) {
        this.createWebviewProvider = config.createWebviewProvider;
        this.hostBridge = config.hostBridge;
        this.logToChannel = config.logToChannel;
        this.extensionFsPath = config.extensionFsPath;
        this.globalStorageFsPath = config.globalStorageFsPath;
    }
    static initialize(config) {
        if (HostProvider.instance) {
            throw new Error("HostProvider has already been initialized. Call HostProvider.reset() first if reinitializing.");
        }
        HostProvider.instance = new HostProvider(config);
        registerDomainHostProvider(HostProvider.instance);
        return HostProvider.instance;
    }
    static get() {
        if (!HostProvider.instance) {
            throw new Error("HostProvider is not initialized. Call HostProvider.initialize() first.");
        }
        return HostProvider.instance;
    }
    static isInitialized() {
        return HostProvider.instance !== null;
    }
    static reset() {
        HostProvider.instance = null;
        registerDomainHostProvider(null);
    }
    static get workspace() {
        return HostProvider.get().hostBridge.workspaceClient;
    }
    static get env() {
        return HostProvider.get().hostBridge.envClient;
    }
    static get window() {
        return HostProvider.get().hostBridge.windowClient;
    }
}
//# sourceMappingURL=host-provider.js.map