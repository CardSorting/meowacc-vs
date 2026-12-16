/** [LAYER: UI] */
import { filterNewViolationsSinceBaseline } from "./auditBaseline"
import { hasAuditScoreRegression } from "./auditRegression"
import { shouldEscalateFromAdvisory } from "./auditRollup"
import { hasCriticalViolations, partitionViolationsBySeverity } from "./auditSeverity"
import { COMPLETION_GATE_SCORE_THRESHOLD } from "./gatePolicy"
import { computeHardeningAssessment, formatViolationLabel } from "./taskAuditUtils"
import type { CompletionGateReasonCode, TaskAuditMetadata } from "./types"

export type { CompletionGateReasonCode } from "./types"

export interface CompletionGateReason {
	code: CompletionGateReasonCode
	message: string
}

interface CompletionGateDecision {
	blocked: boolean
	score: number
	effectiveThreshold: number
	grade: TaskAuditMetadata["hardening_grade"]
	reasons: CompletionGateReason[]
}

export interface CompletionGateOptions {
	gateEnabled?: boolean
	scoreThreshold?: number
	criticalOnly?: boolean
	advisoryMetadata?: TaskAuditMetadata
	advisoryEscalationEnabled?: boolean
	planBaselineMetadata?: TaskAuditMetadata
	planRegressionGateEnabled?: boolean
	/** When true, only violations not in workspace baseline block the gate — SonarQube new-code pattern. */
	newViolationsOnly?: boolean
	baselineMetadata?: TaskAuditMetadata
}

/** Unified quality-gate evaluator — mirrors CI/SonarQube gate decision APIs. */
export function evaluateCompletionGate(metadata: TaskAuditMetadata, options?: CompletionGateOptions): CompletionGateDecision {
	const gateViolations =
		options?.newViolationsOnly && options.baselineMetadata
			? filterNewViolationsSinceBaseline(metadata.violations, options.baselineMetadata)
			: (metadata.violations ?? [])

	const assessment = computeHardeningAssessment(metadata)
	const score = metadata.hardening_score ?? assessment.score
	const grade = metadata.hardening_grade ?? assessment.grade
	const effectiveThreshold = options?.scoreThreshold ?? COMPLETION_GATE_SCORE_THRESHOLD

	const reasons: CompletionGateReason[] = []

	if (options?.gateEnabled === false) {
		return {
			blocked: false,
			score,
			effectiveThreshold,
			grade,
			reasons: [{ code: "gate_disabled", message: "Completion gate disabled" }],
		}
	}

	if (options?.advisoryEscalationEnabled !== false && options?.advisoryMetadata) {
		if (shouldEscalateFromAdvisory(options.advisoryMetadata, metadata)) {
			reasons.push({
				code: "advisory_escalation",
				message: "Critical act-mode advisory findings remain unresolved",
			})
		}
	}

	if (options?.planRegressionGateEnabled !== false && options?.planBaselineMetadata) {
		if (hasAuditScoreRegression(options.planBaselineMetadata, metadata)) {
			reasons.push({
				code: "plan_regression",
				message: "Hardening score regressed from plan audit baseline",
			})
		}
	}

	if (options?.newViolationsOnly) {
		if (options.criticalOnly) {
			if (hasCriticalViolations(gateViolations)) {
				reasons.push({
					code: "critical_violations",
					message: `${gateViolations.length} new critical violation(s) since baseline`,
				})
			}
		} else if (gateViolations.length > 0) {
			reasons.push({
				code: "policy_violations",
				message: `${gateViolations.length} new violation(s) since baseline`,
			})
		}
	} else if (score < effectiveThreshold) {
		if (options?.criticalOnly) {
			if (hasCriticalViolations(metadata.violations)) {
				reasons.push({
					code: "critical_violations",
					message: `Score ${score} below threshold ${effectiveThreshold} with critical violations`,
				})
			}
		} else if (assessment.criticalCount > 0 || (metadata.violations?.length ?? 0) > 0) {
			reasons.push({
				code: "score_below_threshold",
				message: `Score ${score} below threshold ${effectiveThreshold}`,
			})
		}
	}

	return {
		blocked: reasons.some((r) => r.code !== "gate_disabled"),
		score,
		effectiveThreshold,
		grade,
		reasons,
	}
}
