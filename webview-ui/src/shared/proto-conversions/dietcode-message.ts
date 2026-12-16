/** [LAYER: UI] */
import { getIntentClassification } from "@shared/audit/taskAuditUtils"
import { parseCompletionReview } from "@shared/CompletionReview"
import {
	DietCodeAsk as AppDietCodeAsk,
	DietCodeMessage as AppDietCodeMessage,
	DietCodeSay as AppDietCodeSay,
	COMMAND_EXECUTION_STATUSES,
	TaskAuditMetadata,
} from "@shared/ExtensionMessage"
import { DietCodeAsk, DietCodeMessageType, DietCodeSay, DietCodeMessage as ProtoDietCodeMessage } from "@shared/proto/dietcode/ui"

// Helper function to convert DietCodeAsk enum to string
function convertProtoEnumToDietCodeAsk(ask: DietCodeAsk): AppDietCodeAsk | undefined {
	if (ask === DietCodeAsk.UNRECOGNIZED) {
		return undefined
	}

	const mapping: Record<Exclude<DietCodeAsk, DietCodeAsk.UNRECOGNIZED>, AppDietCodeAsk> = {
		[DietCodeAsk.FOLLOWUP]: "followup",
		[DietCodeAsk.PLAN_MODE_RESPOND]: "plan_mode_respond",
		[DietCodeAsk.ACT_MODE_RESPOND]: "act_mode_respond",
		[DietCodeAsk.COMMAND]: "command",
		[DietCodeAsk.COMMAND_OUTPUT]: "command_output",
		[DietCodeAsk.COMPLETION_RESULT]: "completion_result",
		[DietCodeAsk.TOOL]: "tool",
		[DietCodeAsk.API_REQ_FAILED]: "api_req_failed",
		[DietCodeAsk.RESUME_TASK]: "resume_task",
		[DietCodeAsk.RESUME_COMPLETED_TASK]: "resume_completed_task",
		[DietCodeAsk.MISTAKE_LIMIT_REACHED]: "mistake_limit_reached",
		[DietCodeAsk.BROWSER_ACTION_LAUNCH]: "browser_action_launch",
		[DietCodeAsk.USE_MCP_SERVER]: "use_mcp_server",
		[DietCodeAsk.NEW_TASK]: "new_task",
		[DietCodeAsk.CONDENSE]: "condense",
		[DietCodeAsk.SUMMARIZE_TASK]: "summarize_task",
		[DietCodeAsk.REPORT_BUG]: "report_bug",
	}

	return mapping[ask]
}

// Helper function to convert DietCodeSay enum to string
function convertProtoEnumToDietCodeSay(say: DietCodeSay): AppDietCodeSay | undefined {
	if (say === DietCodeSay.UNRECOGNIZED) {
		return undefined
	}

	const mapping: Record<Exclude<DietCodeSay, DietCodeSay.UNRECOGNIZED>, AppDietCodeSay> = {
		[DietCodeSay.TASK]: "task",
		[DietCodeSay.ERROR]: "error",
		[DietCodeSay.API_REQ_STARTED]: "api_req_started",
		[DietCodeSay.API_REQ_FINISHED]: "api_req_finished",
		[DietCodeSay.TEXT]: "text",
		[DietCodeSay.REASONING]: "reasoning",
		[DietCodeSay.COMPLETION_RESULT_SAY]: "completion_result",
		[DietCodeSay.USER_FEEDBACK]: "user_feedback",
		[DietCodeSay.USER_FEEDBACK_DIFF]: "user_feedback_diff",
		[DietCodeSay.API_REQ_RETRIED]: "api_req_retried",
		[DietCodeSay.COMMAND_SAY]: "command",
		[DietCodeSay.COMMAND_OUTPUT_SAY]: "command_output",
		[DietCodeSay.TOOL_SAY]: "tool",
		[DietCodeSay.SHELL_INTEGRATION_WARNING]: "shell_integration_warning",
		[DietCodeSay.BROWSER_ACTION_LAUNCH_SAY]: "browser_action_launch",
		[DietCodeSay.BROWSER_ACTION]: "browser_action",
		[DietCodeSay.BROWSER_ACTION_RESULT]: "browser_action_result",
		[DietCodeSay.MCP_SERVER_REQUEST_STARTED]: "mcp_server_request_started",
		[DietCodeSay.MCP_SERVER_RESPONSE]: "mcp_server_response",
		[DietCodeSay.MCP_NOTIFICATION]: "mcp_notification",
		[DietCodeSay.USE_MCP_SERVER_SAY]: "use_mcp_server",
		[DietCodeSay.DIFF_ERROR]: "diff_error",
		[DietCodeSay.DELETED_API_REQS]: "deleted_api_reqs",
		[DietCodeSay.DIETCODEIGNORE_ERROR]: "dietcodeignore_error",
		[DietCodeSay.COMMAND_PERMISSION_DENIED]: "command_permission_denied",
		[DietCodeSay.CHECKPOINT_CREATED]: "checkpoint_created",
		[DietCodeSay.LOAD_MCP_DOCUMENTATION]: "load_mcp_documentation",
		[DietCodeSay.INFO]: "info",
		[DietCodeSay.TASK_PROGRESS]: "task_progress",
		[DietCodeSay.ERROR_RETRY]: "error_retry",
		[DietCodeSay.GENERATE_EXPLANATION]: "generate_explanation",
		[DietCodeSay.HOOK_STATUS]: "hook_status",
		[DietCodeSay.HOOK_OUTPUT_STREAM]: "hook_output_stream",
		[DietCodeSay.CONDITIONAL_RULES_APPLIED]: "conditional_rules_applied",
		[DietCodeSay.PLAN_SUMMARY]: "plan_summary",
	}

	return mapping[say]
}

