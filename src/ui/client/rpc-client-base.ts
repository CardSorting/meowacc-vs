/** [LAYER: UI] */
import { RpcError, RpcErrorCode, fromWireError, toRpcError } from "@plumbing/errors"
import { type RpcResponse } from "@domain/messages"
import { isSubscriptionMethod } from "@plumbing/protobus"
import {
	type CallOptions as BaseCallOptions,
	clampTimeoutMs,
	createVscodeTransport,
	defaultRequestId,
	type RpcClientOptions,
	type RpcClientTransport,
	type StreamCallbacks,
	type StreamCallOptions as BaseStreamCallOptions,
	unrefTimer,
} from "./rpc-client-transport"

export type CallOptions = BaseCallOptions<RpcClientSession>
export type StreamCallOptions = BaseStreamCallOptions<RpcClientSession>
export type { RpcClientTransport, StreamCallbacks }

interface ActiveClientRequest {
	onMessage: (response: RpcResponse) => void
	cancel: () => void
}

const DEFAULT_UNARY_TIMEOUT_MS = 60_000
const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 10 * 60_000
const DEFAULT_MAX_BUFFER_SIZE = 1024

/**
 * Self-contained, multiplexed RPC client session bound to a specific `RpcClientTransport`.
 * Supports multiple independent concurrent sessions (e.g. parallel tests or multi-transport apps)
 * with O(1) request_id demuxing, structured RpcError reconstruction, and bounded AsyncIterable streams.
 */
export class RpcClientSession {
	private transportUnsubscribe: (() => void) | null = null
	private readonly activeRequests = new Map<string, ActiveClientRequest>()
	private readonly options: Required<RpcClientOptions>

	constructor(
		private readonly transport: RpcClientTransport,
		options?: RpcClientOptions,
	) {
		this.options = {
			unaryTimeoutMs: options?.unaryTimeoutMs ?? DEFAULT_UNARY_TIMEOUT_MS,
			streamIdleTimeoutMs: options?.streamIdleTimeoutMs ?? DEFAULT_STREAM_IDLE_TIMEOUT_MS,
			generateRequestId: options?.generateRequestId ?? defaultRequestId,
		}
	}

	public getActiveRequestCount(): number {
		return this.activeRequests.size
	}

	public cancelAll(): void {
		for (const entry of Array.from(this.activeRequests.values())) {
			entry.cancel()
		}
		this.activeRequests.clear()
		this.detachTransportListener()
	}

	public dispose(): void {
		this.cancelAll()
	}

	private ensureTransportListener(): void {
		if (this.transportUnsubscribe) {
			return
		}
		this.transportUnsubscribe = this.transport.onMessage((message) => {
			if (message.type !== "grpc_response" || !message.grpc_response?.request_id) {
				return
			}
			const active = this.activeRequests.get(message.grpc_response.request_id)
			if (active) {
				active.onMessage(message.grpc_response)
			}
		})
	}

	private detachTransportListener(): void {
		if (this.transportUnsubscribe) {
			this.transportUnsubscribe()
			this.transportUnsubscribe = null
		}
	}

	private nextUniqueRequestId(): string {
		let requestId = this.options.generateRequestId()
		while (this.activeRequests.has(requestId)) {
			requestId = `${requestId}-${Math.random().toString(36).slice(2, 7)}`
		}
		return requestId
	}

	private registerActiveRequest(requestId: string, entry: ActiveClientRequest): void {
		this.ensureTransportListener()
		this.activeRequests.set(requestId, entry)
	}

	private unregisterActiveRequest(requestId: string): void {
		this.activeRequests.delete(requestId)
		if (this.activeRequests.size === 0) {
			this.detachTransportListener()
		}
	}

	private encode<T>(message: T, toJson: (msg: T) => unknown, encoding: "none" | "json"): unknown {
		return encoding === "json" ? toJson(message) : message
	}

	private decode<T>(
		payload: unknown,
		fromJson: (obj: Record<string, unknown>) => T,
		encoding: "none" | "json",
	): T {
		return encoding === "json" ? fromJson(payload as Record<string, unknown>) : (payload as T)
	}

