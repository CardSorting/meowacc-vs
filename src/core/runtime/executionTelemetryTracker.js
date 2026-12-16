/** [LAYER: CORE] */
import { LIVE_RUN_STATES, projectExecutionTelemetry, } from "./executionTelemetry";
export class ExecutionTelemetryTracker {
    workspaceId = "default";
    workspaceName = "Workspace";
    connected = false;
    pendingSubmission = false;
    cancelRequested = false;
    hasApprovalRequest = false;
    runsById = new Map();
    setWorkspace(id, name) {
        if (id)
            this.workspaceId = id;
        if (name)
            this.workspaceName = name;
    }
    setConnected(connected) {
        this.connected = connected;
    }
    setPendingSubmission(pending) {
        this.pendingSubmission = pending;
    }
    setCancelRequested(requested) {
        this.cancelRequested = requested;
    }
    ingestSnapshot(snapshot) {
        if (snapshot.workspace) {
            this.workspaceName = snapshot.workspace.split("/").filter(Boolean).pop() || snapshot.workspace;
            this.workspaceId = snapshot.workspace;
        }
        this.runsById.clear();
        for (const run of snapshot.runs ?? []) {
            if (run.id) {
                this.runsById.set(run.id, { ...run, activities: [...(run.activities ?? [])] });
            }
        }
    }
    ingestRun(run) {
        if (!run.id)
            return;
        const prev = this.runsById.get(run.id);
        const mergedActivities = run.activities && run.activities.length > 0 ? run.activities : (prev?.activities ?? []);
        this.runsById.set(run.id, {
            ...prev,
            ...run,
            activities: mergedActivities,
        });
        const st = (run.state ?? "").toLowerCase();
        if (st === "running" || st === "queued" || st === "completed" || st === "failed" || st === "cancelled") {
            this.pendingSubmission = false;
        }
        if (st === "completed" || st === "failed" || st === "cancelled") {
            this.cancelRequested = false;
            this.hasApprovalRequest = false;
        }
    }
    ingestActivity(runId, activity) {
        const targetId = runId ||
            Array.from(this.runsById.values())
                .reverse()
                .find((r) => LIVE_RUN_STATES.has((r.state ?? "").toLowerCase()))?.id;
        if (!targetId)
            return;
        const existing = this.runsById.get(targetId);
        if (!existing)
            return;
        const activities = [...(existing.activities ?? [])];
        const idx = activities.findIndex((a) => a.activityId === activity.activityId);
        if (idx >= 0) {
            activities[idx] = activity;
        }
        else {
            activities.push(activity);
        }
        this.runsById.set(targetId, {
            ...existing,
            activities,
            lastMeaningfulActivityAt: activity.timestamp || existing.lastMeaningfulActivityAt,
        });
    }
    ingestApprovalRequested(run) {
        this.hasApprovalRequest = true;
        this.ingestRun(run);
    }
    ingestApprovalResolved() {
        this.hasApprovalRequest = false;
    }
    getSnapshot(nowMs) {
        return projectExecutionTelemetry({
            workspaceId: this.workspaceId,
            workspaceName: this.workspaceName,
            runs: Array.from(this.runsById.values()),
            connected: this.connected,
            pendingSubmission: this.pendingSubmission,
            cancelRequested: this.cancelRequested,
            hasApprovalRequest: this.hasApprovalRequest,
            nowMs,
        });
    }
    reset() {
        this.runsById.clear();
        this.pendingSubmission = false;
        this.cancelRequested = false;
        this.hasApprovalRequest = false;
    }
}
//# sourceMappingURL=executionTelemetryTracker.js.map