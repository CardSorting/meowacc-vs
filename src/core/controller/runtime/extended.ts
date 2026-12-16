/** [LAYER: CORE] */
import type { IController } from "@core/controller/types"
import type { RpcContext } from "@domain/rpc-types"
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import type { BooleanRequest, EmptyRequest, StringArrayRequest, StringRequest } from "@shared/proto/dietcode/common"
import type {
	CodexAccountMutationRequest,
	ProjectTaskMoveRequest,
	QueuedTaskEditRequest,
	RawJsonRequest,
} from "@shared/proto/dietcode/runtime"
import { RuntimeJsonResponse } from "@shared/proto/dietcode/runtime"
import { callRuntimeJson, parseJsonObject } from "./helpers"

const ALLOWED_CODEX_MUTATIONS = new Set([
	"switch",
	"rename",
	"remove",
	"clearLimit",
	"setAuto",
	"signIn",
	"cancel",
	"signOut",
])

export async function editQueuedTask(
	controller: IController,
	request: QueuedTaskEditRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "task.edit", { id: request.taskId, text: request.text }, context?.signal)
}

function makeStringArgRuntimeHandler(method: string, buildPayload: (value: string) => Record<string, unknown>) {
	return (controller: IController, request: StringRequest, context?: RpcContext): Promise<RuntimeJsonResponse> =>
		callRuntimeJson(controller, method, buildPayload(request.value), context?.signal)
}

export const removeQueuedTask = makeStringArgRuntimeHandler("task.remove", (value) => ({ id: value }))

export async function cancelAllTasks(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "task.cancelAll", {}, context?.signal)
}

export async function resumeTask(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "task.resume", { id: request.value }, context?.signal)
}

export async function listProjectTasks(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "project.tasks.list", {}, context?.signal)
}

export async function moveProjectTask(
	controller: IController,
	request: ProjectTaskMoveRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"project.tasks.move",
		{
			id: request.taskId,
			column: request.column,
			...(request.index !== undefined ? { index: request.index } : {}),
		},
		context?.signal,
	)
}

export async function listSwarmHistory(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "agentSwarm.formHistory", {}, context?.signal)
}

export const reconcileSwarmFormation = makeStringArgRuntimeHandler("agentSwarm.formReconcile", (value) => ({
	formationId: value,
	id: value,
}))

export async function updateSwarmSettings(
	controller: IController,
	request: RawJsonRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "agentSwarm.settings", parseJsonObject(request.paramsJson), context?.signal)
}

export async function getContextHistory(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "context.history", {}, context?.signal)
}

export async function configureHygiene(
	controller: IController,
	request: RawJsonRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "hygiene.configure", parseJsonObject(request.paramsJson), context?.signal)
}

export async function getSoulStatus(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "soul.status", {}, context?.signal)
}

export async function listCodexAccounts(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "accounts", {}, context?.signal)
}

export async function mutateCodexAccount(
	controller: IController,
	request: CodexAccountMutationRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	if (!ALLOWED_CODEX_MUTATIONS.has(request.action)) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Unsupported Codex account action: "${request.action}"`)
	}
	const params: Record<string, unknown> = {
		...(request.account ? { account: request.account } : {}),
		...(request.label ? { label: request.label } : {}),
		...(request.enabled !== undefined ? { enabled: request.enabled } : {}),
	}
	return callRuntimeJson(controller, request.action, params, context?.signal)
}

export async function setProjectHealing(
	controller: IController,
	request: BooleanRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "project.healing", { enabled: request.value }, context?.signal)
}

export async function clearProjectOutput(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "project.clearOutput", {}, context?.signal)
}

export async function listSkillsDag(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "skills.dag", {}, context?.signal)
}

export async function lintSkills(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "skills.lint", {}, context?.signal)
}

export async function getGitBranches(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "git.branchList", {}, context?.signal)
}

export async function stageGitFiles(
	controller: IController,
	request: StringArrayRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const paths = (request.value ?? []).map((p) => p.trim()).filter(Boolean)
	if (paths.length === 0) {
		return callRuntimeJson(controller, "git.stage", { all: true }, context?.signal)
	}
	if (paths.length === 1) {
		return callRuntimeJson(controller, "git.stage", { path: paths[0] }, context?.signal)
	}
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return RuntimeJsonResponse.create({ ok: false, json: "{}", error: "heav3ns-micro runtime is unavailable" })
	}
	try {
		for (const p of paths) {
			await rt.request("git.stage", { path: p }, { signal: context?.signal })
		}
		return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify({ ok: true, staged: paths.length }) })
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function commitGitChanges(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "git.commit", { message: request.value }, context?.signal)
}

export async function generateCommitMessage(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "git.generateCommitMessage", {}, context?.signal)
}
