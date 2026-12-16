/** [LAYER: UI] */
import type { TaskAuditMetadata } from "./types"

interface AuditSnapshotDiff {
	newViolations: string[]
	resolvedViolations: string[]
	persistentViolations: string[]
	scoreDelta: number | undefined
}

/** Compares two audit snapshots — mirrors SonarQube new-vs-fixed issue diff. */
export function computeAuditSnapshotDiff(
	baseline: TaskAuditMetadata | undefined,
	current: TaskAuditMetadata | undefined,
): AuditSnapshotDiff | undefined {
	if (!baseline || !current) {
		return undefined
	}

	const baselineSet = new Set(baseline.violations ?? [])
	const currentSet = new Set(current.violations ?? [])
	const newViolations = [...currentSet].filter((v) => !baselineSet.has(v))
	const resolvedViolations = [...baselineSet].filter((v) => !currentSet.has(v))
	const persistentViolations = [...baselineSet].filter((v) => currentSet.has(v))

	let scoreDelta: number | undefined
	if (Number.isFinite(baseline.hardening_score) && Number.isFinite(current.hardening_score)) {
		scoreDelta = current.hardening_score! - baseline.hardening_score!
	}

	return { newViolations, resolvedViolations, persistentViolations, scoreDelta }
}
