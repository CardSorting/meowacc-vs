/** [LAYER: PLUMBING] */
/**
 * Canonical gRPC-compatible RPC status codes carried over the ProtoBus & HostBridge wire protocol.
 */
export enum RpcErrorCode {
	OK = "OK",
	CANCELLED = "CANCELLED",
	UNKNOWN = "UNKNOWN",
	INVALID_ARGUMENT = "INVALID_ARGUMENT",
	DEADLINE_EXCEEDED = "DEADLINE_EXCEEDED",
	NOT_FOUND = "NOT_FOUND",
	ALREADY_EXISTS = "ALREADY_EXISTS",
	PERMISSION_DENIED = "PERMISSION_DENIED",
	RESOURCE_EXHAUSTED = "RESOURCE_EXHAUSTED",
	FAILED_PRECONDITION = "FAILED_PRECONDITION",
	UNIMPLEMENTED = "UNIMPLEMENTED",
	INTERNAL = "INTERNAL",
	UNAVAILABLE = "UNAVAILABLE",
}

const VALID_ERROR_CODES = new Set<string>(Object.values(RpcErrorCode))

export function isRpcErrorCode(value: unknown): value is RpcErrorCode {
	return typeof value === "string" && VALID_ERROR_CODES.has(value)
}

/**
 * Structured RPC error preserving semantic status codes and optional metadata across the wire.
 */
export class RpcError extends Error {
	public readonly code: RpcErrorCode
	public readonly details?: Record<string, unknown>

	constructor(code: RpcErrorCode, message: string, details?: Record<string, unknown>, cause?: unknown) {
		super(message, cause !== undefined ? { cause } : undefined)
		this.name = "RpcError"
		this.code = code
		this.details = details
	}
}

/**
 * Normalize an arbitrary thrown value into an `RpcError` without losing existing codes.
 */
export function toRpcError(error: unknown, fallbackCode: RpcErrorCode = RpcErrorCode.INTERNAL): RpcError {
	if (error instanceof RpcError) {
		return error
	}
	if (error instanceof Error) {
		if (error.name === "AbortError") {
			return new RpcError(RpcErrorCode.CANCELLED, error.message || "Request cancelled", undefined, error)
		}
		return new RpcError(fallbackCode, error.message || "Unknown RPC error", undefined, error)
	}
	return new RpcError(fallbackCode, error ? String(error) : "Unknown RPC error")
}

export function fromWireError(
	message: string,
	code?: unknown,
	details?: Record<string, unknown>,
): RpcError {
	const normalizedCode = isRpcErrorCode(code) ? code : RpcErrorCode.UNKNOWN
	return new RpcError(normalizedCode, message, details)
}
