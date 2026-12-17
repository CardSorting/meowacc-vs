/** [LAYER: CORE] */
import { describe, expect, it, vi } from "vitest"
import { processRuntimeEvent } from "@core/controller/runtimeEventHandler"
import { cancelActiveTaskLifecycle, type TaskLifecycleHost } from "@core/controller/taskLifecycle"
import { ExecutionTelemetryTracker } from "@core/runtime/executionTelemetryTracker"
import type { IHeav3nsRuntimeClient } from "@domain/runtime-types"
import type { DietCodeMessage } from "@domain/messages-dietcode"
import type { IStorageContext } from "@domain/interfaces/index"
import { parseFilePathWithLine } from "@plumbing/pathLine"

function createMockRuntimeEventContext() {
	const messages: DietCodeMessage[] = []
	const activityTs = new Map<string, number>()
	const postedPartials: DietCodeMessage[] = []
	let fullBroadcasts = 0

	const ctx = {
		storage: {} as IStorageContext,
		getMessages: () => messages,
		upsertMessage: (msg: DietCodeMessage) => {
			const idx = messages.findIndex((m) => m.ts === msg.ts)
			if (idx === -1) messages.push(msg)
			else messages[idx] = msg
		},
		getActivityTs: (id: string) => activityTs.get(id),
		setActivityTs: (id: string, ts: number) => activityTs.set(id, ts),
		getCurrentTask: () => undefined,
		setCurrentTask: () => {},
		getActiveApiReq: () => ({ ts: undefined, text: undefined }),
		telemetryTracker: new ExecutionTelemetryTracker(),
		emitTelemetryUpdated: vi.fn().mockResolvedValue(undefined),
		clearActiveRun: vi.fn(),
		setPendingApprovalId: vi.fn(),
		setRuntimeHydrated: vi.fn(),
		recordCheckpointForTs: vi.fn(),
		notifyPostureChanged: vi.fn(),
		persistTaskHistoryItem: vi.fn().mockResolvedValue(undefined),
		resyncRuntimeState: vi.fn().mockResolvedValue(undefined),
		refreshOpenRouterModels: vi.fn().mockResolvedValue(undefined),
		broadcastState: vi.fn().mockImplementation(async () => {
			fullBroadcasts += 1
		}),
		postPartialMessage: vi.fn().mockImplementation(async (msg: DietCodeMessage) => {
			postedPartials.push(msg)
		}),
		broadcastRuntimeEvent: vi.fn().mockResolvedValue(undefined),
	}

	return { ctx, messages, postedPartials, getFullBroadcasts: () => fullBroadcasts }
}

