import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { RuntimeJsonResponse } from "@shared/proto/dietcode/runtime";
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
];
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
]);
const BLOCKED_RAW_RPC_METHODS = new Set(["shutdown", "task.submit", "approval.resolve"]);
export function isAllowedRawRpcMethod(method) {
    if (!method || method.length > 96 || !/^[a-zA-Z0-9._-]+$/.test(method)) {
        return false;
    }
    if (BLOCKED_RAW_RPC_METHODS.has(method)) {
        return false;
    }
    if (ALLOWED_RAW_RPC_EXACT.has(method)) {
        return true;
    }
    return ALLOWED_RAW_RPC_PREFIXES.some((prefix) => method.startsWith(prefix));
}
export function parseJsonObject(raw) {
    if (!raw.trim()) {
        return {};
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, "Invalid JSON payload");
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, "Expected JSON object");
    }
    return parsed;
}
export async function callRuntimeJson(controller, method, params = {}, signal) {
    const rt = await controller.ensureRuntime();
    if (!rt) {
        return RuntimeJsonResponse.create({
            ok: false,
            json: "{}",
            error: "heav3ns-micro runtime is unavailable",
        });
    }
    try {
        const res = await rt.request(method, params, { signal });
        return RuntimeJsonResponse.create({
            ok: true,
            json: JSON.stringify(res ?? {}),
        });
    }
    catch (error) {
        return RuntimeJsonResponse.create({
            ok: false,
            json: "{}",
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
//# sourceMappingURL=helpers.js.map