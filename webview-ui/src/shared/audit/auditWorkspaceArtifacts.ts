/** [LAYER: UI] */
import type { AuditGateSettingsSource } from "./auditGateOptions"
import type { GatePolicyProvenance } from "./auditGatePolicyLoader"
import type { CompletionGateOptions } from "./auditGateReport"
import type { TaskAuditMetadata } from "./types"

const DEFAULT_AUDIT_ARTIFACT_DIR = ".audit"
const AUDIT_ARTIFACT_INDEX_FILE = "index.json"
const AUDIT_ARTIFACT_INDEX_MAX_ENTRIES = 50

export type AuditArtifactEvent = "completion" | "gate_block"

interface PersistAuditArtifactsInput {
	cwd: string
	taskId: string
	metadata: TaskAuditMetadata
	event: AuditArtifactEvent
	includeSarif?: boolean
	includeMarkdown?: boolean
	artifactDir?: string
	gateOptions?: CompletionGateOptions
	gatePolicySettings?: AuditGateSettingsSource
	policyProvenance?: GatePolicyProvenance
}

interface PersistAuditArtifactsResult {
	sarifPath?: string
	markdownPath?: string
	junitPath?: string
	manifestPath: string
	relativeSarifPath?: string
	relativeReportPath?: string
	relativeJunitPath?: string
	relativeManifestPath: string
}

interface AuditArtifactIndexEntry {
	taskId: string
	event: AuditArtifactEvent
	auditedAt: number
	hardeningGrade?: string
	hardeningScore?: number
	gateBlocked: boolean
	suppressedViolationCount?: number
	workspaceGatePolicyApplied?: boolean
	sarifPath?: string
	markdownPath?: string
	junitPath?: string
	manifestPath: string
}

interface AuditArtifactIndex {
	version: 1
	updatedAt: number
	latest?: AuditArtifactIndexEntry
	entries: AuditArtifactIndexEntry[]
}
