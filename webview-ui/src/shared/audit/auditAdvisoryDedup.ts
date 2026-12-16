/** [LAYER: UI] */
import type { TaskAuditMetadata } from "./types"

export type AuditSnapshotSource = "completion" | "plan" | "gate_block" | "advisory"

export interface AuditMessageSnapshot {
	ts: number
	source: AuditSnapshotSource
	auditMetadata: TaskAuditMetadata
}

function normalizeViolationSet(violations: string[] | undefined): string[] {
	return [...(violations ?? [])].sort()
}

/** True when advisory findings match a prior snapshot — SonarQube duplicate-issue suppression. */
function isDuplicateAdvisoryAudit(current: TaskAuditMetadata, previous: TaskAuditMetadata | undefined): boolean {
	if (!previous) {
		return false
	}
	if (current.divergence_detected !== previous.divergence_detected) {
		return false
	}
	const currentSet = normalizeViolationSet(current.violations)
	const previousSet = normalizeViolationSet(previous.violations)
	if (currentSet.length !== previousSet.length) {
		return false
	}
	return currentSet.every((violation, index) => violation === previousSet[index])
}

/** Violations newly introduced since the last advisory audit. */
export function getNewAdvisoryViolations(current: TaskAuditMetadata, previous: TaskAuditMetadata | undefined): string[] {
	const previousSet = new Set(previous?.violations ?? [])
	return (current.violations ?? []).filter((violation) => !previousSet.has(violation))
}

/** Collapses consecutive duplicate advisory snapshots — SonarQube won't re-list unchanged issues. */
export function dedupeConsecutiveAdvisorySnapshots(snapshots: AuditMessageSnapshot[]): AuditMessageSnapshot[] {
	const result: AuditMessageSnapshot[] = []
	let lastKeptAdvisory: TaskAuditMetadata | undefined

	for (const snapshot of snapshots) {
		if (snapshot.source !== "advisory") {
			result.push(snapshot)
			continue
		}
		if (isDuplicateAdvisoryAudit(snapshot.auditMetadata, lastKeptAdvisory)) {
			continue
		}
		result.push(snapshot)
		lastKeptAdvisory = snapshot.auditMetadata
	}

	return result
}
