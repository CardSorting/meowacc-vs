/** [LAYER: CORE] */
import { resolveExecutionPosture } from "@core/controller/providerMapping"
import { subscribeControllerStream } from "@core/controller/rpcHelpers"
import type { IController } from "@core/controller/types"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import type { SpiderCheckReport } from "@domain/runtime-types"
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import type { BooleanRequest, EmptyRequest, StringArrayRequest, StringRequest } from "@shared/proto/dietcode/common"
import {
	type CheckpointFlagRequest,
	type DiscoverModelsRequest,
	type JoyCommandRequest,
	type MemoryWriteRequest,
	type ProjectConfigureRequest,
	type ProjectStartRequest,
	type RawRpcRequest,
	type RuntimeEventMessage,
	RuntimeJsonResponse,
	type SetPostureRequest,
	type SwarmFormationRequest,
} from "@shared/proto/dietcode/runtime"

import { callRuntimeJson, isAllowedRawRpcMethod, parseJsonObject } from "./helpers"

export {
	cancelAllTasks,
	clearProjectOutput,
	commitGitChanges,
	configureHygiene,
	editQueuedTask,
	generateCommitMessage,
	getContextHistory,
	getGitBranches,
	getSoulStatus,
	lintSkills,
	listCodexAccounts,
	listProjectTasks,
	listSkillsDag,
	listSwarmHistory,
	moveProjectTask,
	mutateCodexAccount,
	reconcileSwarmFormation,
	removeQueuedTask,
	resumeTask,
	setProjectHealing,
	stageGitFiles,
	updateSwarmSettings,
} from "./extended"

export {
	cancelMeowAccDeviceFlow,
	completeOnboarding,
	getExecutionTelemetry,
	getOnboardingStatus,
	setTelemetryOptIn,
	signInMeowAcc,
	signOutMeowAcc,
	startMeowAccDeviceFlow,
	switchMeowAccWorkspace,
	syncMeowAccEntitlement,
} from "./onboardingAndTelemetry"

export {
	forgeSkill,
	getGitHubStatus,
	getSwarmStream,
	inspectRuntimeState,
	repairProject,
	runBrowserAction,
	runComputerAction,
	runFlightTest,
	runGitRemoteAction,
	runSpatialAction,
	setTaskDeferral,
} from "./automationAndParity"

export async function subscribeToRuntimeEvents(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<RuntimeEventMessage>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await subscribeControllerStream(controller, controller.runtimeEventsSubscriptions, responseStream, undefined, requestId, context)
}

export async function getRuntimeHealth(
	controller: IController,
	_request: EmptyRequest,
): Promise<RuntimeJsonResponse> {
	const health = controller.runtime?.getHealth() ?? {
		running: false,
		binaryPath: "",
		workspacePath: "",
		uptimeMs: 0,
		crashCount: 0,
		restartEpoch: 0,
		stderrTail: [],
		capabilities: [],
	}
	return RuntimeJsonResponse.create({
		ok: true,
		json: JSON.stringify({
			...health,
			posture: controller.getActivePosture(),
		}),
	})
}

export async function getRuntimeSnapshot(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "snapshot", {}, context?.signal)
}

export async function setPosture(controller: IController, request: SetPostureRequest): Promise<RuntimeJsonResponse> {
	const posture = resolveExecutionPosture("act", false, false, request.posture)
	const updated = await controller.setActivePosture(posture)
	return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify({ posture: updated }) })
}

export async function stepPosture(controller: IController, _request: EmptyRequest): Promise<RuntimeJsonResponse> {
	const updated = await controller.stepActivePosture()
	return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify({ posture: updated }) })
}

export async function listProfiles(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "profile.list", {}, context?.signal)
}

export async function setProfile(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const res = await callRuntimeJson(controller, "profile.set", { id: request.value }, context?.signal)
	if (res.ok && res.json) {
		try {
			const parsed = JSON.parse(res.json) as { posture?: string }
			if (parsed.posture) {
				await controller.syncPostureFromRuntime(resolveExecutionPosture("act", false, false, parsed.posture))
			}
		} catch {
			// Ignore malformed profile JSON
		}
	}
	return res
}

export async function listReceipts(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "receipts.list", {}, context?.signal)
}

export async function undoLastTurn(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const res = await callRuntimeJson(controller, "turn.undo", {}, context?.signal)
	if (res.ok) {
		await controller.broadcastState()
	}
	return res
}

export async function previewRequest(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "request.preview", {}, context?.signal)
}

export async function inspectContext(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "context.inspect", {}, context?.signal)
}

export async function inspectPrompt(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "prompt.inspect", {}, context?.signal)
}

export async function sideQuery(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "side.query", { question: request.value }, context?.signal)
}

export async function listMemory(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "memory.list", {}, context?.signal)
}

export async function readMemory(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "memory.read", { id: request.value }, context?.signal)
}