describe("processRuntimeEvent partial activity batching", () => {
	it("delivers all distinct partial activity updates in a single batch without dropping earlier streams", async () => {
		const { ctx, postedPartials, getFullBroadcasts } = createMockRuntimeEventContext()

		// Seed two existing live activities (reasoning + streaming diff)
		await processRuntimeEvent(ctx, {
			type: "activity.batch",
			run: "run-1",
			payload: {
				activities: [
					{
						activityId: "act-think",
						phase: "thinking",
						status: "running",
						message: "Thinking",
						detail: "Step 1",
						timestamp: 1001,
					},
					{
						activityId: "act-diff",
						phase: "acting",
						status: "running",
						message: "Editing",
						metadata: { files: ["src/a.ts"], operation: "write", itemType: "edit" },
						preview: { kind: "diff", text: "--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+b" },
						timestamp: 1002,
					},
				],
			},
		})

		expect(getFullBroadcasts()).toBe(1)
		expect(postedPartials).toHaveLength(0)

		// Now stream updates to BOTH existing activities in a single batch (plus a duplicate update for act-think)
		await processRuntimeEvent(ctx, {
			type: "activity.batch",
			run: "run-1",
			payload: {
				activities: [
					{
						activityId: "act-think",
						phase: "thinking",
						status: "running",
						message: "Thinking",
						detail: "Step 1 -> Step 2 (superseded)",
						timestamp: 1003,
					},
					{
						activityId: "act-diff",
						phase: "acting",
						status: "running",
						message: "Editing",
						metadata: { files: ["src/a.ts"], operation: "write", itemType: "edit" },
						preview: { kind: "diff", text: "--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,2 @@\n-a\n+b\n+c" },
						timestamp: 1004,
					},
					{
						activityId: "act-think",
						phase: "thinking",
						status: "running",
						message: "Thinking",
						detail: "Step 1 -> Step 2 -> Step 3",
						timestamp: 1005,
					},
				],
			},
		})

		// Should NOT trigger a redundant full broadcast, and MUST post BOTH distinct partial streams (coalescing act-think)
		expect(getFullBroadcasts()).toBe(1)
		expect(postedPartials).toHaveLength(2)
		const byTs = new Map(postedPartials.map((m) => [m.ts, m]))
		expect(byTs.get(1001)?.text).toBe("Step 1 -> Step 2 -> Step 3")
		expect(byTs.get(1002)?.text).toContain("+c")
		expect(byTs.get(1002)?.text).toContain('"activityMessage":"Editing"')
	})

	it("captures approvalId on approval.requested and transitions the ask command row on approval.resolved", async () => {
		const { ctx, messages } = createMockRuntimeEventContext()

		await processRuntimeEvent(ctx, {
			type: "approval.requested",
			run: "run-apr",
			payload: {
				id: "run-apr",
				state: "awaiting_approval",
				approval: {
					approvalId: "apr_shell_1",
					tool: "run_command",
					command: "node -v",
					reason: "Shell command (node) requires approval in Accept Edits mode",
				},
			},
		})

		expect(ctx.setPendingApprovalId).toHaveBeenCalledWith("apr_shell_1")
		expect(messages.at(-1)?.ask).toBe("command")
		expect(messages.at(-1)?.commandExecution?.status).toBe("not_started")

		await processRuntimeEvent(ctx, {
			type: "approval.resolved",
			run: "run-apr",
			payload: { id: "run-apr", state: "running", choice: "AllowSession" },
		})

		expect(ctx.setPendingApprovalId).toHaveBeenCalledWith(undefined)
		expect(messages.at(-1)?.commandExecution?.status).toBe("running")
	})

	it("resolves pending approval with deny and transitions active command row on cancelActiveTaskLifecycle", async () => {
		const calls: Array<{ method: string; params: unknown }> = []
		const messages: DietCodeMessage[] = [
			{
				ts: 500,
				type: "ask",
				ask: "command",
				text: "node scripts/run.mjs",
				commandExecution: { status: "not_started", detail: "Requires approval" },
			},
		]
		let pendingApproval: string | undefined = "apr_cancel_1"
		const broadcastState = vi.fn().mockResolvedValue(undefined)
		const host = {
			getMessages: () => messages,
			getPendingApprovalId: () => pendingApproval,
			setPendingApprovalId: (id: string | undefined) => {
				pendingApproval = id
			},
			getActiveRunId: () => "run-cancel-1",
			broadcastState,
		} as unknown as TaskLifecycleHost
		const runtime = {
			isRunning: () => true,
			request: vi.fn().mockImplementation(async (method: string, params: unknown) => {
				calls.push({ method, params })
				return {}
			}),
		} as unknown as IHeav3nsRuntimeClient

		await cancelActiveTaskLifecycle(host, runtime, vi.fn())

		expect(pendingApproval).toBeUndefined()
		expect(calls.map((c) => c.method)).toEqual(["approval.resolve", "task.cancel"])
		expect(calls[0]?.params).toMatchObject({ id: "apr_cancel_1", approvalId: "apr_cancel_1", decision: "deny", choice: "deny" })
		expect(messages[0]?.commandExecution?.status).toBe("cancelled")
		expect(broadcastState).toHaveBeenCalledTimes(1)
	})
})

describe("parseFilePathWithLine", () => {
	it("splits valid positive line suffixes and ignores non-positive or missing suffixes", () => {
		expect(parseFilePathWithLine("src/worker.ts:42")).toEqual({ filePath: "src/worker.ts", line: 42 })
		expect(parseFilePathWithLine("C:\\repo\\src\\a.ts:12")).toEqual({ filePath: "C:\\repo\\src\\a.ts", line: 12 })
		expect(parseFilePathWithLine("src/worker.ts:0")).toEqual({ filePath: "src/worker.ts:0" })
		expect(parseFilePathWithLine("src/worker.ts")).toEqual({ filePath: "src/worker.ts" })
	})
})
