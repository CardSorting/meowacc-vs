/** [LAYER: UI] */
import type { CompletionGateOptions } from "./auditGateReport"

type GatePolicySource = "extension" | "workspace"

export interface GatePolicyProvenance {
	source: GatePolicySource
	workspacePolicyApplied: boolean
	overriddenFields: string[]
}

interface CompletionGateContext {
	options: CompletionGateOptions
	policyProvenance: GatePolicyProvenance
}

const WORKSPACE_GATE_POLICY_FILE = "gate-policy.json"
const WORKSPACE_SUPPRESSIONS_FILE = "suppressions.json"

interface WorkspaceGatePolicyFile {
	schemaVersion?: number
	gateEnabled?: boolean
	scoreThreshold?: number
	criticalOnly?: boolean
	advisoryEscalationEnabled?: boolean
	planRegressionGateEnabled?: boolean
	/** Only block on violations not present in `.audit/baseline.json` — SonarQube new-code gate. */
	newViolationsOnly?: boolean
}

interface AuditSuppressionEntry {
	id: string
	reason?: string
	until?: string
}

interface WorkspaceSuppressionsFile {
	schemaVersion?: number
	suppressions?: AuditSuppressionEntry[]
}
