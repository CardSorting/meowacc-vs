/** [LAYER: DOMAIN] */
import type {
	EnvServiceClientInterface,
	WindowServiceClientInterface,
	WorkspaceServiceClientInterface,
} from "@generated/hostbridge/client-types"

/**
 * Aggregated HostBridge client contract implemented by every host platform
 * (VS Code extension, headless CLI, test mock, JetBrains, etc.).
 */
export interface HostBridgeClientProvider {
	workspaceClient: WorkspaceServiceClientInterface
	envClient: EnvServiceClientInterface
	windowClient: WindowServiceClientInterface
}

/**
 * Callbacks for server-streaming HostBridge RPCs.
 */
export interface StreamingCallbacks<T = unknown> {
	onResponse: (response: T) => void
	onError?: (error: Error) => void
	onComplete?: () => void
}
