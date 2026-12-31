/** [LAYER: CORE] */
import {
	fetchCreditWatchUnified,
	fetchHarnessTrendsUnified,
	fetchMeowAccEntitlementUnified,
} from "@core/controller/meowaccTransportBridge"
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

import {
	callRuntimeJson,
	isAllowedRawRpcMethod,
	makeStringArgRuntimeHandler,
	parseJsonObject,
} from "./helpers"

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

export { controlVoiceCapture } from "./controlVoiceCapture"
export { transcribeAudio } from "./transcribeAudio"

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

export const sideQuery = makeStringArgRuntimeHandler("side.query", (value) => ({ question: value }))

export async function listMemory(
	controller: IController,
	_request: EmptyRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	return callRuntimeJson(controller, "memory.list", {}, context?.signal)
}

export const readMemory = makeStringArgRuntimeHandler("memory.read", (value) => ({ id: value }))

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

export const removeMemory = makeStringArgRuntimeHandler("memory.remove", (value) => ({ id: value }))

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

export const previewCheckpoint = makeStringArgRuntimeHandler("checkpoint.preview", (value) => ({ id: value }))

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

export const classifySwarm = makeStringArgRuntimeHandler("agentSwarm.classify", (value) => ({
	objective: value,
	task: value,
}))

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

export const getSwarmStatus = makeStringArgRuntimeHandler("agentSwarm.formStatus", (value) => ({ id: value }))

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
	try {
		const summary = await fetchMeowAccEntitlementUnified(controller, {
			sync: Boolean(request.value),
			signal: context?.signal,
			allowCachedFallback: !request.value,
		})
		if (summary) {
			const normalized = await controller.applyMeowAccSummary(summary)
			return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) })
		}
		return RuntimeJsonResponse.create({
			ok: true,
			json: JSON.stringify(controller.meowaccSession.getStatus()),
		})
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: JSON.stringify(controller.meowaccSession.getStatus()),
			error: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function getCreditWatch(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const data = await fetchCreditWatchUnified(controller, {
		provider: request.value || undefined,
		signal: context?.signal,
	})
	return RuntimeJsonResponse.create({
		ok: data !== null,
		json: JSON.stringify(data ?? {}),
		...(data === null ? { error: "CreditWatch data unavailable" } : {}),
	})
}

export async function getHarnessTrends(
	controller: IController,
	request: StringRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const query = request.value ? parseJsonObject(request.value) : undefined
	const data = await fetchHarnessTrendsUnified(controller, {
		query,
		signal: context?.signal,
	})
	return RuntimeJsonResponse.create({
		ok: data !== null,
		json: JSON.stringify(data ?? {}),
		...(data === null ? { error: "Harness trends unavailable" } : {}),
	})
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
