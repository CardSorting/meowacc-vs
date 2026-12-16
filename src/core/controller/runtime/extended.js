import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { RuntimeJsonResponse } from "@shared/proto/dietcode/runtime";
import { callRuntimeJson, parseJsonObject } from "./helpers";
const ALLOWED_CODEX_MUTATIONS = new Set([
    "switch",
    "rename",
    "remove",
    "clearLimit",
    "setAuto",
    "signIn",
    "cancel",
    "signOut",
]);
export async function editQueuedTask(controller, request, context) {
    return callRuntimeJson(controller, "task.edit", { id: request.taskId, text: request.text }, context?.signal);
}
export async function removeQueuedTask(controller, request, context) {
    return callRuntimeJson(controller, "task.remove", { id: request.value }, context?.signal);
}
export async function cancelAllTasks(controller, _request, context) {
    return callRuntimeJson(controller, "task.cancelAll", {}, context?.signal);
}
export async function resumeTask(controller, request, context) {
    return callRuntimeJson(controller, "task.resume", { id: request.value }, context?.signal);
}
export async function listProjectTasks(controller, _request, context) {
    return callRuntimeJson(controller, "project.tasks.list", {}, context?.signal);
}
export async function moveProjectTask(controller, request, context) {
    return callRuntimeJson(controller, "project.tasks.move", {
        id: request.taskId,
        column: request.column,
        ...(request.index !== undefined ? { index: request.index } : {}),
    }, context?.signal);
}
export async function listSwarmHistory(controller, _request, context) {
    return callRuntimeJson(controller, "agentSwarm.formHistory", {}, context?.signal);
}
export async function reconcileSwarmFormation(controller, request, context) {
    return callRuntimeJson(controller, "agentSwarm.formReconcile", { formationId: request.value, id: request.value }, context?.signal);
}
export async function updateSwarmSettings(controller, request, context) {
    return callRuntimeJson(controller, "agentSwarm.settings", parseJsonObject(request.paramsJson), context?.signal);
}
export async function getContextHistory(controller, _request, context) {
    return callRuntimeJson(controller, "context.history", {}, context?.signal);
}
export async function configureHygiene(controller, request, context) {
    return callRuntimeJson(controller, "hygiene.configure", parseJsonObject(request.paramsJson), context?.signal);
}
export async function getSoulStatus(controller, _request, context) {
    return callRuntimeJson(controller, "soul.status", {}, context?.signal);
}
export async function listCodexAccounts(controller, _request, context) {
    return callRuntimeJson(controller, "accounts", {}, context?.signal);
}
export async function mutateCodexAccount(controller, request, context) {
    if (!ALLOWED_CODEX_MUTATIONS.has(request.action)) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Unsupported Codex account action: "${request.action}"`);
    }
    const params = {
        ...(request.account ? { account: request.account } : {}),
        ...(request.label ? { label: request.label } : {}),
        ...(request.enabled !== undefined ? { enabled: request.enabled } : {}),
    };
    return callRuntimeJson(controller, request.action, params, context?.signal);
}
export async function setProjectHealing(controller, request, context) {
    return callRuntimeJson(controller, "project.healing", { enabled: request.value }, context?.signal);
}
export async function clearProjectOutput(controller, _request, context) {
    return callRuntimeJson(controller, "project.clearOutput", {}, context?.signal);
}
export async function listSkillsDag(controller, _request, context) {
    return callRuntimeJson(controller, "skills.dag", {}, context?.signal);
}
export async function lintSkills(controller, _request, context) {
    return callRuntimeJson(controller, "skills.lint", {}, context?.signal);
}
export async function getGitBranches(controller, _request, context) {
    return callRuntimeJson(controller, "git.branchList", {}, context?.signal);
}
export async function stageGitFiles(controller, request, context) {
    const paths = (request.value ?? []).map((p) => p.trim()).filter(Boolean);
    if (paths.length === 0) {
        return callRuntimeJson(controller, "git.stage", { all: true }, context?.signal);
    }
    if (paths.length === 1) {
        return callRuntimeJson(controller, "git.stage", { path: paths[0] }, context?.signal);
    }
    const rt = await controller.ensureRuntime();
    if (!rt) {
        return RuntimeJsonResponse.create({ ok: false, json: "{}", error: "heav3ns-micro runtime is unavailable" });
    }
    try {
        for (const p of paths) {
            await rt.request("git.stage", { path: p }, { signal: context?.signal });
        }
        return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify({ ok: true, staged: paths.length }) });
    }
    catch (error) {
        return RuntimeJsonResponse.create({
            ok: false,
            json: "{}",
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
export async function commitGitChanges(controller, request, context) {
    return callRuntimeJson(controller, "git.commit", { message: request.value }, context?.signal);
}
export async function generateCommitMessage(controller, _request, context) {
    return callRuntimeJson(controller, "git.generateCommitMessage", {}, context?.signal);
}
//# sourceMappingURL=extended.js.map