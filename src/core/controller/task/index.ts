/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index"
import type { IController } from "@core/controller/types"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import type { RuntimeCheckpointPreview } from "@domain/runtime-types"
import {
	Empty,
	type EmptyRequest,
	type Int64Request,
	String as ProtoString,
	type StringArrayRequest,
	type StringRequest,
} from "@shared/proto/dietcode/common"
import {
	type AskResponseRequest,
	type CommandControlRequest,
	ExplainChangesProgress,
	type ExplainChangesRequest,
	type NewTaskRequest,
	type TaskFavoriteRequest,
	TaskResponse,
} from "@shared/proto/dietcode/task"

export async function newTask(controller: IController, request: NewTaskRequest): Promise<ProtoString> {
	const taskId = await controller.startTask(request)
	return ProtoString.create({ value: taskId })
}

export async function askResponse(controller: IController, request: AskResponseRequest): Promise<Empty> {
	await controller.handleAskResponse(request)
	return Empty.create({})
}

export async function cancelTask(controller: IController, _request: EmptyRequest): Promise<Empty> {
	await controller.cancelActiveTask()
	return Empty.create({})
}

export async function cancelBackgroundCommand(controller: IController, _request: EmptyRequest): Promise<Empty> {
	await controller.cancelActiveTask()
	return Empty.create({})
}

export async function controlCommand(controller: IController, request: CommandControlRequest): Promise<Empty> {
	if (request.action === "stop") {
		await controller.cancelActiveTask()
	}
	return Empty.create({})
}

export async function clearTask(controller: IController, _request: EmptyRequest): Promise<Empty> {
	await controller.clearActiveTask()
	return Empty.create({})
}

export async function deleteTasksWithIds(controller: IController, request: StringArrayRequest): Promise<Empty> {
	await controller.deleteTasks(request.value ?? [])
	return Empty.create({})
}

export async function showTaskWithId(controller: IController, request: StringRequest): Promise<TaskResponse> {
	const item = await controller.selectTask(request.value)
	return TaskResponse.create({
		id: item?.id ?? request.value,
		task: item?.task ?? "",
		ts: item?.ts ?? Date.now(),
		isFavorited: Boolean(item?.isFavorited),
		size: item?.size ?? 0,
		totalCost: item?.totalCost ?? 0,
		tokensIn: item?.tokensIn ?? 0,
		tokensOut: item?.tokensOut ?? 0,
		cacheWrites: item?.cacheWrites ?? 0,
		cacheReads: item?.cacheReads ?? 0,
		modelId: item?.modelId ?? "",
	})
}

export async function toggleTaskFavorite(controller: IController, request: TaskFavoriteRequest): Promise<Empty> {
	await controller.toggleTaskFavorite(request.taskId, request.isFavorited)
	return Empty.create({})
}

export async function taskCompletionViewChanges(controller: IController, request: Int64Request): Promise<Empty> {
	const rt = await controller.ensureRuntime()
	if (!rt) {
		return Empty.create({})
	}

	const snapshotId = await controller.resolveCheckpointIdForTs(request.value)
	if (snapshotId) {
		const preview = await rt
			.request<RuntimeCheckpointPreview>("checkpoint.preview", { id: snapshotId })
			.catch(() => undefined)
		if (preview?.diff?.trim()) {
			await getHostProvider().hostBridge.windowClient.openDiff({
				title: `Task Changes (${snapshotId})`,
				content: preview.diff,
				language: "diff",
			})
			return Empty.create({})
		}
	}

	const changes = await rt
		.request<{ entries?: Array<{ path: string; status?: string }>; files?: Array<{ path: string; status?: string }> }>(
			"changes.list",
			{},
		)
		.catch(() => undefined)
	const files = changes?.entries ?? changes?.files ?? []
	if (files.length === 0) {
		await getHostProvider().hostBridge.windowClient.openDiff({
			title: "Task Changes",
			content: "No modified workspace files found.",
			language: "diff",
		})
		return Empty.create({})
	}

	const diffs: string[] = []
	for (const f of files.slice(0, 12)) {
		const readRes = await rt.request<{ diff?: string; content?: string }>("changes.read", { path: f.path }).catch(() => undefined)
		diffs.push(`=== ${f.path} (${f.status ?? "modified"}) ===\n${readRes?.diff ?? readRes?.content ?? ""}`)
	}
	await getHostProvider().hostBridge.windowClient.openDiff({
		title: "Task Workspace Changes",
		content: diffs.join("\n\n"),
		language: "diff",
	})
	return Empty.create({})
}

export async function streamExplainChanges(
	controller: IController,
	_request: ExplainChangesRequest,
	responseStream: StreamingResponseHandler<ExplainChangesProgress>,
	_requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await responseStream(
		ExplainChangesProgress.create({
			phase: "discovering",
			filesTotal: 0,
			filesExplained: 0,
			commentCount: 0,
			currentFile: "",
		}),
		false,
	)

	let files: Array<{ path: string }> = []
	if (controller.runtime?.isRunning()) {
		try {
			const res = await controller.runtime.request<{ entries?: Array<{ path: string }>; files?: Array<{ path: string }> }>(
				"changes.list",
				{},
				{ signal: context?.signal },
			)
			files = res?.entries ?? res?.files ?? []
		} catch {
			files = []
		}
	}

	const targetFiles = files.slice(0, 20)
	const filesTotal = targetFiles.length
	let commentCount = 0
	const sections: string[] = []

	for (let i = 0; i < filesTotal; i++) {
		if (context?.signal?.aborted) {
			return
		}
		const currentFile = targetFiles[i]?.path ?? ""
		let diffText = ""
		if (controller.runtime?.isRunning() && currentFile) {
			const detail = await controller.runtime
				.request<{ diff?: string; content?: string }>(
					"changes.read",
					{ path: currentFile },
					{ signal: context?.signal },
				)
				.catch(() => undefined)
			diffText = detail?.diff ?? detail?.content ?? ""
		}
		const hunks = (diffText.match(/^@@ /gm) ?? []).length || (diffText.trim() ? 1 : 0)
		commentCount += hunks
		sections.push(
			`## \`${currentFile}\`\n\n\`\`\`diff\n${diffText.slice(0, 4000) || "(no diff output)"}\n\`\`\``,
		)

		await responseStream(
			ExplainChangesProgress.create({
				phase: "explaining",
				filesTotal,
				filesExplained: i + 1,
				commentCount,
				currentFile,
			}),
			false,
		)
	}

	if (sections.length > 0 && !context?.signal?.aborted) {
		await getHostProvider().hostBridge.windowClient
			.openDiff({
				title: "MEOWACC Explain Changes",
				content: `# Workspace Changes Walkthrough (${filesTotal} file(s))\n\n${sections.join("\n\n")}`,
				language: "markdown",
			})
			.catch(() => undefined)
	}

	await responseStream(
		ExplainChangesProgress.create({
			phase: "complete",
			filesTotal,
			filesExplained: filesTotal,
			commentCount,
			currentFile: "",
		}),
		true,
	)
}
