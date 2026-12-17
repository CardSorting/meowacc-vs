/** [LAYER: CORE] */
import { randomUUID } from "node:crypto"
import { createUserTaskMessage } from "@core/runtime/eventTranslator"
import type { ExecutionPostureSlug, IHeav3nsRuntimeClient, RuntimeRunPayload } from "@domain/runtime-types"
import type { DietCodeMessage, HistoryItem } from "@domain/messages-dietcode"
import type { AskResponseRequest, NewTaskRequest } from "@shared/proto/dietcode/task"
import type { IStorageContext } from "@domain/interfaces/index"
import { composeTaskSubmitText } from "./promptComposer"
import { saveTaskMessagesInStorage } from "./taskHistory"

export interface TaskLifecycleHost {
	readonly storage: IStorageContext
	getMessages(): DietCodeMessage[]
	setMessages(messages: DietCodeMessage[]): void
	getCurrentTask(): HistoryItem | undefined
	setCurrentTask(task: HistoryItem | undefined): void
	setActiveRunId(id: string | undefined): void
	getActiveRunId(): string | undefined
	setActiveApiReq(ts: number | undefined, text: string | undefined): void
	getPendingApprovalId(): string | undefined
	setPendingApprovalId(id: string | undefined): void
	clearActivityMap(): void
	resolveCurrentPosture(): ExecutionPostureSlug
	persistTaskHistoryItem(item: HistoryItem): Promise<void>
	ensureRuntime(): Promise<IHeav3nsRuntimeClient | null>
	broadcastState(): Promise<void>
}

async function dispatchRuntimeTurnLifecycle(
	host: TaskLifecycleHost,
	composedText: string,
	posture: ExecutionPostureSlug,
	conversation?: { id: string; title: string },
): Promise<void> {
	const rt = await host.ensureRuntime()
	if (!rt) {
		host.getMessages().push({
			ts: Date.now(),
			type: "say",
			say: "error",
			text: "heav3ns-micro runtime is not available. Configure meowacc.runtimePath or run npm run sync:runtime.",
		})
		await host.broadcastState()
		return
	}

	try {
		if (conversation) {
			await rt.request("conversation.create", conversation).catch(() => undefined)
		}
		const res = await rt.request<{ accepted?: boolean; run?: RuntimeRunPayload }>("task.submit", {
			text: composedText,
			posture,
			interactiveApproval: true,
		})
		if (res?.run?.id) {
			host.setActiveRunId(res.run.id)
		}
	} catch (error) {
		host.getMessages().push({
			ts: Date.now(),
			type: "say",
			say: "error",
			text: error instanceof Error ? error.message : String(error),
		})
		await host.broadcastState()
	}
}

export async function startTaskLifecycle(host: TaskLifecycleHost, request: NewTaskRequest): Promise<string> {
	const taskId = `task_${Date.now()}_${randomUUID().slice(0, 8)}`
	const now = Date.now()
	const posture = host.resolveCurrentPosture()
	const composedText = composeTaskSubmitText(request.text, request.files, request.images)

	host.clearActivityMap()
	host.setPendingApprovalId(undefined)
	host.setActiveApiReq(now + 1, request.text)
	const initialMessages: DietCodeMessage[] = [
		createUserTaskMessage(request.text, request.images, request.files, now),
		{
			ts: now + 1,
			type: "say",
			say: "api_req_started",
			text: JSON.stringify({ request: request.text }),
		},
	]
	host.setMessages(initialMessages)

	const storedBytes = await saveTaskMessagesInStorage(host.storage, taskId, [...initialMessages], {
		skipWalSizeSync: true,
	})
	const taskItem: HistoryItem = {
		id: taskId,
		ts: now,
		task: request.text,
		tokensIn: 0,
		tokensOut: 0,
		totalCost: 0,
		size: storedBytes,
	}
	host.setCurrentTask(taskItem)
	await host.persistTaskHistoryItem(taskItem)
	await host.broadcastState()
	await dispatchRuntimeTurnLifecycle(host, composedText, posture, {
		id: taskId,
		title: request.text.trim().slice(0, 80) || "Session",
	})
	return taskId
}

