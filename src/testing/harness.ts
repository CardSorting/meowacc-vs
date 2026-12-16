// [LAYER: UI]
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { ProtoBusClient, RpcClientSession, type RpcClientTransport } from "@ui/client/rpc-client-base"
import { Controller } from "@core/controller/index"
import {
	InMemoryRpcRecorder,
	RpcHandler,
	RpcMetrics,
	type RpcMiddleware,
	type ServiceDescriptorMap,
	createMetricsMiddleware,
} from "@core/rpc/index"
import { RpcRequestRegistry } from "@plumbing/rpc-request-registry"
import type { WireEncoding } from "@domain/rpc-types"
import type { IHeav3nsRuntimeClient } from "@domain/runtime-types"
import { serviceHandlers as defaultServiceHandlers } from "@generated/protobus/services"
import { HostProvider } from "@infrastructure/hosts/host-provider"
import "@infrastructure/security"
import type { HostBridgeClientProvider } from "@domain/host-provider-types"
import type { ExtensionMessage, WebviewMessage } from "@domain/messages"
import { type StorageContext, createStorageContext } from "@infrastructure/storage/storage-context"

export interface MockHostBridgeOverrides {
	workspaceClient?: Partial<HostBridgeClientProvider["workspaceClient"]>
	windowClient?: Partial<HostBridgeClientProvider["windowClient"]>
	envClient?: Partial<HostBridgeClientProvider["envClient"]>
}

export function createMockHostBridge(overrides: MockHostBridgeOverrides = {}): HostBridgeClientProvider {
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
	}
}

export interface TestRpcHarnessOptions {
	encoding?: WireEncoding
	serviceHandlers?: ServiceDescriptorMap
	hostBridge?: MockHostBridgeOverrides
	middlewares?: RpcMiddleware[]
	maxConcurrentRequests?: number
	unaryTimeoutMs?: number
	streamIdleTimeoutMs?: number
	runtime?: IHeav3nsRuntimeClient | null
}

export interface TestRpcHarness {
	readonly tempDir: string
	readonly storage: StorageContext
	readonly controller: Controller
	readonly registry: RpcRequestRegistry
	readonly recorder: InMemoryRpcRecorder
	readonly metrics: RpcMetrics
	readonly rpcHandler: RpcHandler
	readonly transport: RpcClientTransport
	readonly session: RpcClientSession
	readonly getTransportListenerSubscriptions: () => number
	dispose(): Promise<void>
}

/**
 * Reusable zero-boilerplate full-stack test harness wiring:
 * Generated Webview Client -> ProtoBusClient -> In-Memory Bridge -> RpcHandler
 * -> Controller -> Mock HostBridge & Isolated Temp FileStorage.
 */
export function createTestRpcHarness(options: TestRpcHarnessOptions = {}): TestRpcHarness {
	const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rpc-framework-harness-"))
	const encoding = options.encoding ?? "none"
	const storage = createStorageContext({ baseDir: tempDir, workspacePath: "/workspace/demo" })
	const registry = new RpcRequestRegistry()
	const recorder = new InMemoryRpcRecorder()
	const metrics = new RpcMetrics()

	const controller = new Controller({ storage, requestRegistry: registry, runtime: options.runtime })
	const rpcHandler = new RpcHandler({
		serviceHandlers: options.serviceHandlers ?? defaultServiceHandlers,
		registry,
		recorder,
		encoding,
		maxConcurrentRequests: options.maxConcurrentRequests,
		middlewares: [createMetricsMiddleware(metrics), ...(options.middlewares ?? [])],
	})

	HostProvider.reset()
	HostProvider.initialize({
		createWebviewProvider: () => {
			throw new Error("WebviewProvider is not instantiated in headless test harness")
		},
		logToChannel: () => {},
		extensionFsPath: tempDir,
		globalStorageFsPath: tempDir,
		hostBridge: createMockHostBridge(options.hostBridge),
	})

	let listenerSubscriptions = 0
	const listeners = new Set<(msg: ExtensionMessage) => void>()
	const postToClient = async (msg: ExtensionMessage) => {
		for (const listener of listeners) {
			listener(msg)
		}
		return true
	}

	const transport: RpcClientTransport = {
		encoding,
		postMessage: (msg: WebviewMessage) => {
			if (msg.type === "grpc_request") {
				void rpcHandler.handleRequest(controller, postToClient, msg.grpc_request)
			} else if (msg.type === "grpc_request_cancel") {
				void rpcHandler.handleCancel(postToClient, msg.grpc_request_cancel)
			}
		},
		onMessage: (listener) => {
			listenerSubscriptions++
			listeners.add(listener)
			return () => {
				listeners.delete(listener)
			}
		},
	}

	const clientOptions = {
		unaryTimeoutMs: options.unaryTimeoutMs ?? 5000,
		streamIdleTimeoutMs: options.streamIdleTimeoutMs ?? 5000,
	}
	const session = new RpcClientSession(transport, clientOptions)
	ProtoBusClient.configure(transport, clientOptions)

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
			session.dispose()
			ProtoBusClient.resetConfiguration()
			await controller.dispose()
			rpcHandler.dispose()
			HostProvider.reset()
			fs.rmSync(tempDir, { recursive: true, force: true })
		},
	}
}