/**
 * Convert proto DietCodeMessage to application DietCodeMessage
 */
export function convertProtoToDietCodeMessage(protoMessage: ProtoDietCodeMessage): AppDietCodeMessage {
	const message: AppDietCodeMessage = {
		ts: protoMessage.ts,
		type: protoMessage.type === DietCodeMessageType.ASK ? "ask" : "say",
	}

	if (protoMessage.commandCompleted !== undefined) message.commandCompleted = protoMessage.commandCompleted
	if (protoMessage.commandOutput !== undefined) message.commandOutput = protoMessage.commandOutput
	if (protoMessage.completionReview) message.completionReview = parseCompletionReview(protoMessage.completionReview)
	if (protoMessage.commandExecution) {
		const state = protoMessage.commandExecution
		const status = COMMAND_EXECUTION_STATUSES.find((candidate) => candidate === state.status)
		message.commandExecution = status
			? { ...state, status }
			: { status: "unknown", detail: "Command status is unavailable. Check View → Terminal before retrying." }
	}

	// Convert ask enum to string
	if (protoMessage.type === DietCodeMessageType.ASK) {
		const ask = convertProtoEnumToDietCodeAsk(protoMessage.ask)
		if (ask !== undefined) {
			message.ask = ask
		}
	}

	// Convert say enum to string
	if (protoMessage.type === DietCodeMessageType.SAY) {
		const say = convertProtoEnumToDietCodeSay(protoMessage.say)
		if (say !== undefined) {
			message.say = say
		}
	}

	// Convert other fields - preserve empty strings as they may be intentional
	if (protoMessage.text !== "") {
		message.text = protoMessage.text
	}
	if (protoMessage.reasoning !== "") {
		message.reasoning = protoMessage.reasoning
	}
	if (protoMessage.images.length > 0) {
		message.images = protoMessage.images
	}
	if (protoMessage.files.length > 0) {
		message.files = protoMessage.files
	}
	if (protoMessage.partial) {
		message.partial = protoMessage.partial
	}
	if (protoMessage.lastCheckpointHash !== "") {
		message.lastCheckpointHash = protoMessage.lastCheckpointHash
	}
	if (protoMessage.isCheckpointCheckedOut) {
		message.isCheckpointCheckedOut = protoMessage.isCheckpointCheckedOut
	}
	if (protoMessage.isOperationOutsideWorkspace) {
		message.isOperationOutsideWorkspace = protoMessage.isOperationOutsideWorkspace
	}
	if (protoMessage.conversationHistoryIndex !== 0) {
		message.conversationHistoryIndex = protoMessage.conversationHistoryIndex
	}

	// Convert conversationHistoryDeletedRange from object to tuple
	if (protoMessage.conversationHistoryDeletedRange) {
		message.conversationHistoryDeletedRange = [
			protoMessage.conversationHistoryDeletedRange.startIndex,
			protoMessage.conversationHistoryDeletedRange.endIndex,
		]
	}

	if (protoMessage.auditMetadata) {
		message.auditMetadata = {
			result_checksum: protoMessage.auditMetadata.resultChecksum,
			divergence_detected: protoMessage.auditMetadata.divergenceDetected,
			entropy_score: protoMessage.auditMetadata.entropyScore,
			violations: protoMessage.auditMetadata.violations,
			intent_classification: protoMessage.auditMetadata.intentClassification
				? getIntentClassification(protoMessage.auditMetadata.intentClassification)
				: undefined,
			intent_coverage: protoMessage.auditMetadata.intentCoverage,
			audited_at: protoMessage.auditMetadata.auditedAt,
			hardening_score: protoMessage.auditMetadata.hardeningScore || undefined,
			hardening_grade: (protoMessage.auditMetadata.hardeningGrade || undefined) as
				| TaskAuditMetadata["hardening_grade"]
				| undefined,
			gate_blocked: protoMessage.auditMetadata.gateBlocked || undefined,
			gate_block_count: protoMessage.auditMetadata.gateBlockCount || undefined,
			gate_reason_codes: protoMessage.auditMetadata.gateReasonCodes?.length
				? (protoMessage.auditMetadata.gateReasonCodes as TaskAuditMetadata["gate_reason_codes"])
				: undefined,
			gate_effective_threshold: protoMessage.auditMetadata.gateEffectiveThreshold || undefined,
			artifact_sarif_path: protoMessage.auditMetadata.artifactSarifPath || undefined,
			artifact_report_path: protoMessage.auditMetadata.artifactReportPath || undefined,
			artifact_manifest_path: protoMessage.auditMetadata.artifactManifestPath || undefined,
			suppressed_violations: protoMessage.auditMetadata.suppressedViolations?.length
				? protoMessage.auditMetadata.suppressedViolations
				: undefined,
			workspace_gate_policy_applied: protoMessage.auditMetadata.workspaceGatePolicyApplied || undefined,
		}
	}

	return message
}