export async function writeMemory(
	controller: IController,
	request: MemoryWriteRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"memory.write",
		{ key: request.key, value: request.content },
		context?.signal,
	)
}

export async function removeMemory(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "memory.remove", { id: request.value }, context?.signal)
}

export async function runSpiderCheck(
	controller: IController,
	request: StringArrayRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const res = await callRuntimeJson(controller, "spider.check", { paths: request.value ?? [] }, context?.signal)
	if (res.ok && res.json) {
		try {
			const report = JSON.parse(res.json) as SpiderCheckReport
			await controller.emitSpiderReport(report)
		} catch {
			// Ignore malformed report JSON
		}
	}
	return res
}

export async function runJoyCommand(
	controller: IController,
	request: JoyCommandRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const allowed = new Set([
		"joy.check",
		"joy.docsCheck",
		"joy.trust",
		"joy.doctor",
		"joy.init",
		"joy.visual",
		"joy.heal",
		"joy.arch",
		"joy.sweep",
		"joy.explain",
		"joy.skills",
	])
	if (!allowed.has(request.command)) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Unsupported JOY command: ${request.command}`)
	}
	const res = await callRuntimeJson(controller, request.command, parseJsonObject(request.paramsJson), context?.signal)
	if (res.ok && res.json && (request.command === "joy.check" || request.command === "joy.trust")) {
		try {
			const parsed = JSON.parse(res.json) as SpiderCheckReport & {
				violations?: SpiderCheckReport["findings"]
				issues?: SpiderCheckReport["findings"]
			}
			const findings = parsed.findings ?? parsed.violations ?? parsed.issues ?? []
			await controller.emitSpiderReport({
				...parsed,
				findings,
			})
		} catch {
			// ignore malformed report JSON
		}
	}
	return res
}

export async function runCiGate(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "ci_gate.run", {}, context?.signal)
}

export async function getHygieneStatus(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "hygiene.status", {}, context?.signal)
}

export async function runHygieneSweep(
	controller: IController,
	request: BooleanRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		request.value ? "hygiene.sweep" : "hygiene.audit",
		{},
		context?.signal,
	)
}

export async function listCheckpoints(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "checkpoint.list", {}, context?.signal)
}

export async function previewCheckpoint(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "checkpoint.preview", { id: request.value }, context?.signal)
}

export async function restoreCheckpoint(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const res = await callRuntimeJson(controller, "checkpoint.restore", { id: request.value }, context?.signal)
	if (res.ok) {
		await controller.broadcastState()
	}
	return res
}

export async function flagCheckpoint(
	controller: IController,
	request: CheckpointFlagRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"checkpoint.flag",
		{ id: request.checkpointId, flagged: request.flagged },
		context?.signal,
	)
}

export async function discoverProject(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "project.discover", {}, context?.signal)
}

export async function getProjectStatus(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "project.status", {}, context?.signal)
}

export async function startProject(
	controller: IController,
	request: ProjectStartRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"project.start",
		{ id: request.targetId, ...(request.revision ? { revision: request.revision } : {}) },
		context?.signal,
	)
}

export async function stopProject(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "project.stop", {}, context?.signal)
}

export async function configureProject(
	controller: IController,
	request: ProjectConfigureRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"project.configure",
		{
			command: request.command,
			cwd: request.cwd,
			...(request.preview ? { preview: request.preview } : {}),
		},
		context?.signal,
	)
}

export async function classifySwarm(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"agentSwarm.classify",
		{ objective: request.value, task: request.value },
		context?.signal,
	)
}

export async function runSwarmFormation(
	controller: IController,
	request: SwarmFormationRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"agentSwarm.form",
		{ objective: request.objective, ...parseJsonObject(request.paramsJson) },
		context?.signal,
	)
}

export async function getSwarmStatus(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "agentSwarm.formStatus", { id: request.value }, context?.signal)
}

export async function listProviders(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "providers.list", {}, context?.signal)
}

export async function discoverProviderModels(
	controller: IController,
	request: DiscoverModelsRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		request.refresh ? "models.refresh" : "models.discover",
		{ provider: request.provider, refresh: request.refresh },
		context?.signal,
	)
}

export async function getMeowAccSummary(
	controller: IController,
	request: BooleanRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "meowaccStatus", { sync: request.value }, context?.signal)
}

export async function getCreditWatch(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"meowaccCreditWatch",
		request.value ? { provider: request.value } : {},
		context?.signal,
	)
}

export async function getHarnessTrends(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(
		controller,
		"meowaccHarnessTrends",
		request.value ? parseJsonObject(request.value) : {},
		context?.signal,
	)
}

export async function invokeRawRpc(
	controller: IController,
	request: RawRpcRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	if (!isAllowedRawRpcMethod(request.method)) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Disallowed or invalid raw RPC method: "${request.method}"`)
	}
	return callRuntimeJson(controller, request.method, parseJsonObject(request.paramsJson), context?.signal)
}
