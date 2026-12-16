/** [LAYER: CORE] */
import {
	type ExecutionTelemetrySnapshot,
	LIVE_RUN_STATES,
	projectExecutionTelemetry,
} from "./executionTelemetry"
import type { RuntimeActivityPayload, RuntimeRunPayload, RuntimeSnapshotPayload } from "@domain/runtime-types"

export class ExecutionTelemetryTracker {
	private workspaceId = "default"
	private workspaceName = "Workspace"
	private connected = false
	private pendingSubmission = false
	private cancelRequested = false
	private hasApprovalRequest = false
	private readonly runsById = new Map<string, RuntimeRunPayload>()

	public setWorkspace(id: string, name: string): void {
		if (id) this.workspaceId = id
		if (name) this.workspaceName = name
	}

	public setConnected(connected: boolean): void {
		this.connected = connected
	}

	public setPendingSubmission(pending: boolean): void {
		this.pendingSubmission = pending
	}

	public setCancelRequested(requested: boolean): void {
		this.cancelRequested = requested
	}

	public ingestSnapshot(snapshot: RuntimeSnapshotPayload): void {
		if (snapshot.workspace) {
			this.workspaceName = snapshot.workspace.split("/").filter(Boolean).pop() || snapshot.workspace
			this.workspaceId = snapshot.workspace
		}
		this.runsById.clear()
		for (const run of snapshot.runs ?? []) {
			if (run.id) {
				this.runsById.set(run.id, { ...run, activities: [...(run.activities ?? [])] })
			}
		}
	}

	public ingestRun(run: RuntimeRunPayload): void {
		if (!run.id) return
		const prev = this.runsById.get(run.id)
		const mergedActivities =
			run.activities && run.activities.length > 0 ? run.activities : (prev?.activities ?? [])
		this.runsById.set(run.id, {
			...prev,
			...run,
			activities: mergedActivities,
		})
		const st = (run.state ?? "").toLowerCase()
		if (st === "running" || st === "queued" || st === "completed" || st === "failed" || st === "cancelled") {
			this.pendingSubmission = false
		}
		if (st === "completed" || st === "failed" || st === "cancelled") {
			this.cancelRequested = false
			this.hasApprovalRequest = false
		}
	}

	public ingestActivity(runId: string | undefined, activity: RuntimeActivityPayload): void {
		const targetId =
			runId ||
			Array.from(this.runsById.values())
				.reverse()
				.find((r) => LIVE_RUN_STATES.has((r.state ?? "").toLowerCase()))?.id
		if (!targetId) return
		const existing = this.runsById.get(targetId)
		if (!existing) return
		const activities = [...(existing.activities ?? [])]
		const idx = activities.findIndex((a) => a.activityId === activity.activityId)
		if (idx >= 0) {
			activities[idx] = activity
		} else {
			activities.push(activity)
		}
		this.runsById.set(targetId, {
			...existing,
			activities,
			lastMeaningfulActivityAt: activity.timestamp || existing.lastMeaningfulActivityAt,
		})
	}

	public ingestApprovalRequested(run: RuntimeRunPayload): void {
		this.hasApprovalRequest = true
		this.ingestRun(run)
	}

	public ingestApprovalResolved(): void {
		this.hasApprovalRequest = false
	}

	public getSnapshot(nowMs?: number): ExecutionTelemetrySnapshot {
		return projectExecutionTelemetry({
			workspaceId: this.workspaceId,
			workspaceName: this.workspaceName,
			runs: Array.from(this.runsById.values()),
			connected: this.connected,
			pendingSubmission: this.pendingSubmission,
			cancelRequested: this.cancelRequested,
			hasApprovalRequest: this.hasApprovalRequest,
			nowMs,
		})
	}

	public reset(): void {
		this.runsById.clear()
		this.pendingSubmission = false
		this.cancelRequested = false
		this.hasApprovalRequest = false
	}
}
