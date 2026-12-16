/** [LAYER: UI] */
import type { GatePolicyProvenance } from "./auditGatePolicyLoader"
import type { QualityGateStatus } from "./auditGateStatus"
import type { AuditArtifactEvent } from "./auditWorkspaceArtifacts"
import type { TaskAuditMetadata } from "./types"

interface CiGateStatusPayload {
	schemaVersion: 1
	taskId: string
	event: AuditArtifactEvent
	evaluatedAt: number
	passed: boolean
	blocked: boolean
	status: QualityGateStatus["status"]
	score: number
	effectiveThreshold: number
	grade?: string
	reasonCodes: string[]
	violationCount: number
	criticalViolationCount: number
	suppressedViolationCount?: number
	workspacePolicyApplied?: boolean
	policyProvenance?: Pick<GatePolicyProvenance, "source" | "overriddenFields">
	artifacts?: {
		sarif?: string
		report?: string
		manifest?: string
	}
}

/** Machine-readable gate status for CI scripts — mirrors SonarQube quality gate API JSON. */
export function buildCiGateStatusJson(
	metadata: TaskAuditMetadata,
	status: QualityGateStatus,
	taskId: string,
	event: AuditArtifactEvent,
	policyProvenance?: GatePolicyProvenance,
): CiGateStatusPayload {
	return {
		schemaVersion: 1,
		taskId,
		event,
		evaluatedAt: metadata.audited_at ?? Date.now(),
		passed: status.passed,
		blocked: status.blocked,
		status: status.status,
		score: status.score,
		effectiveThreshold: status.effectiveThreshold,
		grade: metadata.hardening_grade,
		reasonCodes: status.reasonCodes,
		violationCount: status.violationCount,
		criticalViolationCount: status.criticalViolationCount,
		suppressedViolationCount: metadata.suppressed_violations?.length ?? 0,
		workspacePolicyApplied: metadata.workspace_gate_policy_applied ?? policyProvenance?.workspacePolicyApplied,
		policyProvenance: policyProvenance
			? { source: policyProvenance.source, overriddenFields: policyProvenance.overriddenFields }
			: undefined,
		artifacts: status.artifactPaths,
	}
}
