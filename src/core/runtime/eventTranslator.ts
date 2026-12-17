/** [LAYER: CORE] */
import type { CommandExecutionStateData, DietCodeMessage } from "@domain/messages-dietcode"
import type {
	RuntimeActivityPayload,
	RuntimeApprovalPayload,
	RuntimeRunPayload,
	SpiderCheckReport,
} from "@domain/runtime-types"
import { isCommandToolName, parseCrossPlatformExitStatus } from "@plumbing/shell"

interface TranslatedReceiptMetrics {
	tokensIn: number
	tokensOut: number
	cacheWrites: number
	cacheReads: number
	totalCost: number
	modelId?: string
}

export function createUserTaskMessage(
	text: string,
	images: string[] = [],
	files: string[] = [],
	ts = Date.now(),
): DietCodeMessage {
	return {
		ts,
		type: "say",
		say: "task",
		text,
		images,
		files,
	}
}

function mapToolSayType(itemType: string, operation: string): string {
	const item = itemType.toLowerCase()
	if (item.includes("browser") || item.includes("computer") || item.includes("spatial") || item.includes("vision")) {
		return "browserAction"
	}
	if (item.includes("swarm") || item.includes("legion")) {
		return "subagent"
	}
	if (item.includes("delete") || item.includes("remove") || operation === "delete") {
		return "deleteFile"
	}
	if (item.includes("edit") || item.includes("patch") || item.includes("replace")) {
		return "editedExistingFile"
	}
	if (item.includes("write") || item.includes("create") || item.includes("forge")) {
		return "newFileCreated"
	}
	if (item.includes("list_dir") || item.includes("list")) {
		return "listFilesTopLevel"
	}
	if (item.includes("find") || item.includes("grep") || item.includes("search") || operation === "search") {
		return "searchFiles"
	}
	return "readFile"
}

function deriveCommandExecutionFromActivity(
	activity: RuntimeActivityPayload,
	partial: boolean,
	output: string,
): CommandExecutionStateData {
	if (partial) {
		return { status: "running" }
	}
	const status = (activity.status || "").toLowerCase()
	const parsedFromDetail = parseCrossPlatformExitStatus(activity.detail)
	const parsedFromOutput = parseCrossPlatformExitStatus(output)
	const parsedFromMsg = parseCrossPlatformExitStatus(activity.message)
	const explicitExit =
		typeof activity.metadata?.exitCode === "number" && Number.isFinite(activity.metadata.exitCode)
			? activity.metadata.exitCode
			: (parsedFromDetail.exitCode ?? parsedFromOutput.exitCode ?? parsedFromMsg.exitCode)
	const signal = parsedFromDetail.signal ?? parsedFromOutput.signal ?? parsedFromMsg.signal
	const cancelledBySignal = Boolean(parsedFromDetail.cancelled || parsedFromOutput.cancelled || parsedFromMsg.cancelled)

	if (status === "cancelled" || (status === "failed" && cancelledBySignal && signal === "SIGINT")) {
		return {
			status: "cancelled",
			...(signal ? { signal } : {}),
			detail: activity.detail?.trim() || "Stopped before completion.",
		}
	}
	if (status === "denied") {
		return { status: "not_started", detail: activity.detail?.trim() || "Command approval was declined." }
	}
	if (status === "failed" || (explicitExit !== undefined && explicitExit !== 0) || Boolean(signal)) {
		return {
			status: "failed",
			...(explicitExit !== undefined ? { exitCode: explicitExit } : {}),
			...(signal ? { signal } : {}),
			...(activity.detail?.trim() && activity.detail.trim() !== output ? { detail: activity.detail.trim() } : {}),
		}
	}
	return {
		status: "completed",
		exitCode: explicitExit ?? 0,
	}
}

export function normalizeRuntimeApproval(payload: unknown): RuntimeApprovalPayload | undefined {
	if (!payload || typeof payload !== "object") return undefined
	const record = payload as Record<string, unknown>
	if (record.approval && typeof record.approval === "object") {
		return record.approval as RuntimeApprovalPayload
	}
	if (typeof record.tool === "string" || typeof record.approvalId === "string" || typeof record.operation === "string") {
		return record as unknown as RuntimeApprovalPayload
	}
	return undefined
}

