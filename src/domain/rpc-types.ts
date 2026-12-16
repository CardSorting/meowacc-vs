// [LAYER: DOMAIN]
import type { ExtensionMessage, RpcRequest, RpcResponse } from "@domain/messages"

/**
 * Pure domain type contracts for ProtoBus and HostBridge RPC layers.
 * Zero I/O and zero dependencies on `CORE` or `INFRASTRUCTURE`.
 */

export type WireEncoding = "none" | "json"

export interface RpcContext {
	readonly requestId: string
	readonly service: string
	readonly method: string
	readonly isStreaming: boolean
	/** Cooperative cancellation signal aborted on client cancel, timeout, or host disposal. */
	readonly signal: AbortSignal
	/** Epoch timestamp (ms) after which a unary call will fail with DEADLINE_EXCEEDED. */
	readonly deadlineMs?: number
	/** Optional lifecycle scope identifier (e.g. a webview view instance ID). */
	readonly scopeId?: string
}

export type StreamingResponseHandler<TResponse = unknown> = (
	response: TResponse,
	isLast?: boolean,
	sequenceNumber?: number,
) => Promise<void>

export type PostMessageToWebview = (
	message: ExtensionMessage,
) => Promise<boolean | undefined> | Thenable<boolean | undefined>

export interface IRpcRecorder {
	recordRequest(request: RpcRequest): void
	recordResponse(requestId: string, response: RpcResponse): void
}
