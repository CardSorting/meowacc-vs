const MAX_PLAUSIBLE_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const LIVE_RUN_STATES = new Set(["running", "cancelling", "awaiting_approval", "queued", "initializing"]);
const TERMINAL_PHASES = new Set(["completed", "failed", "cancelled", "interrupted"]);
const LIVE_WORK_PHASES = new Set(["queued", "initializing", "running", "waiting", "verifying"]);
const VERIFYING_TOOLS = new Set(["workspace_check", "workspace_verification", "spider_check", "joy_check"]);
const INSPECTING_TOOLS = new Set([
    "read_file",
    "view_file",
    "list_dir",
    "grep_search",
    "find_files",
    "find_files_by_pattern",
]);
const IMPLEMENTING_TOOLS = new Set([
    "edit_file",
    "write_file",
    "apply_patch",
    "replace_file_content",
    "run_command",
    "env_execute_command",
]);
function positiveNumber(value) {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}
function nonNegativeNumber(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}
function normalizeEpochMs(raw, nowMs) {
    if (raw === undefined || !Number.isFinite(raw) || raw <= 0)
        return undefined;
    if (raw >= 1_000_000_000 && raw < 10_000_000_000 && nowMs >= 100_000_000_000) {
        return raw * 1000;
    }
    return raw;
}
function plausibleDelta(start, end) {
    if (start === undefined || !Number.isFinite(start) || !Number.isFinite(end) || end < start)
        return undefined;
    const delta = end - start;
    return delta <= MAX_PLAUSIBLE_DURATION_MS ? delta : undefined;
}
export function formatDurationMs(ms) {
    if (!Number.isFinite(ms) || ms < 0)
        return "—";
    const seconds = ms / 1000;
    if (seconds < 1)
        return `${Math.round(ms)}ms`;
    if (seconds < 60)
        return `${seconds.toFixed(1)}s`;
    const totalSecs = Math.floor(seconds);
    const mins = Math.floor(totalSecs / 60);
    const remSecs = totalSecs % 60;
    if (mins < 60)
        return `${mins}m ${remSecs}s`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hours}h ${remMins}m`;
}
export function formatCompactTimingSummary(timing, phase) {
    const parts = [];
    if (timing.totalElapsedMs !== undefined && timing.totalElapsedMs >= 0) {
        const prefix = TERMINAL_PHASES.has(phase) ? "Total" : "Elapsed";
        parts.push(`${prefix} ${formatDurationMs(timing.totalElapsedMs)}`);
    }
    if (timing.queueMs !== undefined && timing.queueMs >= 250) {
        parts.push(`Queued ${formatDurationMs(timing.queueMs)}`);
    }
    if (timing.externalWaitMs !== undefined && timing.externalWaitMs >= 250) {
        parts.push(`Provider wait ${formatDurationMs(timing.externalWaitMs)}`);
    }
    if (timing.toolExecMs !== undefined && timing.toolExecMs >= 100) {
        parts.push(`Tools ${formatDurationMs(timing.toolExecMs)}`);
    }
    if (timing.approvalWaitMs !== undefined && timing.approvalWaitMs >= 500) {
        parts.push(`Review wait ${formatDurationMs(timing.approvalWaitMs)}`);
    }
    if (LIVE_WORK_PHASES.has(phase) &&
        timing.timeSinceMeaningfulActivityMs !== undefined &&
        timing.timeSinceMeaningfulActivityMs >= 15_000) {
        parts.push(`Quiet ${formatDurationMs(timing.timeSinceMeaningfulActivityMs)}`);
    }
    return parts.join(" · ");
}
export function formatDetailedTimingSummary(timing) {
    const lines = [];
    if (timing.totalElapsedMs !== undefined)
        lines.push(`Total elapsed: ${formatDurationMs(timing.totalElapsedMs)}`);
    if (timing.queueMs !== undefined)
        lines.push(`Queue wait: ${formatDurationMs(timing.queueMs)}`);
    if (timing.processingMs !== undefined)
        lines.push(`Local orchestration: ${formatDurationMs(timing.processingMs)}`);
    if (timing.toolExecMs !== undefined)
        lines.push(`Tool execution: ${formatDurationMs(timing.toolExecMs)}`);
    if (timing.externalWaitMs !== undefined)
        lines.push(`External provider wait: ${formatDurationMs(timing.externalWaitMs)}`);
    if (timing.approvalWaitMs !== undefined && timing.approvalWaitMs > 0) {
        lines.push(`Approval wait: ${formatDurationMs(timing.approvalWaitMs)}`);
    }
    if (timing.timeSinceMeaningfulActivityMs !== undefined) {
        lines.push(`Since last recorded activity: ${formatDurationMs(timing.timeSinceMeaningfulActivityMs)}`);
    }
    return lines.length === 0 ? "No timing recorded yet." : lines.join("\n");
}
function preferredRun(runs) {
    if (runs.length === 0)
        return undefined;
    const active = runs.find((r) => LIVE_RUN_STATES.has((r.state ?? "").toLowerCase()));
    if (active)
        return active;
    return runs[runs.length - 1];
}
function extractTiming(run, activities, rawState, nowMs) {
    const t = run.timing;
    const orch = run.receipt?.orchestration;
    const submittedAtMs = normalizeEpochMs(positiveNumber(t?.submittedAtMs) ?? positiveNumber(run.submittedAt) ?? positiveNumber(run.createdAt), nowMs);
    const dispatchedAtMs = normalizeEpochMs(positiveNumber(t?.dispatchedAtMs) ?? positiveNumber(run.dispatchedAt) ?? positiveNumber(run.startedAt), nowMs);
    const finishedAtMs = normalizeEpochMs(positiveNumber(t?.finishedAtMs) ?? positiveNumber(run.finishedAt), nowMs);
    let queueMs;
    const explicitQ = nonNegativeNumber(t?.queueMs) ?? nonNegativeNumber(run.queueMs);
    if (explicitQ !== undefined && explicitQ <= MAX_PLAUSIBLE_DURATION_MS) {
        queueMs = explicitQ;
    }
    else if (submittedAtMs !== undefined && dispatchedAtMs !== undefined) {
        queueMs = plausibleDelta(submittedAtMs, dispatchedAtMs);
    }
    else if (rawState === "queued" && submittedAtMs !== undefined) {
        queueMs = plausibleDelta(submittedAtMs, nowMs);
    }
    const processingMs = nonNegativeNumber(t?.processingMs) ?? nonNegativeNumber(orch?.orchestrationMs);
    let toolExecMs = nonNegativeNumber(t?.toolExecMs) ?? nonNegativeNumber(orch?.toolExecMs);
    if (toolExecMs === undefined) {
        let sum = 0;
        for (const act of activities) {
            if (act.metadata?.scope !== "turn" && typeof act.elapsedMs === "number" && act.elapsedMs > 0) {
                sum += act.elapsedMs;
            }
        }
        if (sum > 0)
            toolExecMs = sum;
    }
    const externalWaitMs = nonNegativeNumber(t?.externalWaitMs) ?? nonNegativeNumber(orch?.llmWaitMs);
    const approvalWaitMs = nonNegativeNumber(t?.approvalWaitMs) ?? nonNegativeNumber(orch?.approvalWaitMs);
    let totalElapsedMs;
    const explicitTotal = nonNegativeNumber(t?.totalElapsedMs);
    if (explicitTotal !== undefined && finishedAtMs !== undefined && explicitTotal <= MAX_PLAUSIBLE_DURATION_MS) {
        totalElapsedMs = explicitTotal;
    }
    else {
        const anchor = dispatchedAtMs ?? submittedAtMs;
        if (anchor !== undefined) {
            totalElapsedMs = plausibleDelta(anchor, finishedAtMs ?? nowMs);
        }
    }
    let latestActTs = 0;
    for (const act of activities) {
        if (typeof act.timestamp === "number" && act.timestamp > latestActTs) {
            latestActTs = act.timestamp;
        }
    }
    const lastActTs = normalizeEpochMs(positiveNumber(t?.lastMeaningfulActivityAtMs) ??
        positiveNumber(run.lastMeaningfulActivityAt) ??
        (latestActTs > 0 ? latestActTs : undefined) ??
        dispatchedAtMs ??
        submittedAtMs, nowMs);
    const timeSinceMeaningfulActivityMs = lastActTs !== undefined ? plausibleDelta(lastActTs, finishedAtMs ?? nowMs) : undefined;
    return {
        submittedAtMs,
        dispatchedAtMs,
        finishedAtMs,
        queueMs,
        processingMs,
        toolExecMs,
        externalWaitMs,
        approvalWaitMs,
        totalElapsedMs,
        timeSinceMeaningfulActivityMs,
    };
}
function isCheckActivity(act) {
    const phase = (act.phase ?? "").toLowerCase();
    const op = (act.metadata?.operation ?? "").toLowerCase();
    return phase === "verifying" || op === "verify";
}
function isIssueActivity(act) {
    const status = (act.status ?? "").toLowerCase();
    return status === "failed" || status === "error" || status === "blocked";
}
function latestRelevantActivity(activities) {
    const nonTurnActive = activities.filter((a) => a.metadata?.scope !== "turn" && (a.status === "running" || a.status === "in_progress" || a.status === "started"));
    const pool = nonTurnActive.length > 0 ? nonTurnActive : activities;
    if (pool.length === 0)
        return undefined;
    return pool.reduce((best, cur) => ((cur.sequence ?? 0) >= (best.sequence ?? 0) ? cur : best));
}
function classifyLiveRunningActivity(latest, timing) {
    if (!latest) {
        const quietSec = Math.floor((timing.timeSinceMeaningfulActivityMs ?? 0) / 1000);
        const summary = quietSec >= 3
            ? `Waiting ${quietSec}s for the first runtime event — not claiming active tool execution yet.`
            : "Preparing execution environment and opening session.";
        return {
            phase: "initializing",
            kind: "initializing",
            headline: "Initializing",
            summary,
            detail: "Awaiting first verified activity event.",
            attention: false,
        };
    }
    const phaseStr = (latest.phase ?? "").toLowerCase();
    const op = (latest.metadata?.operation ?? "").toLowerCase();
    const source = (latest.metadata?.source ?? "").toLowerCase();
    const tool = (latest.metadata?.itemType ?? "").toLowerCase();
    const title = latest.message || latest.phase || "Working";
    const detail = latest.detail || "";
    const files = latest.metadata?.files ?? [];
    const quietNote = timing.timeSinceMeaningfulActivityMs !== undefined && timing.timeSinceMeaningfulActivityMs >= 25_000
        ? ` (quiet for ${Math.floor(timing.timeSinceMeaningfulActivityMs / 1000)}s — waiting externally)`
        : "";
    if (phaseStr === "connecting" || (phaseStr === "thinking" && source === "provider")) {
        return {
            phase: "waiting",
            kind: "waiting_external",
            headline: "Waiting on provider",
            summary: `Request sent to model provider; waiting for response stream${quietNote}.`,
            detail: title,
            attention: false,
        };
    }
    if (phaseStr === "verifying" || op === "verify" || VERIFYING_TOOLS.has(tool)) {
        return {
            phase: "verifying",
            kind: "testing",
            headline: "Verifying changes",
            summary: `${title}${quietNote}`,
            detail: detail || "Running verification checks.",
            attention: false,
        };
    }
    if (phaseStr === "planning" || phaseStr === "thinking") {
        return {
            phase: "running",
            kind: "planning",
            headline: "Planning approach",
            summary: `${title}${quietNote}`,
            detail: detail || "Structuring tool calls and edits.",
            attention: false,
        };
    }
    if (phaseStr === "inspecting" || op === "read" || op === "search" || INSPECTING_TOOLS.has(tool)) {
        return {
            phase: "running",
            kind: "inspecting",
            headline: "Inspecting workspace",
            summary: `${title}${quietNote}`,
            detail: files.length > 0 ? files.join(", ") : detail,
            attention: false,
        };
    }
    if (phaseStr === "writing" || op === "write" || op === "command" || IMPLEMENTING_TOOLS.has(tool)) {
        return {
            phase: "running",
            kind: "implementing",
            headline: "Implementing",
            summary: `${title}${quietNote}`,
            detail: files.length > 0 ? files.join(", ") : detail,
            attention: false,
        };
    }
    if (phaseStr === "responding") {
        return {
            phase: "running",
            kind: "implementing",
            headline: "Drafting summary",
            summary: "Compiling verified results for the conversation.",
            detail: title,
            attention: false,
        };
    }
    return {
        phase: "running",
        kind: "inspecting",
        headline: latest.phase || "Running",
        summary: `${title}${quietNote}`,
        detail,
        attention: false,
    };
}
function classifyRun(rawState, run, latest, activities, cancelRequested, hasApprovalRequest, timing) {
    if (hasApprovalRequest || rawState === "awaiting_approval") {
        const tool = run.approval?.tool ?? "operation";
        const reason = run.approval?.reason ?? "This action needs your explicit permission.";
        return {
            phase: "awaiting_input",
            kind: "awaiting_input",
            headline: "Review needed",
            summary: `Paused before running ${tool}. Allow or deny when ready.`,
            detail: reason,
            attention: true,
        };
    }
    if (cancelRequested || rawState === "cancelling") {
        return {
            phase: "cancelled",
            kind: "cancelled",
            headline: "Stopping safely",
            summary: "Waiting for the runtime to confirm the stopping boundary.",
            detail: "Existing workspace edits remain untouched.",
            attention: false,
        };
    }
    switch (rawState) {
        case "created":
            return {
                phase: "created",
                kind: "initializing",
                headline: "Instruction recorded",
                summary: "Accepted by the workspace runtime.",
                detail: "Awaiting dispatch.",
                attention: false,
            };
        case "queued":
            return {
                phase: "queued",
                kind: "queued",
                headline: "Queued up next",
                summary: "Waiting for the current task to finish. No work has started yet.",
                detail: "Queue order is preserved.",
                attention: false,
            };
        case "initializing":
            return {
                phase: "initializing",
                kind: "initializing",
                headline: "Initializing workspace",
                summary: "Preparing session context and snapshot state.",
                detail: "No file mutations have started yet.",
                attention: false,
            };
        case "completed": {
            const actionCount = activities.filter((a) => a.metadata?.scope !== "turn").length;
            const summary = actionCount > 0
                ? `Finished cleanly after ${actionCount} recorded ${actionCount === 1 ? "action" : "actions"}. Review changes before applying.`
                : "Response ready in the conversation.";
            return {
                phase: "completed",
                kind: "completed",
                headline: "Completed",
                summary,
                detail: formatCompactTimingSummary(timing, "completed"),
                attention: false,
            };
        }
        case "failed": {
            const errText = (run.error ?? "").trim();
            return {
                phase: "failed",
                kind: "failed",
                headline: "Execution failed",
                summary: "The run stopped with an error. Recorded work is preserved for inspection.",
                detail: errText ? errText.slice(0, 220) : "Check Walkthrough or Run Details for the recorded failure.",
                attention: true,
            };
        }
        case "cancelled":
            return {
                phase: "cancelled",
                kind: "cancelled",
                headline: "Stopped",
                summary: "Execution stopped cleanly. Existing edits are retained.",
                detail: "Send a follow-up whenever you want to continue.",
                attention: false,
            };
        case "interrupted":
        case "timed_out":
            return {
                phase: "interrupted",
                kind: "blocked",
                headline: rawState === "timed_out" ? "Timed out" : "Interrupted",
                summary: "The previous run did not finish. Recorded activity is preserved without auto-replay.",
                detail: "Inspect the last checkpoint or continue explicitly.",
                attention: true,
            };
        case "running":
            return classifyLiveRunningActivity(latest, timing);
        default:
            return {
                phase: "unknown",
                kind: "unknown",
                headline: "Status unconfirmed",
                summary: `The runtime reported an unrecognized state (${rawState}).`,
                detail: "Refresh or inspect Saved State for details.",
                attention: true,
            };
    }
}
export function projectExecutionTelemetry(input) {
    const nowMs = input.nowMs ?? Date.now();
    const queuedCount = input.runs.filter((r) => (r.state ?? "").toLowerCase() === "queued").length;
    if (input.uncertainSubmission) {
        const timing = {};
        return {
            workspaceId: input.workspaceId,
            workspaceName: input.workspaceName,
            runId: null,
            instructionPreview: "",
            lifecyclePhase: input.connected ? "unknown" : "disconnected",
            activityKind: input.connected ? "unknown" : "disconnected",
            timing,
            compactTimingSummary: "",
            detailedTimingSummary: formatDetailedTimingSummary(timing),
            narrativeHeadline: "Confirming previous submission",
            narrativeSummary: input.connected
                ? "Checking whether the runtime recorded your last instruction before accepting new work."
                : "Runtime disconnected while checking submission status. Reconnect to reconcile.",
            technicalDetail: "Submission acceptance is unconfirmed; nothing is replayed automatically.",
            connected: input.connected,
            queuedCount,
            observedActivityCount: 0,
            completedChecksCount: 0,
            failedChecksCount: 0,
            requiresUserAttention: true,
            isUncertain: true,
            isLiveWork: false,
            isStalled: false,
            updatedAtMs: nowMs,
        };
    }
    if (input.pendingSubmission) {
        const timing = {};
        return {
            workspaceId: input.workspaceId,
            workspaceName: input.workspaceName,
            runId: null,
            instructionPreview: "",
            lifecyclePhase: "created",
            activityKind: "initializing",
            timing,
            compactTimingSummary: "",
            detailedTimingSummary: formatDetailedTimingSummary(timing),
            narrativeHeadline: "Submitting instruction",
            narrativeSummary: "Handing your request to the local runtime.",
            technicalDetail: "Awaiting runtime acceptance frame.",
            connected: input.connected,
            queuedCount,
            observedActivityCount: 0,
            completedChecksCount: 0,
            failedChecksCount: 0,
            requiresUserAttention: false,
            isUncertain: false,
            isLiveWork: true,
            isStalled: false,
            updatedAtMs: nowMs,
        };
    }
    const run = preferredRun(input.runs);
    if (!run) {
        const phase = input.connected ? "created" : "disconnected";
        const timing = {};
        return {
            workspaceId: input.workspaceId,
            workspaceName: input.workspaceName,
            runId: null,
            instructionPreview: "",
            lifecyclePhase: phase,
            activityKind: input.connected ? "idle" : "disconnected",
            timing,
            compactTimingSummary: "",
            detailedTimingSummary: formatDetailedTimingSummary(timing),
            narrativeHeadline: input.connected ? `Ready in ${input.workspaceName}` : "Runtime disconnected",
            narrativeSummary: input.connected
                ? "Send an instruction when ready. Your companion will follow verified runtime progress."
                : "Connection to the local runtime is offline. Reconnect to inspect or submit work.",
            technicalDetail: input.connected ? "No active run in this conversation." : "Worker transport is not connected.",
            connected: input.connected,
            queuedCount: 0,
            observedActivityCount: 0,
            completedChecksCount: 0,
            failedChecksCount: 0,
            requiresUserAttention: false,
            isUncertain: !input.connected,
            isLiveWork: false,
            isStalled: false,
            updatedAtMs: nowMs,
        };
    }
    const rawState = (run.state ?? "unknown").toLowerCase();
    const rawText = (run.text ?? "").trim();
    const instructionPreview = rawText.length > 96 ? `${rawText.slice(0, 95)}…` : rawText;
    const activities = run.activities ?? [];
    const observedActivityCount = Math.max(run.activityCount ?? activities.length, activities.length);
    const checks = activities.filter(isCheckActivity);
    const completedChecksCount = checks.filter((a) => (a.status ?? "").toLowerCase() === "completed").length;
    const failedChecksCount = checks.filter(isIssueActivity).length;
    const latest = latestRelevantActivity(activities);
    const timing = extractTiming(run, activities, rawState, nowMs);
    if (!input.connected && LIVE_RUN_STATES.has(rawState)) {
        return {
            workspaceId: input.workspaceId,
            workspaceName: input.workspaceName,
            runId: run.id,
            instructionPreview,
            lifecyclePhase: "disconnected",
            activityKind: "disconnected",
            timing,
            compactTimingSummary: formatCompactTimingSummary(timing, "disconnected"),
            detailedTimingSummary: formatDetailedTimingSummary(timing),
            narrativeHeadline: "Connection lost",
            narrativeSummary: "Showing last recorded state. Reconnect to verify whether this task finished.",
            technicalDetail: latest ? `Last observed: ${latest.message}` : "No activity was recorded before disconnect.",
            connected: false,
            queuedCount,
            observedActivityCount,
            completedChecksCount,
            failedChecksCount,
            requiresUserAttention: true,
            isUncertain: true,
            isLiveWork: false,
            isStalled: false,
            updatedAtMs: nowMs,
        };
    }
    const classified = classifyRun(rawState, run, latest, activities, Boolean(input.cancelRequested), Boolean(input.hasApprovalRequest), timing);
    const isLiveWork = LIVE_WORK_PHASES.has(classified.phase);
    const quietMs = timing.timeSinceMeaningfulActivityMs ?? 0;
    const isStalled = isLiveWork && quietMs >= 45_000;
    const stallWarning = isStalled
        ? `No meaningful runtime activity for ${Math.floor(quietMs / 1000)}s — waiting externally or stalled.`
        : undefined;
    return {
        workspaceId: input.workspaceId,
        workspaceName: input.workspaceName,
        runId: run.id,
        instructionPreview,
        lifecyclePhase: classified.phase,
        activityKind: classified.kind,
        timing,
        compactTimingSummary: formatCompactTimingSummary(timing, classified.phase),
        detailedTimingSummary: formatDetailedTimingSummary(timing),
        narrativeHeadline: classified.headline,
        narrativeSummary: classified.summary,
        technicalDetail: classified.detail,
        connected: input.connected,
        queuedCount,
        observedActivityCount,
        completedChecksCount,
        failedChecksCount,
        requiresUserAttention: classified.attention,
        isUncertain: classified.phase === "unknown" || classified.phase === "disconnected",
        isLiveWork,
        isStalled,
        stallWarning,
        updatedAtMs: nowMs,
    };
}
//# sourceMappingURL=executionTelemetry.js.map