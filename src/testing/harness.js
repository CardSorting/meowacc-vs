// [LAYER: UI]
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { ProtoBusClient, RpcClientSession } from "@ui/client/rpc-client-base";
import { Controller } from "@core/controller/index";
import { InMemoryRpcRecorder, RpcHandler, RpcMetrics, createMetricsMiddleware, } from "@core/rpc/index";
import { RpcRequestRegistry } from "@plumbing/rpc-request-registry";
import { serviceHandlers as defaultServiceHandlers } from "@generated/protobus/services";
import { HostProvider } from "@infrastructure/hosts/host-provider";
import "@infrastructure/security";
import { createStorageContext } from "@infrastructure/storage/storage-context";
export function createMockHostBridge(overrides = {}) {
    return {
        workspaceClient: {
            getWorkspacePaths: async () => ({ paths: ["/workspace/demo"] }),
            saveOpenDocumentIfDirty: async () => ({ wasSaved: false }),
            openFolder: async () => ({ success: true }),
            openSidebarPanel: async () => ({}),
            ...overrides.workspaceClient,
        },
        windowClient: {
            showMessage: async () => ({ selectedOption: undefined }),
            showInputBox: async () => ({ response: undefined }),
            showOpenDialog: async () => ({ paths: [] }),
            showSaveDialog: async () => ({ selectedPath: undefined }),
            openFile: async () => ({}),
            openDiff: async () => ({}),
            getActiveEditor: async () => ({ filePath: "/workspace/demo/src/index.ts" }),
            getOpenTabs: async () => ({ paths: ["/workspace/demo/src/index.ts"] }),
            ...overrides.windowClient,
        },
        envClient: {
            clipboardReadText: async () => ({ value: "" }),
            clipboardWriteText: async () => ({}),
            getHostVersion: async () => ({
                platform: "VS Code Test",
                version: "1.95.0",
                hostType: "Test",
                extensionVersion: "0.1.0",
            }),
            debugLog: async () => ({}),
            openExternal: async () => ({}),
            ...overrides.envClient,
        },
    };
}
/**
 * Reusable zero-boilerplate full-stack test harness wiring:
 * Generated Webview Client -> ProtoBusClient -> In-Memory Bridge -> RpcHandler
 * -> Controller -> Mock HostBridge & Isolated Temp FileStorage.
 */
export function createTestRpcHarness(options = {}) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rpc-framework-harness-"));
    const encoding = options.encoding ?? "none";
    const storage = createStorageContext({ baseDir: tempDir, workspacePath: "/workspace/demo" });
    const registry = new RpcRequestRegistry();
    const recorder = new InMemoryRpcRecorder();
    const metrics = new RpcMetrics();
    const controller = new Controller({ storage, requestRegistry: registry, runtime: options.runtime });
    const rpcHandler = new RpcHandler({
        serviceHandlers: options.serviceHandlers ?? defaultServiceHandlers,
        registry,
        recorder,
        encoding,
        maxConcurrentRequests: options.maxConcurrentRequests,
        middlewares: [createMetricsMiddleware(metrics), ...(options.middlewares ?? [])],
    });
    HostProvider.reset();
    HostProvider.initialize({
        createWebviewProvider: () => {
            throw new Error("WebviewProvider is not instantiated in headless test harness");
        },
        logToChannel: () => { },
        extensionFsPath: tempDir,
        globalStorageFsPath: tempDir,
        hostBridge: createMockHostBridge(options.hostBridge),
    });
    let listenerSubscriptions = 0;
    const listeners = new Set();
    const postToClient = async (msg) => {
        for (const listener of listeners) {
            listener(msg);
        }
        return true;
    };
    const transport = {
        encoding,
        postMessage: (msg) => {
            if (msg.type === "grpc_request") {
                void rpcHandler.handleRequest(controller, postToClient, msg.grpc_request);
            }
            else if (msg.type === "grpc_request_cancel") {
                void rpcHandler.handleCancel(postToClient, msg.grpc_request_cancel);
            }
        },
        onMessage: (listener) => {
            listenerSubscriptions++;
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
    const clientOptions = {
        unaryTimeoutMs: options.unaryTimeoutMs ?? 5000,
        streamIdleTimeoutMs: options.streamIdleTimeoutMs ?? 5000,
    };
    const session = new RpcClientSession(transport, clientOptions);
    ProtoBusClient.configure(transport, clientOptions);
    return {
        tempDir,
        storage,
        controller,
        registry,
        recorder,
        metrics,
        rpcHandler,
        transport,
        session,
        getTransportListenerSubscriptions: () => listenerSubscriptions,
        async dispose() {
            session.dispose();
            ProtoBusClient.resetConfiguration();
            await controller.dispose();
            rpcHandler.dispose();
            HostProvider.reset();
            fs.rmSync(tempDir, { recursive: true, force: true });
        },
    };
}
//# sourceMappingURL=harness.js.map