	public makeUnaryRequest<TRequest, TResponse>(
		serviceName: string,
		methodName: string,
		request: TRequest,
		encodeRequest: (req: TRequest) => unknown,
		decodeResponse: (res: Record<string, unknown>) => TResponse,
		callOptions?: CallOptions,
	): Promise<TResponse> {
		const encoding = this.transport.encoding ?? "none"
		const timeoutMs = clampTimeoutMs(callOptions?.timeoutMs ?? this.options.unaryTimeoutMs)

		if (callOptions?.signal?.aborted) {
			return Promise.reject(
				new RpcError(RpcErrorCode.CANCELLED, `RPC ${serviceName}.${methodName} aborted before dispatch`),
			)
		}

		return new Promise<TResponse>((resolve, reject) => {
			const requestId = this.nextUniqueRequestId()
			let settled = false
			let cancelSent = false
			let timeout: ReturnType<typeof setTimeout> | undefined

			const sendCancel = () => {
				if (cancelSent) {
					return
				}
				cancelSent = true
				try {
					this.transport.postMessage({
						type: "grpc_request_cancel",
						grpc_request_cancel: { request_id: requestId },
					})
				} catch {
					// Best-effort cancellation propagation
				}
			}

			const cleanup = () => {
				if (timeout) {
					clearTimeout(timeout)
					timeout = undefined
				}
				callOptions?.signal?.removeEventListener("abort", onAbort)
				this.unregisterActiveRequest(requestId)
			}

			const fail = (error: unknown) => {
				if (settled) {
					return
				}
				settled = true
				cleanup()
				reject(toRpcError(error, RpcErrorCode.UNKNOWN))
			}

			const succeed = (response: TResponse) => {
				if (settled) {
					return
				}
				settled = true
				cleanup()
				resolve(response)
			}

			const onAbort = () => {
				sendCancel()
				fail(new RpcError(RpcErrorCode.CANCELLED, `RPC ${serviceName}.${methodName} cancelled by caller`))
			}

			callOptions?.signal?.addEventListener("abort", onAbort, { once: true })

			this.registerActiveRequest(requestId, {
				onMessage: (res) => {
					if (settled) {
						return
					}
					if (res.error) {
						fail(fromWireError(res.error, res.error_code, res.error_details))
					} else if (res.message !== undefined) {
						try {
							succeed(this.decode(res.message, decodeResponse, encoding))
						} catch (error) {
							fail(
								new RpcError(
									RpcErrorCode.INTERNAL,
									`Failed to decode unary response for ${serviceName}.${methodName}: ${error instanceof Error ? error.message : String(error)}`,
								),
							)
						}
					} else {
						fail(new RpcError(RpcErrorCode.INTERNAL, "Received RPC response with neither message nor error"))
					}
				},
				cancel: onAbort,
			})

			timeout = setTimeout(() => {
				sendCancel()
				fail(
					new RpcError(
						RpcErrorCode.DEADLINE_EXCEEDED,
						`Timed out after ${timeoutMs}ms waiting for ${serviceName}.${methodName}`,
					),
				)
			}, timeoutMs)
			unrefTimer(timeout)

			try {
				this.transport.postMessage({
					type: "grpc_request",
					grpc_request: {
						service: serviceName,
						method: methodName,
						message: this.encode(request, encodeRequest, encoding),
						request_id: requestId,
						is_streaming: false,
						timeout_ms: timeoutMs,
					},
				})
			} catch (error) {
				fail(
					new RpcError(
						RpcErrorCode.UNAVAILABLE,
						`Failed to send ${serviceName}.${methodName} request: ${error instanceof Error ? error.message : String(error)}`,
					),
				)
			}
		})
	}