export function extractPendingApprovalId(payload: unknown): string | undefined {
	const approval = normalizeRuntimeApproval(payload)
	const runRecord = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : undefined
	const candidate =
		approval?.approvalId ??
		approval?.id ??
		approval?.operation ??
		(typeof runRecord?.approvalId === "string" ? runRecord.approvalId : undefined) ??
		(typeof runRecord?.id === "string" ? runRecord.id : undefined)
	return typeof candidate === "string" && candidate.trim().length > 0 ? candidate.trim() : undefined
}

export function translateActivityToMessage(
	activity: RuntimeActivityPayload,
	existingTs?: number,
): DietCodeMessage {
	const ts = existingTs ?? (Number.isFinite(activity.timestamp) && activity.timestamp > 0 ? activity.timestamp : Date.now())
	const partial = activity.status !== "completed" && activity.status !== "failed" && activity.status !== "cancelled" && activity.status !== "denied"
	const phase = (activity.phase || "").toLowerCase()
	const operation = (activity.metadata?.operation || "").toLowerCase()
	const itemType = activity.metadata?.itemType || "tool"
	const contentText = activity.detail?.trim() || activity.preview?.text?.trim() || activity.message

	if (phase === "thinking") {
		return {
			ts,
			type: "say",
			say: "reasoning",
			text: contentText,
			partial,
		}
	}

	if (operation === "command") {
		const commandOutput = activity.detail || activity.preview?.text || ""
		const commandExecution = deriveCommandExecutionFromActivity(activity, partial, commandOutput)
		return {
			ts,
			type: "say",
			say: "command",
			text: activity.metadata?.command?.trim() || activity.message,
			commandOutput,
			commandCompleted: !partial,
			commandExecution,
			partial,
		}
	}

	const previewKind = activity.preview?.kind
	const isDiffPreview = previewKind === "diff" && Boolean(activity.preview?.text)
	const isCodeOrDraftPreview = (previewKind === "code" || previewKind === "draft") && Boolean(activity.preview?.text)

	if (isDiffPreview || isCodeOrDraftPreview) {
		const toolPath = activity.metadata?.files?.[0] ?? (isDiffPreview ? "Workspace edit" : "")
		const cleanActivityMessage = activity.message?.trim()
		const toolPayload: Record<string, unknown> = {
			tool: isDiffPreview ? "editedExistingFile" : mapToolSayType(itemType, operation),
			path: toolPath,
			content: contentText,
			previewKind,
			activityId: activity.activityId,
			...(cleanActivityMessage && cleanActivityMessage !== activity.preview?.text?.trim()
				? { activityMessage: cleanActivityMessage }
				: {}),
			...(typeof activity.sequence === "number" ? { sequence: activity.sequence } : {}),
			...(activity.metadata?.scope === "turn" ? { isDraftStream: true } : {}),
			...(activity.preview?.limited ? { previewLimited: true } : {}),
		}
		if (isDiffPreview && activity.preview?.text) {
			toolPayload.diff = activity.preview.text
		} else if (activity.preview?.text) {
			toolPayload.codePreview = activity.preview.text
		}
		if (typeof activity.metadata?.linesAdded === "number") {
			toolPayload.linesAdded = activity.metadata.linesAdded
		}
		if (typeof activity.metadata?.linesRemoved === "number") {
			toolPayload.linesRemoved = activity.metadata.linesRemoved
		}
		return {
			ts,
			type: "say",
			say: "tool",
			text: JSON.stringify(toolPayload),
			partial,
		}
	}

	if (phase === "responding") {
		return {
			ts,
			type: "say",
			say: "text",
			text: contentText,
			partial,
		}
	}

	const toolPath = activity.metadata?.files?.[0] ?? ""
	const toolPayload: Record<string, unknown> = {
		tool: mapToolSayType(itemType, operation),
		path: toolPath,
		content: contentText,
		activityId: activity.activityId,
		...(typeof activity.sequence === "number" ? { sequence: activity.sequence } : {}),
	}
	if (typeof activity.metadata?.linesAdded === "number") {
		toolPayload.linesAdded = activity.metadata.linesAdded
	}
	if (typeof activity.metadata?.linesRemoved === "number") {
		toolPayload.linesRemoved = activity.metadata.linesRemoved
	}
	return {
		ts,
		type: "say",
		say: "tool",
		text: JSON.stringify(toolPayload),
		partial,
	}
}

