/** [LAYER: CORE] */
import type { DietCodeMessage } from "@domain/messages-dietcode"
import type { RuntimeActivityPayload, RuntimeRunPayload, SpiderCheckReport } from "@domain/runtime-types"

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
		return {
			ts,
			type: "say",
			say: "command",
			text: activity.message,
			commandOutput: activity.detail || activity.preview?.text || "",
			commandCompleted: !partial,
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
	const approval = run.approval
	const toolName = (approval?.tool || "").toLowerCase()
	const isCommand = toolName.includes("command") || toolName.includes("shell") || toolName.includes("bash")

	if (isCommand) {
		return {
			ts,
			type: "ask",
			ask: "command",
			text: approval?.args || approval?.reason || `Execute command (${approval?.tool ?? "shell"})`,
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