	public makeStreamingRequest<TRequest, TResponse>(
		serviceName: string,
		methodName: string,
		request: TRequest,
		encodeRequest: (req: TRequest) => unknown,
		decodeResponse: (res: Record<string, unknown>) => TResponse,
		callbacks: StreamCallbacks<TResponse>,
		callOptions?: StreamCallOptions,
	): () => void {
		const encoding = this.transport.encoding ?? "none"
		const requestId = this.nextUniqueRequestId()
		const isSubscription = isSubscriptionMethod(methodName)
		const idleTimeoutMs = clampTimeoutMs(callOptions?.idleTimeoutMs ?? this.options.streamIdleTimeoutMs)

		if (callOptions?.signal?.aborted) {
			callbacks.onError?.(
				new RpcError(RpcErrorCode.CANCELLED, `Stream ${serviceName}.${methodName} aborted before dispatch`),
			)
			return () => {}
		}

		let closed = false
		let cancelSent = false
		let idleTimeout: ReturnType<typeof setTimeout> | undefined

		const cleanup = () => {
			if (idleTimeout) {
				clearTimeout(idleTimeout)
				idleTimeout = undefined
			}
			callOptions?.signal?.removeEventListener("abort", onAbort)
			this.unregisterActiveRequest(requestId)
		}

		const close = (opts: { notifyComplete?: boolean; error?: RpcError; sendCancel?: boolean } = {}) => {
			if (closed) {
				return
			}
			closed = true
			cleanup()

			if (opts.error) {
				try {
					callbacks.onError?.(opts.error)
				} catch (callbackError) {
					console.error("Streaming onError callback threw:", callbackError)
				}
			} else if (opts.notifyComplete) {
				try {
					callbacks.onComplete?.()
				} catch (callbackError) {
					console.error("Streaming onComplete callback threw:", callbackError)
				}
			}

			if (opts.sendCancel && !cancelSent) {
				cancelSent = true
				try {
					this.transport.postMessage({
						type: "grpc_request_cancel",
						grpc_request_cancel: { request_id: requestId },
					})
				} catch (error) {
					console.error(`Failed to send cancellation for request ${requestId}:`, error)
				}
			}
		}

		const onAbort = () => {
			close({
				error: new RpcError(RpcErrorCode.CANCELLED, `Stream ${serviceName}.${methodName} cancelled by caller`),
				sendCancel: true,
			})
		}

		const resetIdleTimeout = () => {
			if (closed || isSubscription) {
				return
			}
			if (idleTimeout) {
				clearTimeout(idleTimeout)
			}
			idleTimeout = setTimeout(() => {
				close({
					error: new RpcError(
						RpcErrorCode.DEADLINE_EXCEEDED,
						`Timed out after ${idleTimeoutMs}ms waiting for ${serviceName}.${methodName} stream update`,
					),
					sendCancel: true,
				})
			}, idleTimeoutMs)
			unrefTimer(idleTimeout)
		}

		callOptions?.signal?.addEventListener("abort", onAbort, { once: true })

		this.registerActiveRequest(requestId, {
			onMessage: (res) => {
				if (closed) {
					return
				}
				resetIdleTimeout()

				if (res.error) {
					close({ error: fromWireError(res.error, res.error_code, res.error_details) })
					return
				}

				if (res.message !== undefined) {
					let decoded: TResponse
					try {
						decoded = this.decode(res.message, decodeResponse, encoding)
					} catch (error) {
						close({
							error: new RpcError(
								RpcErrorCode.INTERNAL,
								`Failed to decode streaming response for ${serviceName}.${methodName}: ${error instanceof Error ? error.message : String(error)}`,
							),
							sendCancel: true,
						})
						return
					}

					try {
						callbacks.onResponse(decoded)
					} catch (error) {
						close({
							error: toRpcError(error, RpcErrorCode.INTERNAL),
							sendCancel: true,
						})
						return
					}
				} else if (res.is_streaming === false) {
					close({ notifyComplete: true })
					return
				} else {
					close({
						error: new RpcError(RpcErrorCode.INTERNAL, "Received streaming RPC response with neither message nor error"),
						sendCancel: true,
					})
					return
				}

				if (!closed && res.is_streaming === false) {
					close({ notifyComplete: true })
				}
			},
			cancel: () => {
				close({ sendCancel: true })
			},
		})

		resetIdleTimeout()

		try {
			this.transport.postMessage({
				type: "grpc_request",
				grpc_request: {
					service: serviceName,
					method: methodName,
					message: this.encode(request, encodeRequest, encoding),
					request_id: requestId,
					is_streaming: true,
				},
			})
		} catch (error) {
			close({
				error: new RpcError(
					RpcErrorCode.UNAVAILABLE,
					`Failed to start ${serviceName}.${methodName} stream: ${error instanceof Error ? error.message : String(error)}`,
				),
			})
		}

		return () => {
			close({ sendCancel: true })
		}
	}

