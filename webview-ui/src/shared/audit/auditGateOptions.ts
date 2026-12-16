/** [LAYER: UI] */
import type { TaskAuditMetadata } from "./types"

/** Settings slice required to build completion gate options — decoupled from TaskConfig. */
export interface AuditGateSettingsSource {
	auditCompletionGateEnabled: boolean
	auditCompletionGateThreshold: number
	auditCompletionGateCriticalOnly: boolean
	auditAdvisoryEscalationEnabled: boolean
	auditPlanRegressionGateEnabled: boolean
}

interface AuditGateOptionsExtras {
	advisoryMetadata?: TaskAuditMetadata
	planBaselineMetadata?: TaskAuditMetadata
}
