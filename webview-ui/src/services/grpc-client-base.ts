/** [LAYER: UI] */
/** biome-ignore-all lint/complexity/noThisInStatic: In static methods, this refers to the constructor (the subclass that invoked the method) when we want to refer to the subclass serviceName.
 *
 * NOTE: This file imports PLATFORM_CONFIG directly rather than using the PlatformProvider
 * because it contains static utility methods that are called from various contexts,
 * including non-React code. The configuration is compile-time constant, so direct
 * import is safe and ensures the methods work consistently regardless of React context.
 */
import { isSubscriptionMethod } from "@shared/protobus"
import { v4 as uuidv4 } from "uuid"
import { PLATFORM_CONFIG } from "../config/platform.config"

export interface Callbacks<TResponse> {
	onResponse: (response: TResponse) => void
	onError?: (error: Error) => void
	onComplete?: () => void
}

interface RawGrpcResponsePayload {
	request_id?: unknown
	message?: Record<string, unknown>
	error?: unknown
	is_streaming?: boolean
}

type RequestHandler = (payload: RawGrpcResponsePayload) => void

const DEFAULT_UNARY_TIMEOUT_MS = 60_000
const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 10 * 60_000

const activeRequestHandlers = new Map<string, RequestHandler>()
let isWindowListenerAttached = false

function toError(error: unknown, fallback: string): Error {
	if (error instanceof Error) {
		return error
	}
	return new Error(error ? String(error) : fallback)
}

function handleWindowMessage(event: MessageEvent): void {
	const data = event.data
	if (!data || typeof data !== "object") {
		return
	}

	const message = data as {
		type?: unknown
		host_action?: { method?: string; args?: unknown[] }
		grpc_response?: RawGrpcResponsePayload
	}

	if (message.type === "host_action" && message.host_action) {
		const { method, args = [] } = message.host_action
		const text = args[0] !== undefined ? String(args[0]) : ""
		if (method === "showInformationMessage") {
			console.info(`[Host] ${text}`)
		} else if (method === "showWarningMessage") {
			console.warn(`[Host] ${text}`)
		} else if (method === "showErrorMessage") {
			console.error(`[Host] ${text}`)
		}
		return
	}

	if (message.type === "grpc_response" && message.grpc_response && typeof message.grpc_response.request_id === "string") {
		const handler = activeRequestHandlers.get(message.grpc_response.request_id)
		if (handler) {
			handler(message.grpc_response)
		}
	}
}

function registerRequestHandler(requestId: string, handler: RequestHandler): void {
	activeRequestHandlers.set(requestId, handler)
	if (!isWindowListenerAttached) {
		window.addEventListener("message", handleWindowMessage)
		isWindowListenerAttached = true
	}
}

function unregisterRequestHandler(requestId: string): void {
	activeRequestHandlers.delete(requestId)
	if (isWindowListenerAttached && activeRequestHandlers.size === 0) {
		window.removeEventListener("message", handleWindowMessage)
		isWindowListenerAttached = false
	}
}

/** Diagnostic helper for tests and health verification. */
export function getActiveProtoBusRequestCount(): number {
	return activeRequestHandlers.size
}

/* biome-ignore lint/complexity/noStaticOnlyClass: ProtoBusClient is used as a namespace for gRPC methods */
export abstract class ProtoBusClient {
	static serviceName: string

	static async makeUnaryRequest<TRequest, TResponse>(
		methodName: string,
		request: TRequest,
		encodeRequest: (_: TRequest) => unknown,
		decodeResponse: (_: Record<string, unknown>) => TResponse,
	): Promise<TResponse> {
		return new Promise((resolve, reject) => {
			const requestId = uuidv4()
			let settled = false
			let timeout: ReturnType<typeof setTimeout> | undefined

			const cleanup = () => {
				if (timeout) {
					clearTimeout(timeout)
					timeout = undefined
				}
				unregisterRequestHandler(requestId)
			}

			const fail = (error: unknown) => {
				if (settled) {
					return
				}
				settled = true
				cleanup()
				reject(toError(error, `gRPC request ${this.serviceName}.${methodName} failed`))
			}

			const succeed = (response: TResponse) => {
				if (settled) {
					return
				}
				settled = true
				cleanup()
				resolve(response)
			}

			registerRequestHandler(requestId, (payload) => {
				if (settled) {
					return
				}

				if (payload.message) {
					try {
						const response = PLATFORM_CONFIG.decodeMessage(payload.message, decodeResponse)
						succeed(response)
					} catch (error) {
						fail(toError(error, "Failed to decode unary response."))
					}
				} else if (payload.error) {
					fail(new Error(String(payload.error)))
				} else {
					fail(new Error("Received ProtoBus response with no message or error."))
				}
			})

			timeout = setTimeout(() => {
				fail(new Error(`Timed out waiting for ${this.serviceName}.${methodName} response.`))
			}, DEFAULT_UNARY_TIMEOUT_MS)

			try {
				const encodedMessage = PLATFORM_CONFIG.encodeMessage(request, encodeRequest)
				PLATFORM_CONFIG.postMessage({
					type: "grpc_request",
					grpc_request: {
						service: this.serviceName,
						method: methodName,
						message: encodedMessage,
						request_id: requestId,
						is_streaming: false,
					},
				})
			} catch (error) {
				fail(toError(error, `Failed to post ${this.serviceName}.${methodName} request.`))
			}
		})
	}

