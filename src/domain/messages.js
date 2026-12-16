// [LAYER: DOMAIN]
import { isRpcErrorCode } from "@plumbing/errors";
function isPlainRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isNonEmptyString(value) {
    return typeof value === "string" && value.trim().length > 0;
}
/** Maximum safe delay for Node.js/browser signed 32-bit `setTimeout` (~24.8 days). */
export const MAX_TIMEOUT_MS = 2_147_483_647;
export function isRpcRequest(value) {
    if (!isPlainRecord(value)) {
        return false;
    }
    if (!isNonEmptyString(value.service) || !isNonEmptyString(value.method) || !isNonEmptyString(value.request_id)) {
        return false;
    }
    if (typeof value.is_streaming !== "boolean") {
        return false;
    }
    if (value.timeout_ms !== undefined &&
        (typeof value.timeout_ms !== "number" ||
            !Number.isFinite(value.timeout_ms) ||
            value.timeout_ms <= 0 ||
            value.timeout_ms > MAX_TIMEOUT_MS)) {
        return false;
    }
    return true;
}
export function isRpcCancel(value) {
    return isPlainRecord(value) && isNonEmptyString(value.request_id);
}
function isExecuteCommandRequest(value) {
    if (!isPlainRecord(value) || !isNonEmptyString(value.command)) {
        return false;
    }
    if (value.args !== undefined && !Array.isArray(value.args)) {
        return false;
    }
    if (value.request_id !== undefined && !isNonEmptyString(value.request_id)) {
        return false;
    }
    return true;
}
export function isWebviewMessage(value) {
    if (!isPlainRecord(value) || typeof value.type !== "string") {
        return false;
    }
    switch (value.type) {
        case "grpc_request":
            return isRpcRequest(value.grpc_request);
        case "grpc_request_cancel":
            return isRpcCancel(value.grpc_request_cancel);
        case "execute_command":
            return isExecuteCommandRequest(value.execute_command);
        default:
            return false;
    }
}
export function isExtensionMessage(value) {
    if (!isPlainRecord(value) || value.type !== "grpc_response") {
        return false;
    }
    const res = value.grpc_response;
    if (!isPlainRecord(res) || !isNonEmptyString(res.request_id)) {
        return false;
    }
    if (res.error_code !== undefined && !isRpcErrorCode(res.error_code)) {
        return false;
    }
    return true;
}
//# sourceMappingURL=messages.js.map