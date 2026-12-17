/** [LAYER: CORE] */
import type { IController } from "@core/controller/types"
import type { RpcContext } from "@domain/rpc-types"
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import type { BooleanRequest, StringRequest } from "@shared/proto/dietcode/common"
import { RuntimeJsonResponse } from "@shared/proto/dietcode/runtime"

const ALLOWED_RAW_RPC_PREFIXES = [
	"computer.",
	"spatial.",
	"browser.",
	"skills.",
	"git.",
	"files.",
	"changes.",
	"project.",
	"agentSwarm.",
	"command.",
	"history.",
	"conversation.",
	"task.",
	"activity.",
	"meowacc",
	"trust.",
	"docs.",
	"hygiene.",
	"joy.",
]

const ALLOWED_RAW_RPC_EXACT = new Set([
	"soul.status",
	"workspace.branch",
	"artifact.read",
	"swarm",
	"flight",
	"health",
	"ping",
	"state.inspect",
	"status",
	"accounts",
	"switch",
	"rename",
	"remove",
	"clearLimit",
	"setAuto",
])

const BLOCKED_RAW_RPC_METHODS = new Set(["shutdown", "task.submit", "approval.resolve"])

export function isAllowedRawRpcMethod(method: string): boolean {
	if (!method || method.length > 96 || !/^[a-zA-Z0-9._-]+$/.test(method)) {
		return false
	}
	if (BLOCKED_RAW_RPC_METHODS.has(method)) {
		return false
	}
	if (ALLOWED_RAW_RPC_EXACT.has(method)) {
		return true
	}
	return ALLOWED_RAW_RPC_PREFIXES.some((prefix) => method.startsWith(prefix))
}

export function parseJsonObject(raw: string): Record<string, unknown> {
	if (!raw.trim()) {
		return {}
	}
	let parsed: unknown
	try {
		parsed = JSON.parse(raw) as unknown
	} catch {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, "Invalid JSON payload")
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, "Expected JSON object")
	}
	return parsed as Record<string, unknown>
}

export async function callRuntimeJson(
	controller: IController,
	method: string,
	params: Record<string, unknown> = {},
	signal?: AbortSignal,
): Promise<RuntimeJsonResponse> {
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: "heav3ns-micro runtime is unavailable",
		})
	}
	try {
		const res = await rt.request(method, params, { signal })
		return RuntimeJsonResponse.create({
			ok: true,
			json: JSON.stringify(res ?? {}),
		})
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: error instanceof Error ? error.message : String(error),
		})
	}
}

export function makeStringArgRuntimeHandler(
	method: string,
	buildPayload: (value: string) => Record<string, unknown>,
) {
	return (controller: IController, request: StringRequest, context?: RpcContext): Promise<RuntimeJsonResponse> =>
		callRuntimeJson(controller, method, buildPayload(request.value), context?.signal)
}

export function makeBooleanArgRuntimeHandler(
	method: string,
	buildPayload: (value: boolean) => Record<string, unknown>,
) {
	return (controller: IController, request: BooleanRequest, context?: RpcContext): Promise<RuntimeJsonResponse> =>
		callRuntimeJson(controller, method, buildPayload(request.value), context?.signal)
}