async function continueActiveTaskLifecycle(host: TaskLifecycleHost, request: AskResponseRequest): Promise<void> {
	const now = Date.now()
	const text = request.text ?? ""
	const posture = host.resolveCurrentPosture()
	const composedText = composeTaskSubmitText(text, request.files, request.images)

	host.clearActivityMap()
	host.setPendingApprovalId(undefined)
	host.setActiveApiReq(now + 1, text)
	const msgs = host.getMessages()
	msgs.push(
		{
			ts: now,
			type: "say",
			say: "user_feedback",
			text,
			images: request.images ?? [],
			files: request.files ?? [],
		},
		{
			ts: now + 1,
			type: "say",
			say: "api_req_started",
			text: JSON.stringify({ request: text }),
		},
	)
	const currentTask = host.getCurrentTask()
	if (currentTask) {
		await saveTaskMessagesInStorage(host.storage, currentTask.id, [...msgs])
	}
	await host.broadcastState()
	await dispatchRuntimeTurnLifecycle(host, composedText, posture)
}

export async function handleAskResponseLifecycle(host: TaskLifecycleHost, request: AskResponseRequest): Promise<void> {
	const rt = await host.ensureRuntime()
	if (!rt) return

	const approvalId = host.getPendingApprovalId()
	const msgs = host.getMessages()
	const lastMsg = msgs.at(-1)
	const isPendingApprovalAsk =
		lastMsg?.type === "ask" &&
		(lastMsg.ask === "command" || lastMsg.ask === "tool" || lastMsg.ask === "browser_action_launch" || lastMsg.ask === "use_mcp_server") &&
		(request.responseType === "yesButtonClicked" || request.responseType === "noButtonClicked")

	if (approvalId || isPendingApprovalAsk) {
		host.setPendingApprovalId(undefined)
		const decision =
			request.responseType === "noButtonClicked"
				? "deny"
				: request.text?.trim() === "allow_session"
					? "allow_session"
					: "allow_once"

		if (lastMsg?.type === "ask" && lastMsg.ask === "command") {
			msgs[msgs.length - 1] = {
				...lastMsg,
				commandCompleted: decision === "deny",
				commandExecution:
					decision === "deny"
						? { status: "cancelled", detail: "Approval declined." }
						: {
								status: "running",
								detail: decision === "allow_session" ? "Allowed for session — running…" : "Approved — running…",
							},
			}
		}

		if (decision === "deny" && request.text?.trim()) {
			msgs.push({
				ts: Date.now(),
				type: "say",
				say: "user_feedback",
				text: request.text.trim(),
				images: request.images ?? [],
				files: request.files ?? [],
			})
			const currentTask = host.getCurrentTask()
			if (currentTask) {
				await saveTaskMessagesInStorage(host.storage, currentTask.id, [...msgs])
			}
		}
		await rt.request("approval.resolve", {
			...(approvalId ? { id: approvalId, approvalId, operation: approvalId } : {}),
			decision,
			choice: decision,
		})
		await host.broadcastState()
		return
	}

	if (request.text?.trim() || (request.files?.length ?? 0) > 0 || (request.images?.length ?? 0) > 0) {
		if (host.getCurrentTask()) {
			await continueActiveTaskLifecycle(host, request)
		} else {
			await startTaskLifecycle(host, {
				text: request.text ?? "",
				images: request.images ?? [],
				files: request.files ?? [],
				metadata: request.metadata,
				taskSettings: undefined,
			})
		}
	}
}

export async function cancelActiveTaskLifecycle(
	host: TaskLifecycleHost,
	runtime: IHeav3nsRuntimeClient | null,
	onWarn: (msg: string, err: unknown) => void,
): Promise<void> {
	const approvalId = host.getPendingApprovalId()
	host.setPendingApprovalId(undefined)

	const msgs = host.getMessages()
	const lastMsg = msgs.at(-1)
	let mutatedMessage = false
	if (lastMsg?.type === "ask" && lastMsg.ask === "command") {
		msgs[msgs.length - 1] = {
			...lastMsg,
			commandCompleted: true,
			commandExecution: { status: "cancelled", detail: "Cancelled by user." },
		}
		mutatedMessage = true
	} else if (
		lastMsg?.type === "say" &&
		lastMsg.say === "command" &&
		(lastMsg.partial === true || lastMsg.commandExecution?.status === "running")
	) {
		msgs[msgs.length - 1] = {
			...lastMsg,
			commandExecution: { status: "stopping", detail: "Stop requested. Waiting for terminal confirmation." },
		}
		mutatedMessage = true
	}

	if (runtime?.isRunning()) {
		if (approvalId) {
			await runtime
				.request("approval.resolve", {
					id: approvalId,
					approvalId,
					operation: approvalId,
					decision: "deny",
					choice: "deny",
				})
				.catch(() => undefined)
		}
		const activeRunId = host.getActiveRunId()
		await runtime
			.request("task.cancel", activeRunId ? { run: activeRunId } : {})
			.catch((err) => onWarn("[Controller] task.cancel failed:", err))
	}

	if (mutatedMessage) {
		await host.broadcastState()
	}
}
