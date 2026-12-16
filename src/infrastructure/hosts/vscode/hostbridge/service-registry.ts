// [LAYER: INFRASTRUCTURE]
import type { IHostServiceRegistry } from "@domain/interfaces/index"
import type { StreamingResponseHandler } from "@domain/rpc-types"
import { RpcError, RpcErrorCode } from "@plumbing/errors"

export type HostUnaryHandler<TRequest = any, TResponse = any> = (message: TRequest) => Promise<TResponse>

export type HostStreamingHandler<TRequest = any, TResponse = any> = (
	message: TRequest,
	responseStream: StreamingResponseHandler<TResponse>,
	requestId?: string,
	signal?: AbortSignal,
) => Promise<void>

export interface HostMethodMetadata {
	isStreaming: boolean
}

/**
 * Per-service method registry for HostBridge handlers (WindowService, WorkspaceService, EnvService, ...).
 */
export class HostServiceRegistry implements IHostServiceRegistry {
	private readonly unaryHandlers = new Map<string, HostUnaryHandler>()
	private readonly streamingHandlers = new Map<string, HostStreamingHandler>()
	private readonly metadata = new Map<string, HostMethodMetadata>()

	constructor(private readonly serviceName: string) {}

	public registerMethod(
		methodName: string,
		handler: HostUnaryHandler | HostStreamingHandler,
		meta: HostMethodMetadata = { isStreaming: false },
	): void {
		if (meta.isStreaming) {
			this.streamingHandlers.set(methodName, handler as HostStreamingHandler)
		} else {
			this.unaryHandlers.set(methodName, handler as HostUnaryHandler)
		}
		this.metadata.set(methodName, meta)
	}

	public isStreamingMethod(methodName: string): boolean {
		return this.metadata.get(methodName)?.isStreaming ?? false
	}

	public handleRequest = async (methodName: string, message: unknown): Promise<unknown> => {
		const handler = this.unaryHandlers.get(methodName)
		if (!handler) {
			if (this.isStreamingMethod(methodName)) {
				throw new RpcError(
					RpcErrorCode.INVALID_ARGUMENT,
					`Host method ${this.serviceName}.${methodName} is streaming and requires handleStreamingRequest`,
				)
			}
			throw new RpcError(RpcErrorCode.UNIMPLEMENTED, `Unknown host method: ${this.serviceName}.${methodName}`)
		}
		return handler(message)
	}

	public handleStreamingRequest = async (
		methodName: string,
		message: unknown,
		responseStream: StreamingResponseHandler<any>,
		requestId?: string,
		signal?: AbortSignal,
	): Promise<void> => {
		const handler = this.streamingHandlers.get(methodName)
		if (!handler) {
			if (this.unaryHandlers.has(methodName)) {
				throw new RpcError(
					RpcErrorCode.INVALID_ARGUMENT,
					`Host method ${this.serviceName}.${methodName} is unary and requires handleRequest`,
				)
			}
			throw new RpcError(
				RpcErrorCode.UNIMPLEMENTED,
				`Unknown host streaming method: ${this.serviceName}.${methodName}`,
			)
		}
		await handler(message, responseStream, requestId, signal)
	}
}

export function createHostServiceRegistry(serviceName: string) {
	const registry = new HostServiceRegistry(serviceName)
	return {
		registerMethod: registry.registerMethod.bind(registry),
		handleRequest: registry.handleRequest,
		handleStreamingRequest: registry.handleStreamingRequest,
		isStreamingMethod: registry.isStreamingMethod.bind(registry),
	}
}
