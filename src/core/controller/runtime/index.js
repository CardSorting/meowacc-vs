/** [LAYER: CORE] */
import { resolveExecutionPosture } from "@core/controller/providerMapping";
import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { RuntimeJsonResponse, } from "@shared/proto/dietcode/runtime";
import { callRuntimeJson, isAllowedRawRpcMethod, parseJsonObject } from "./helpers";
export { cancelAllTasks, clearProjectOutput, commitGitChanges, configureHygiene, editQueuedTask, generateCommitMessage, getContextHistory, getGitBranches, getSoulStatus, lintSkills, listCodexAccounts, listProjectTasks, listSkillsDag, listSwarmHistory, moveProjectTask, mutateCodexAccount, reconcileSwarmFormation, removeQueuedTask, resumeTask, setProjectHealing, stageGitFiles, updateSwarmSettings, } from "./extended";
export { cancelMeowAccDeviceFlow, completeOnboarding, getExecutionTelemetry, getOnboardingStatus, setTelemetryOptIn, signInMeowAcc, signOutMeowAcc, startMeowAccDeviceFlow, switchMeowAccWorkspace, syncMeowAccEntitlement, } from "./onboardingAndTelemetry";
export { forgeSkill, getGitHubStatus, getSwarmStream, inspectRuntimeState, repairProject, runBrowserAction, runComputerAction, runFlightTest, runGitRemoteAction, runSpatialAction, setTaskDeferral, } from "./automationAndParity";
export async function subscribeToRuntimeEvents(controller, _request, responseStream, requestId, context) {
    await controller.runtimeEventsSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function getRuntimeHealth(controller, _request) {
    const health = controller.runtime?.getHealth() ?? {
        running: false,
        binaryPath: "",
        workspacePath: "",
        uptimeMs: 0,
        crashCount: 0,
        restartEpoch: 0,
        stderrTail: [],
        capabilities: [],
    };
    return RuntimeJsonResponse.create({
        ok: true,
        json: JSON.stringify({
            ...health,
            posture: controller.getActivePosture(),
        }),
    });
}
export async function getRuntimeSnapshot(controller, _request, context) {
    return callRuntimeJson(controller, "snapshot", {}, context?.signal);
}
export async function setPosture(controller, request) {
    const posture = resolveExecutionPosture("act", false, false, request.posture);
    const updated = await controller.setActivePosture(posture);
    return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify({ posture: updated }) });
}
export async function stepPosture(controller, _request) {
    const updated = await controller.stepActivePosture();
    return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify({ posture: updated }) });
}
export async function listProfiles(controller, _request, context) {
    return callRuntimeJson(controller, "profile.list", {}, context?.signal);
}
export async function setProfile(controller, request, context) {
    const res = await callRuntimeJson(controller, "profile.set", { id: request.value }, context?.signal);
    if (res.ok && res.json) {
        try {
            const parsed = JSON.parse(res.json);
            if (parsed.posture) {
                await controller.syncPostureFromRuntime(resolveExecutionPosture("act", false, false, parsed.posture));
            }
        }
        catch {
            // Ignore malformed profile JSON
        }
    }
    return res;
}
export async function listReceipts(controller, _request, context) {
    return callRuntimeJson(controller, "receipts.list", {}, context?.signal);
}
export async function undoLastTurn(controller, _request, context) {
    const res = await callRuntimeJson(controller, "turn.undo", {}, context?.signal);
    if (res.ok) {
        await controller.broadcastState();
    }
    return res;
}
export async function previewRequest(controller, _request, context) {
    return callRuntimeJson(controller, "request.preview", {}, context?.signal);
}
export async function inspectContext(controller, _request, context) {
    return callRuntimeJson(controller, "context.inspect", {}, context?.signal);
}
export async function inspectPrompt(controller, _request, context) {
    return callRuntimeJson(controller, "prompt.inspect", {}, context?.signal);
}
export async function sideQuery(controller, request, context) {
    return callRuntimeJson(controller, "side.query", { question: request.value }, context?.signal);
}
export async function listMemory(controller, _request, context) {
    return callRuntimeJson(controller, "memory.list", {}, context?.signal);
}
export async function readMemory(controller, request, context) {
    return callRuntimeJson(controller, "memory.read", { id: request.value }, context?.signal);
}
export async function writeMemory(controller, request, context) {
    return callRuntimeJson(controller, "memory.write", { key: request.key, value: request.content }, context?.signal);
}
export async function removeMemory(controller, request, context) {
    return callRuntimeJson(controller, "memory.remove", { id: request.value }, context?.signal);
}
export async function runSpiderCheck(controller, request, context) {
    const res = await callRuntimeJson(controller, "spider.check", { paths: request.value ?? [] }, context?.signal);
    if (res.ok && res.json) {
        try {
            const report = JSON.parse(res.json);
            await controller.emitSpiderReport(report);
        }
        catch {
            // Ignore malformed report JSON
        }
    }
    return res;
}
export async function runJoyCommand(controller, request, context) {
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
    ]);
    if (!allowed.has(request.command)) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Unsupported JOY command: ${request.command}`);
    }
    const res = await callRuntimeJson(controller, request.command, parseJsonObject(request.paramsJson), context?.signal);
    if (res.ok && res.json && (request.command === "joy.check" || request.command === "joy.trust")) {
        try {
            const parsed = JSON.parse(res.json);
            const findings = parsed.findings ?? parsed.violations ?? parsed.issues ?? [];
            await controller.emitSpiderReport({
                ...parsed,
                findings,
            });
        }
        catch {
            // ignore malformed report JSON
        }
    }
    return res;
}
export async function runCiGate(controller, _request, context) {
    return callRuntimeJson(controller, "ci_gate.run", {}, context?.signal);
}
export async function getHygieneStatus(controller, _request, context) {
    return callRuntimeJson(controller, "hygiene.status", {}, context?.signal);
}
export async function runHygieneSweep(controller, request, context) {
    return callRuntimeJson(controller, request.value ? "hygiene.sweep" : "hygiene.audit", {}, context?.signal);
}
export async function listCheckpoints(controller, _request, context) {
    return callRuntimeJson(controller, "checkpoint.list", {}, context?.signal);
}
export async function previewCheckpoint(controller, request, context) {
    return callRuntimeJson(controller, "checkpoint.preview", { id: request.value }, context?.signal);
}
export async function restoreCheckpoint(controller, request, context) {
    const res = await callRuntimeJson(controller, "checkpoint.restore", { id: request.value }, context?.signal);
    if (res.ok) {
        await controller.broadcastState();
    }
    return res;
}
export async function flagCheckpoint(controller, request, context) {
    return callRuntimeJson(controller, "checkpoint.flag", { id: request.checkpointId, flagged: request.flagged }, context?.signal);
}
export async function discoverProject(controller, _request, context) {
    return callRuntimeJson(controller, "project.discover", {}, context?.signal);
}
export async function getProjectStatus(controller, _request, context) {
    return callRuntimeJson(controller, "project.status", {}, context?.signal);
}
export async function startProject(controller, request, context) {
    return callRuntimeJson(controller, "project.start", { id: request.targetId, ...(request.revision ? { revision: request.revision } : {}) }, context?.signal);
}
export async function stopProject(controller, _request, context) {
    return callRuntimeJson(controller, "project.stop", {}, context?.signal);
}
export async function configureProject(controller, request, context) {
    return callRuntimeJson(controller, "project.configure", {
        command: request.command,
        cwd: request.cwd,
        ...(request.preview ? { preview: request.preview } : {}),
    }, context?.signal);
}
export async function classifySwarm(controller, request, context) {
    return callRuntimeJson(controller, "agentSwarm.classify", { objective: request.value, task: request.value }, context?.signal);
}
export async function runSwarmFormation(controller, request, context) {
    return callRuntimeJson(controller, "agentSwarm.form", { objective: request.objective, ...parseJsonObject(request.paramsJson) }, context?.signal);
}
export async function getSwarmStatus(controller, request, context) {
    return callRuntimeJson(controller, "agentSwarm.formStatus", { id: request.value }, context?.signal);
}
export async function listProviders(controller, _request, context) {
    return callRuntimeJson(controller, "providers.list", {}, context?.signal);
}
export async function discoverProviderModels(controller, request, context) {
    return callRuntimeJson(controller, request.refresh ? "models.refresh" : "models.discover", { provider: request.provider, refresh: request.refresh }, context?.signal);
}
export async function getMeowAccSummary(controller, request, context) {
    return callRuntimeJson(controller, "meowaccStatus", { sync: request.value }, context?.signal);
}
export async function getCreditWatch(controller, request, context) {
    return callRuntimeJson(controller, "meowaccCreditWatch", request.value ? { provider: request.value } : {}, context?.signal);
}
export async function getHarnessTrends(controller, request, context) {
    return callRuntimeJson(controller, "meowaccHarnessTrends", request.value ? parseJsonObject(request.value) : {}, context?.signal);
}
export async function invokeRawRpc(controller, request, context) {
    if (!isAllowedRawRpcMethod(request.method)) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Disallowed or invalid raw RPC method: "${request.method}"`);
    }
    return callRuntimeJson(controller, request.method, parseJsonObject(request.paramsJson), context?.signal);
}
//# sourceMappingURL=index.js.map