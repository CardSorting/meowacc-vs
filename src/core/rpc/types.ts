// [LAYER: CORE]
import type { RpcRequest } from "@domain/messages"
import type { RpcContext, StreamingResponseHandler, WireEncoding } from "@domain/rpc-types"

export type UnaryMethodHandler<TRequest = any, TResponse = any, TController = any> = (
	controller: TController,
	request: TRequest,
	context?: RpcContext,
) => Promise<TResponse>

export type StreamingMethodHandler<TRequest = any, TResponse = any, TController = any> = (
	controller: TController,
	request: TRequest,
	responseStream: StreamingResponseHandler<TResponse>,
	requestId?: string,
	context?: RpcContext,
) => Promise<void>

/**
 * Schema-bound RPC method descriptor generated from `.proto` definitions.
 * Carries streaming metadata and protobuf request/response codecs so the transport
 * enforces unary/streaming symmetry and hydrates/validates payloads automatically.
 */
export interface RpcMethodDescriptor<TRequest = any, TResponse = any, TController = any> {
	readonly isStreaming: boolean
	readonly decodeRequest: (raw: unknown, encoding: WireEncoding) => TRequest
	readonly encodeResponse: (response: TResponse, encoding: WireEncoding) => unknown
	readonly handler:
		| UnaryMethodHandler<TRequest, TResponse, TController>
		| StreamingMethodHandler<TRequest, TResponse, TController>
}

export type ServiceDescriptorMap<TController = any> = Record<
	string,
	Record<string, RpcMethodDescriptor<any, any, TController>>
>

/**
 * Composable middleware wrapping RPC request execution (logging, metrics, auth, recording, etc.).
 */
export type RpcMiddleware = (
	context: RpcContext,
	request: RpcRequest,
	next: () => Promise<void>,
) => Promise<void>