	static makeStreamingRequest<TRequest, TResponse>(
		methodName: string,
		request: TRequest,
		encodeRequest: (_: TRequest) => unknown,
		decodeResponse: (_: Record<string, unknown>) => TResponse,
		callbacks: Callbacks<TResponse>,
	): () => void {
		const requestId = uuidv4()
		const isSubscription = isSubscriptionMethod(methodName)
		let closed = false
		let cancelSent = false
		let idleTimeout: ReturnType<typeof setTimeout> | undefined

		const cleanup = () => {
			if (idleTimeout) {
				clearTimeout(idleTimeout)
				idleTimeout = undefined
			}
			unregisterRequestHandler(requestId)
		}

		const close = (options: { notifyComplete?: boolean; error?: Error; sendCancel?: boolean } = {}) => {
			if (closed) {
				return
			}
			closed = true
			cleanup()

			if (options.error) {
				try {
					callbacks.onError?.(options.error)
				} catch (callbackError) {
					console.error("Streaming onError callback failed:", callbackError)
				}
			} else if (options.notifyComplete) {
				try {
					callbacks.onComplete?.()
				} catch (callbackError) {
					console.error("Streaming onComplete callback failed:", callbackError)
				}
			}

			if (options.sendCancel && !cancelSent) {
				cancelSent = true
				try {
					PLATFORM_CONFIG.postMessage({
						type: "grpc_request_cancel",
						grpc_request_cancel: {
							request_id: requestId,
						},
					})
				} catch (error) {
					console.error(`Failed to send cancellation for request ${requestId}:`, error)
				}
			}
		}

		const resetIdleTimeout = () => {
			// Subscriptions have no heartbeat or initial acknowledgement. Silence is
			// expected, including before the first event, and must not cancel them.
			if (closed || isSubscription) {
				return
			}
			if (idleTimeout) {
				clearTimeout(idleTimeout)
			}
			idleTimeout = setTimeout(() => {
				close({
					error: new Error(`Timed out waiting for ${this.serviceName}.${methodName} stream update.`),
					sendCancel: true,
				})
			}, DEFAULT_STREAM_IDLE_TIMEOUT_MS)
		}

		registerRequestHandler(requestId, (payload) => {
			if (closed) {
				return
			}

			resetIdleTimeout()

			if (payload.message) {
				let response: TResponse
				try {
					response = PLATFORM_CONFIG.decodeMessage(payload.message, decodeResponse)
				} catch (error) {
					close({ error: toError(error, "Failed to decode streaming response."), sendCancel: true })
					return
				}

				try {
					callbacks.onResponse(response)
				} catch (callbackError) {
					console.error(`Streaming onResponse callback failed for ${this.serviceName}.${methodName}:`, callbackError)
					if (!isSubscription) {
						close({ error: toError(callbackError, "Stream response handler failed."), sendCancel: true })
						return
					}
				}
			} else if (payload.error) {
				close({ error: new Error(String(payload.error)) })
				return
			} else if (payload.is_streaming === false) {
				close({ notifyComplete: true })
				return
			} else {
				close({
					error: new Error("Received ProtoBus stream response with no message or error."),
					sendCancel: true,
				})
				return
			}

			if (payload.is_streaming === false) {
				close({ notifyComplete: true })
			}
		})

		resetIdleTimeout()

		try {
			const encodedMessage = PLATFORM_CONFIG.encodeMessage(request, encodeRequest)
			PLATFORM_CONFIG.postMessage({
				type: "grpc_request",
				grpc_request: {
					service: this.serviceName,
					method: methodName,
					message: encodedMessage,
					request_id: requestId,
					is_streaming: true,
				},
			})
		} catch (error) {
			close({ error: toError(error, `Failed to start ${this.serviceName}.${methodName} stream.`) })
			return () => {}
		}

		return () => {
			close({ sendCancel: true })
		}
	}
}
