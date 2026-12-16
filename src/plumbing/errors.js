/** [LAYER: PLUMBING] */
/**
 * Canonical gRPC-compatible RPC status codes carried over the ProtoBus & HostBridge wire protocol.
 */
export var RpcErrorCode;
(function (RpcErrorCode) {
    RpcErrorCode["OK"] = "OK";
    RpcErrorCode["CANCELLED"] = "CANCELLED";
    RpcErrorCode["UNKNOWN"] = "UNKNOWN";
    RpcErrorCode["INVALID_ARGUMENT"] = "INVALID_ARGUMENT";
    RpcErrorCode["DEADLINE_EXCEEDED"] = "DEADLINE_EXCEEDED";
    RpcErrorCode["NOT_FOUND"] = "NOT_FOUND";
    RpcErrorCode["ALREADY_EXISTS"] = "ALREADY_EXISTS";
    RpcErrorCode["PERMISSION_DENIED"] = "PERMISSION_DENIED";
    RpcErrorCode["RESOURCE_EXHAUSTED"] = "RESOURCE_EXHAUSTED";
    RpcErrorCode["FAILED_PRECONDITION"] = "FAILED_PRECONDITION";
    RpcErrorCode["UNIMPLEMENTED"] = "UNIMPLEMENTED";
    RpcErrorCode["INTERNAL"] = "INTERNAL";
    RpcErrorCode["UNAVAILABLE"] = "UNAVAILABLE";
})(RpcErrorCode || (RpcErrorCode = {}));
const VALID_ERROR_CODES = new Set(Object.values(RpcErrorCode));
export function isRpcErrorCode(value) {
    return typeof value === "string" && VALID_ERROR_CODES.has(value);
}
/**
 * Structured RPC error preserving semantic status codes and optional metadata across the wire.
 */
export class RpcError extends Error {
    code;
    details;
    constructor(code, message, details, cause) {
        super(message, cause !== undefined ? { cause } : undefined);
        this.name = "RpcError";
        this.code = code;
        this.details = details;
    }
}
/**
 * Normalize an arbitrary thrown value into an `RpcError` without losing existing codes.
 */
export function toRpcError(error, fallbackCode = RpcErrorCode.INTERNAL) {
    if (error instanceof RpcError) {
        return error;
    }
    if (error instanceof Error) {
        if (error.name === "AbortError") {
            return new RpcError(RpcErrorCode.CANCELLED, error.message || "Request cancelled", undefined, error);
        }
        return new RpcError(fallbackCode, error.message || "Unknown RPC error", undefined, error);
    }
    return new RpcError(fallbackCode, error ? String(error) : "Unknown RPC error");
}
export function fromWireError(message, code, details) {
    const normalizedCode = isRpcErrorCode(code) ? code : RpcErrorCode.UNKNOWN;
    return new RpcError(normalizedCode, message, details);
}
//# sourceMappingURL=errors.js.map