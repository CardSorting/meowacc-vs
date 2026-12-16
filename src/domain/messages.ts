// [LAYER: DOMAIN]
import { type RpcErrorCode, isRpcErrorCode } from "@plumbing/errors"

/**
 * Wire protocol envelope types shared between the VS Code extension host and the Webview,
 * paired with runtime validation guards for untrusted message boundaries.
 */

export interface RpcRequest {
	service: string
	method: string
	/** Plain object or JSON-serialized protobuf message */
	message: unknown
	/** Correlation ID matching request to response(s) and cancellation */
	request_id: string
	is_streaming: boolean
	/** Optional per-request deadline in milliseconds */
	timeout_ms?: number
}

export interface RpcCancel {
	request_id: string
}

export interface RpcResponse {
	message?: unknown
	request_id: string
	error?: string
	error_code?: RpcErrorCode
	error_details?: Record<string, unknown>
	/** True while more stream chunks may follow; false on terminal message or error */
	is_streaming?: boolean
	/** Monotonic ordering index for streaming responses */
	sequence_number?: number
}

export interface ExecuteCommandRequest {
	command: string
	args?: unknown[]
	request_id?: string
}

export type WebviewMessage =
	| {
			type: "grpc_request"
			grpc_request: RpcRequest
	  }
	| {
			type: "grpc_request_cancel"
			grpc_request_cancel: RpcCancel
	  }
	| {
			type: "execute_command"
			execute_command: ExecuteCommandRequest
	  }

export interface ExtensionMessage {
	type: "grpc_response"
	grpc_response: RpcResponse
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0
}

/** Maximum safe delay for Node.js/browser signed 32-bit `setTimeout` (~24.8 days). */
export const MAX_TIMEOUT_MS = 2_147_483_647

export function isRpcRequest(value: unknown): value is RpcRequest {
	if (!isPlainRecord(value)) {
		return false
	}
	if (!isNonEmptyString(value.service) || !isNonEmptyString(value.method) || !isNonEmptyString(value.request_id)) {
		return false
	}
	if (typeof value.is_streaming !== "boolean") {
		return false
	}
	if (
		value.timeout_ms !== undefined &&
		(typeof value.timeout_ms !== "number" ||
			!Number.isFinite(value.timeout_ms) ||
			value.timeout_ms <= 0 ||
			value.timeout_ms > MAX_TIMEOUT_MS)
	) {
		return false
	}
	return true
}

export function isRpcCancel(value: unknown): value is RpcCancel {
	return isPlainRecord(value) && isNonEmptyString(value.request_id)
}

function isExecuteCommandRequest(value: unknown): value is ExecuteCommandRequest {
	if (!isPlainRecord(value) || !isNonEmptyString(value.command)) {
		return false
	}
	if (value.args !== undefined && !Array.isArray(value.args)) {
		return false
	}
	if (value.request_id !== undefined && !isNonEmptyString(value.request_id)) {
		return false
	}
	return true
}

export function isWebviewMessage(value: unknown): value is WebviewMessage {
	if (!isPlainRecord(value) || typeof value.type !== "string") {
		return false
	}
	switch (value.type) {
		case "grpc_request":
			return isRpcRequest(value.grpc_request)
		case "grpc_request_cancel":
			return isRpcCancel(value.grpc_request_cancel)
		case "execute_command":
			return isExecuteCommandRequest(value.execute_command)
		default:
			return false
	}
}

export function isExtensionMessage(value: unknown): value is ExtensionMessage {
	if (!isPlainRecord(value) || value.type !== "grpc_response") {
		return false
	}
	const res = value.grpc_response
	if (!isPlainRecord(res) || !isNonEmptyString(res.request_id)) {
		return false
	}
	if (res.error_code !== undefined && !isRpcErrorCode(res.error_code)) {
		return false
	}
	return true
}