	public makeAsyncStream<TRequest, TResponse>(
		serviceName: string,
		methodName: string,
		request: TRequest,
		encodeRequest: (req: TRequest) => unknown,
		decodeResponse: (res: Record<string, unknown>) => TResponse,
		callOptions?: StreamCallOptions,
	): AsyncIterableIterator<TResponse> {
		const maxBufferSize = Math.max(1, callOptions?.maxBufferSize ?? DEFAULT_MAX_BUFFER_SIZE)
		const overflowStrategy = callOptions?.overflowStrategy ?? "error"

		const queue: TResponse[] = []
		let waitingResolve: ((result: IteratorResult<TResponse>) => void) | null = null
		let waitingReject: ((error: unknown) => void) | null = null
		let done = false
		let failure: RpcError | null = null

		const failStream = (err: RpcError) => {
			if (done) {
				return
			}
			done = true
			if (waitingReject) {
				const reject = waitingReject
				waitingResolve = null
				waitingReject = null
				reject(err)
			} else {
				failure = err
			}
		}

		const cancel = this.makeStreamingRequest(
			serviceName,
			methodName,
			request,
			encodeRequest,
			decodeResponse,
			{
				onResponse: (item) => {
					if (done) {
						return
					}
					if (waitingResolve) {
						const resolve = waitingResolve
						waitingResolve = null
						waitingReject = null
						resolve({ value: item, done: false })
						return
					}
					if (queue.length >= maxBufferSize) {
						if (overflowStrategy === "drop_oldest") {
							queue.shift()
							queue.push(item)
						} else {
							cancel()
							failStream(
								new RpcError(
									RpcErrorCode.RESOURCE_EXHAUSTED,
									`Stream buffer exceeded maxBufferSize (${maxBufferSize}) for ${serviceName}.${methodName}`,
								),
							)
						}
						return
					}
					queue.push(item)
				},
				onError: (err) => {
					failStream(err)
				},
				onComplete: () => {
					if (done) {
						return
					}
					done = true
					if (waitingResolve) {
						const resolve = waitingResolve
						waitingResolve = null
						waitingReject = null
						resolve({ value: undefined as unknown as TResponse, done: true })
					}
				},
			},
			callOptions,
		)

		const iterator: AsyncIterableIterator<TResponse> = {
			[Symbol.asyncIterator]() {
				return this
			},
			next(): Promise<IteratorResult<TResponse>> {
				if (queue.length > 0) {
					return Promise.resolve({ value: queue.shift()!, done: false })
				}
				if (failure) {
					const err = failure
					failure = null
					return Promise.reject(err)
				}
				if (done) {
					return Promise.resolve({ value: undefined as unknown as TResponse, done: true })
				}
				return new Promise<IteratorResult<TResponse>>((resolve, reject) => {
					waitingResolve = resolve
					waitingReject = reject
				})
			},
			return(): Promise<IteratorResult<TResponse>> {
				if (!done) {
					done = true
					queue.length = 0
					failure = null
					cancel()
				}
				if (waitingResolve) {
					const resolve = waitingResolve
					waitingResolve = null
					waitingReject = null
					resolve({ value: undefined as unknown as TResponse, done: true })
				}
				return Promise.resolve({ value: undefined as unknown as TResponse, done: true })
			},
			throw(err?: unknown): Promise<IteratorResult<TResponse>> {
				if (!done) {
					done = true
					queue.length = 0
					failure = null
					cancel()
				}
				return Promise.reject(err)
			},
		}

		return iterator
	}
}

/**
 * Abstract base class extended by generated ProtoBus webview clients (`src/generated/client/rpc-client.ts`).
 * Delegates to a default `RpcClientSession` for zero-boilerplate usage, while allowing per-call
 * `options.session` overrides for isolated multi-transport or concurrent test sessions.
 */
export abstract class ProtoBusClient {
	static serviceName: string
	private static defaultSession: RpcClientSession | null = null

	public static configure(transport: RpcClientTransport, options?: RpcClientOptions): void {
		ProtoBusClient.defaultSession?.dispose()
		ProtoBusClient.defaultSession = new RpcClientSession(transport, options)
	}

	public static resetConfiguration(): void {
		ProtoBusClient.defaultSession?.dispose()
		ProtoBusClient.defaultSession = null
	}

	public static getDefaultSession(): RpcClientSession {
		if (!ProtoBusClient.defaultSession) {
			ProtoBusClient.defaultSession = new RpcClientSession(createVscodeTransport())
		}
		return ProtoBusClient.defaultSession
	}

	public static getActiveRequestCount(): number {
		return ProtoBusClient.defaultSession?.getActiveRequestCount() ?? 0
	}

	public static cancelAll(): void {
		ProtoBusClient.defaultSession?.cancelAll()
	}

	static makeUnaryRequest<TRequest, TResponse>(
		methodName: string,
		request: TRequest,
		encodeRequest: (req: TRequest) => unknown,
		decodeResponse: (res: Record<string, unknown>) => TResponse,
		callOptions?: CallOptions,
	): Promise<TResponse> {
		const session = callOptions?.session ?? ProtoBusClient.getDefaultSession()
		return session.makeUnaryRequest(this.serviceName, methodName, request, encodeRequest, decodeResponse, callOptions)
	}

	static makeStreamingRequest<TRequest, TResponse>(
		methodName: string,
		request: TRequest,
		encodeRequest: (req: TRequest) => unknown,
		decodeResponse: (res: Record<string, unknown>) => TResponse,
		callbacks: StreamCallbacks<TResponse>,
		callOptions?: StreamCallOptions,
	): () => void {
		const session = callOptions?.session ?? ProtoBusClient.getDefaultSession()
		return session.makeStreamingRequest(
			this.serviceName,
			methodName,
			request,
			encodeRequest,
			decodeResponse,
			callbacks,
			callOptions,
		)
	}

	static makeAsyncStream<TRequest, TResponse>(
		methodName: string,
		request: TRequest,
		encodeRequest: (req: TRequest) => unknown,
		decodeResponse: (res: Record<string, unknown>) => TResponse,
		callOptions?: StreamCallOptions,
	): AsyncIterableIterator<TResponse> {
		const session = callOptions?.session ?? ProtoBusClient.getDefaultSession()
		return session.makeAsyncStream(this.serviceName, methodName, request, encodeRequest, decodeResponse, callOptions)
	}
}
