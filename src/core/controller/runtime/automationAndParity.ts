/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index"
import type { IController } from "@core/controller/types"
import type { RpcContext } from "@domain/rpc-types"
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import type { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import type {
	RawJsonRequest,
	RuntimeJsonResponse,
	SwarmStreamRequest,
	TaskDeferralRequest,
} from "@shared/proto/dietcode/runtime"
import { callRuntimeJson, parseJsonObject } from "./helpers"

const COMPUTER_ACTION_TO_METHOD: Record<string, string> = {
	capture: "computer.capture",
	health: "computer.health",
	audit_health: "computer.health",
	observe: "computer.observe",
	interpret: "computer.interpret",
	consult: "computer.consult",
	consult_swarm: "computer.consult",
	orchestrate: "computer.orchestrate",
	patterns: "computer.patterns",
}

const BROWSER_ACTION_TO_METHOD: Record<string, string> = {
	snapshot: "browser.snapshot",
	navigate: "browser.navigate",
}

const SPATIAL_ACTION_TO_METHOD: Record<string, string> = {
	ground: "spatial.ground",
	execute: "spatial.execute",
	health: "spatial.health",
	audit: "spatial.health",
	query: "spatial.query",
}

const ALLOWED_GIT_REMOTE_ACTIONS = new Set([
	"git.init",
	"git.discard",
	"git.log",
	"git.show",
	"git.githubStatus",
	"git.githubSignIn",
	"git.addRemote",
	"git.connectRepo",
	"git.publishGitHub",
])

export async function runComputerAction(
	controller: IController,
	request: RawJsonRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const params = parseJsonObject(request.paramsJson)
	const rawAction = typeof params.action === "string" ? params.action.trim().toLowerCase() : "capture"
	const method = COMPUTER_ACTION_TO_METHOD[rawAction] ?? "computer.action"
	return callRuntimeJson(controller, method, params, context?.signal)
}

export async function runBrowserAction(
	controller: IController,
	request: RawJsonRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const params = parseJsonObject(request.paramsJson)
	const rawAction = typeof params.action === "string" ? params.action.trim().toLowerCase() : "snapshot"
	const method = BROWSER_ACTION_TO_METHOD[rawAction] ?? "browser.action"
	return callRuntimeJson(controller, method, params, context?.signal)
}

export async function runSpatialAction(
	controller: IController,
	request: RawJsonRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const params = parseJsonObject(request.paramsJson)
	const rawAction = typeof params.action === "string" ? params.action.trim().toLowerCase() : "health"
	const method = SPATIAL_ACTION_TO_METHOD[rawAction] ?? "spatial.health"
	return callRuntimeJson(controller, method, params, context?.signal)
}

export async function forgeSkill(
	controller: IController,
	request: RawJsonRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const params = parseJsonObject(request.paramsJson)
	return callRuntimeJson(controller, "skills.forge", params, context?.signal)
}

export async function getSwarmStream(
	controller: IController,
	request: SwarmStreamRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"agentSwarm.formStream",
		{
			formationId: request.formationId || "formation-1",
			specialistId: request.specialistId || "spec-1",
		},
		context?.signal,
	)
}

export async function setTaskDeferral(
	controller: IController,
	request: TaskDeferralRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	if (request.enabled === undefined) {
		return callRuntimeJson(controller, "task.deferStatus", {}, context?.signal)
	}
	return callRuntimeJson(controller, "task.defer", { enabled: request.enabled }, context?.signal)
}

export async function inspectRuntimeState(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "state.inspect", {}, context?.signal)
}

export async function runFlightTest(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "flight", {}, context?.signal)
}

export async function repairProject(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const launch = request.value?.trim() || "latest"
	return callRuntimeJson(
		controller,
		"task.submit",
		{
			text: "",
			posture: controller.getActivePosture(),
			interactiveApproval: true,
			repairProject: { launch },
		},
		context?.signal,
	)
}

export async function getGitHubStatus(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "git.githubStatus", {}, context?.signal)
}

export async function runGitRemoteAction(
	controller: IController,
	request: RawJsonRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const params = parseJsonObject(request.paramsJson)
	const method = typeof params.method === "string" ? params.method.trim() : ""
	if (!ALLOWED_GIT_REMOTE_ACTIONS.has(method)) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Unsupported Git remote action: "${method}"`)
	}
	const { method: _ignored, ...rest } = params
	const res = await callRuntimeJson(controller, method, rest, context?.signal)
	if (method === "git.githubSignIn" && res.ok && res.json) {
		try {
			const parsed = JSON.parse(res.json) as { openUrl?: string }
			if (parsed.openUrl && /^https?:\/\//i.test(parsed.openUrl)) {
				await getHostProvider().hostBridge.envClient.openExternal({ value: parsed.openUrl }).catch(() => undefined)
			}
		} catch {
			// Ignore malformed sign-in payload
		}
	}
	return res
}
