/** [LAYER: UI] */
import type { HardeningGrade, TaskAuditMetadata } from "./types"

const WORKSPACE_BASELINE_FILE = "baseline.json"

interface WorkspaceAuditBaseline {
	schemaVersion: 1
	updatedAt: number
	taskId?: string
	hardeningScore?: number
	hardeningGrade?: HardeningGrade
	violations?: string[]
	suppressedViolationCount?: number
}

/** Filters violations to those not present in the workspace baseline — SonarQube "new code" pattern. */
export function filterNewViolationsSinceBaseline(
	violations: string[] | undefined,
	baseline: TaskAuditMetadata | undefined,
): string[] {
	if (!violations?.length) return []
	if (!baseline?.violations?.length) return violations
	const baselineSet = new Set(baseline.violations)
	return violations.filter((v) => !baselineSet.has(v))
}