export function translateApprovalToMessage(run: RuntimeRunPayload, ts = Date.now()): DietCodeMessage {
	const approval = normalizeRuntimeApproval(run)
	const isCommand = isCommandToolName(approval?.tool)

	if (isCommand) {
		const commandCandidate = approval?.command?.trim() || approval?.args?.trim() || approval?.scope?.trim()
		const reason = approval?.reason?.trim()
		return {
			ts,
			type: "ask",
			ask: "command",
			text: commandCandidate || reason || `Execute command (${approval?.tool ?? "shell"})`,
			...(reason && commandCandidate && reason !== commandCandidate
				? { commandExecution: { status: "not_started", detail: reason } }
				: reason
					? { commandExecution: { status: "not_started", detail: "Approve once, allow for this session, or switch posture." } }
					: {}),
			partial: false,
		}
	}

	return {
		ts,
		type: "ask",
		ask: "tool",
		text: JSON.stringify({
			tool: approval?.tool || "tool",
			path: approval?.scope || "",
			content: approval?.args || approval?.reason || "Approve tool execution",
			...(approval?.reason ? { reason: approval.reason } : {}),
			...(Array.isArray(approval?.choices) && approval.choices.length > 0 ? { choices: approval.choices } : {}),
		}),
		partial: false,
	}
}

export function translateRunTerminalToMessage(run: RuntimeRunPayload, ts = Date.now()): DietCodeMessage | null {
	const modelInfo =
		run.receipt?.provider && run.receipt?.model
			? { providerId: run.receipt.provider, modelId: run.receipt.model }
			: undefined

	if (run.state === "completed") {
		return {
			ts,
			type: "say",
			say: "completion_result",
			text: run.response?.trim() || "Task completed.",
			lastCheckpointHash: run.checkpointAfter,
			modelInfo,
			partial: false,
		}
	}
	if (run.state === "failed") {
		return {
			ts,
			type: "say",
			say: "error",
			text: run.error?.trim() || "Execution failed.",
			lastCheckpointHash: run.checkpointAfter,
			modelInfo,
			partial: false,
		}
	}
	if (run.state === "cancelled") {
		return {
			ts,
			type: "say",
			say: "info",
			text: run.error?.trim() || "Task cancelled.",
			lastCheckpointHash: run.checkpointAfter,
			modelInfo,
			partial: false,
		}
	}
	return null
}

export function formatSpiderCheckMarkdown(report: SpiderCheckReport): string {
	const lines = [
		`# Spider / MEOW-JOY Check (${report.outcome ?? "unknown"})`,
		"",
		report.summary ?? "",
		"",
	]
	if (report.nextAction) {
		lines.push(`**Next Action:** ${report.nextAction}`, "")
	}
	const findings = report.findings ?? []
	if (findings.length === 0) {
		lines.push("No findings reported.")
	} else {
		lines.push(`## Findings (${findings.length})`, "")
		for (const f of findings) {
			const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ""}` : "workspace"
			const code = f.rule ?? f.code ?? "SPI"
			lines.push(`- **[${f.severity ?? "info"}] ${code}** (\`${loc}\`): ${f.message ?? ""}`)
		}
	}
	return lines.join("\n")
}

export function formatTurnReceiptsMarkdown(receipts: unknown): string {
	const list = Array.isArray(receipts) ? receipts : []
	if (list.length === 0) {
		return "# Turn Receipts\n\nNo turn receipts recorded yet.\n"
	}
	const lines = ["# Turn Receipts", ""]
	for (const item of list) {
		const r = item as Record<string, unknown>
		const id = String(r.turnId ?? r.id ?? "turn")
		const model = String(r.model ?? "unknown")
		const posture = String(r.posture ?? "accept_edits")
		const status = String(r.outcome ?? r.status ?? "completed")
		lines.push(`## ${id}`, `- **Status:** ${status}`, `- **Posture:** ${posture}`, `- **Model:** ${model}`, "")
	}
	return lines.join("\n")
}

export function extractReceiptMetrics(run: RuntimeRunPayload): TranslatedReceiptMetrics {
	const usage = run.receipt?.usage
	return {
		tokensIn: usage?.inputTokens ?? run.receipt?.tokensIn ?? 0,
		tokensOut: usage?.outputTokens ?? run.receipt?.tokensOut ?? 0,
		cacheWrites: usage?.cacheWriteTokens ?? run.receipt?.cacheWrites ?? 0,
		cacheReads: usage?.cacheReadTokens ?? run.receipt?.cacheReads ?? 0,
		totalCost: usage?.costUsd ?? run.receipt?.costUsd ?? 0,
		modelId: usage?.model ?? run.receipt?.model,
	}
}
