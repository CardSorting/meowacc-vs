/** [LAYER: CORE] */
import {
	createUserTaskMessage,
	extractPendingApprovalId,
	extractReceiptMetrics,
	translateActivityToMessage,
	translateApprovalToMessage,
	translateRunTerminalToMessage,
} from "@core/runtime/eventTranslator"
import { describe, expect, it } from "vitest"

describe("eventTranslator", () => {
	it("creates a user task message", () => {
		const msg = createUserTaskMessage("Fix the build", ["img1"], ["src/index.ts"], 12345)
		expect(msg).toEqual({
			ts: 12345,
			type: "say",
			say: "task",
			text: "Fix the build",
			images: ["img1"],
			files: ["src/index.ts"],
		})
	})

	it("translates thinking, command, responding, and tool activities", () => {
		const thinking = translateActivityToMessage({
			activityId: "a1",
			phase: "thinking",
			status: "in_progress",
			message: "Thinking",
			detail: "Analyzing imports",
			timestamp: 1000,
		})
		expect(thinking).toMatchObject({ ts: 1000, type: "say", say: "reasoning", text: "Analyzing imports", partial: true })

		const command = translateActivityToMessage({
			activityId: "a2",
			phase: "writing",
			status: "completed",
			message: "npm test",
			detail: "35 passed",
			timestamp: 2000,
			metadata: { operation: "command" },
		})
		expect(command).toMatchObject({
			ts: 2000,
			type: "say",
			say: "command",
			text: "npm test",
			commandOutput: "35 passed",
			commandCompleted: true,
			partial: false,
		})

		const responding = translateActivityToMessage({
			activityId: "a3",
			phase: "responding",
			status: "completed",
			message: "Done!",
			timestamp: 3000,
		})
		expect(responding).toMatchObject({ ts: 3000, type: "say", say: "text", text: "Done!", partial: false })

		const tool = translateActivityToMessage({
			activityId: "a4",
			phase: "inspecting",
			status: "completed",
			message: "read_file src/main.ts",
			timestamp: 4000,
			metadata: { itemType: "read_file", operation: "read", files: ["src/main.ts"] },
		})
		expect(tool.say).toBe("tool")
		expect(JSON.parse(tool.text ?? "{}")).toMatchObject({
			tool: "readFile",
			path: "src/main.ts",
		})
	})

	it("translates approval requests for command and non-command tools", () => {
		const cmdAsk = translateApprovalToMessage(
			{
				id: "run_1",
				state: "awaiting_approval",
				approval: { tool: "run_command", args: "rm -rf dist", reason: "Clean dist" },
			},
			5000,
		)
		expect(cmdAsk).toMatchObject({ ts: 5000, type: "ask", ask: "command", text: "rm -rf dist" })

		const toolAsk = translateApprovalToMessage(
			{
				id: "run_2",
				state: "awaiting_approval",
				approval: { tool: "edit_file", scope: "src/app.ts", reason: "Modify file" },
			},
			6000,
		)
		expect(toolAsk.ask).toBe("tool")
		expect(JSON.parse(toolAsk.text ?? "{}")).toMatchObject({ tool: "edit_file", path: "src/app.ts" })
	})

	it("translates terminal run states and extracts receipt metrics", () => {
		expect(
			translateRunTerminalToMessage({ id: "r1", state: "completed", response: "All fixed" }, 7000),
		).toMatchObject({ ts: 7000, type: "say", say: "completion_result", text: "All fixed" })

		expect(
			translateRunTerminalToMessage({ id: "r2", state: "failed", error: "Network error" }, 8000),
		).toMatchObject({ ts: 8000, type: "say", say: "error", text: "Network error" })

		expect(
			translateRunTerminalToMessage({ id: "r3", state: "cancelled" }, 9000),
		).toMatchObject({ ts: 9000, type: "say", say: "info" })

		expect(translateRunTerminalToMessage({ id: "r4", state: "running" }, 9500)).toBeNull()

		const metrics = extractReceiptMetrics({
			id: "r1",
			state: "completed",
			receipt: {
				usage: {
					inputTokens: 120,
					outputTokens: 45,
					cacheReadTokens: 10,
					cacheWriteTokens: 5,
					costUsd: 0.0042,
					model: "gpt-4.1",
				},
			},
		})
		expect(metrics).toEqual({
			tokensIn: 120,
			tokensOut: 45,
			cacheReads: 10,
			cacheWrites: 5,
			totalCost: 0.0042,
			modelId: "gpt-4.1",
		})
	})

	it("maps browser/swarm/delete tool types and falls back to preview.text", () => {
		const browserTool = translateActivityToMessage({
			activityId: "a_b",
			phase: "acting",
			status: "completed",
			message: "Navigate",
			preview: { kind: "text", text: "https://example.com" },
			timestamp: 10000,
			metadata: { itemType: "browser_navigate", operation: "browser" },
		})
		expect(JSON.parse(browserTool.text ?? "{}")).toMatchObject({
			tool: "browserAction",
			content: "https://example.com",
		})

		const swarmTool = translateActivityToMessage({
			activityId: "a_s",
			phase: "acting",
			status: "completed",
			message: "Delegate",
			timestamp: 10001,
			metadata: { itemType: "swarm_worker", operation: "exec" },
		})
		expect(JSON.parse(swarmTool.text ?? "{}")).toMatchObject({ tool: "subagent" })

		const deleteTool = translateActivityToMessage({
			activityId: "a_d",
			phase: "acting",
			status: "completed",
			message: "Remove file",
			timestamp: 10002,
			metadata: { itemType: "delete_file", operation: "delete", files: ["old.ts"] },
		})
		expect(JSON.parse(deleteTool.text ?? "{}")).toMatchObject({ tool: "deleteFile", path: "old.ts" })
	})

	it("preserves diff preview, line deltas, and approval reason/choices metadata", () => {
		const diffEdit = translateActivityToMessage({
			activityId: "a_diff",
			phase: "writing",
			status: "completed",
			message: "replace_file_content src/domain/item.rs (+3/-1)",
			timestamp: 11000,
			metadata: {
				itemType: "replace_file_content",
				operation: "write",
				files: ["src/domain/item.rs"],
				linesAdded: 3,
				linesRemoved: 1,
			},
			preview: {
				kind: "diff",
				text: "--- a/src/domain/item.rs\n+++ b/src/domain/item.rs\n@@ -1 +1 @@\n-old\n+new",
			},
		})
		expect(JSON.parse(diffEdit.text ?? "{}")).toMatchObject({
			tool: "editedExistingFile",
			path: "src/domain/item.rs",
			linesAdded: 3,
			linesRemoved: 1,
			diff: "--- a/src/domain/item.rs\n+++ b/src/domain/item.rs\n@@ -1 +1 @@\n-old\n+new",
		})

		const approvalAsk = translateApprovalToMessage(
			{
				id: "run_apr",
				state: "awaiting_approval",
				approval: {
					id: "apr_1",
					tool: "write_file",
					scope: "src/main.rs",
					args: "overwrite",
					reason: "Ask posture requires confirmation",
					choices: ["allow_once", "allow_session", "deny"],
				},
			},
			12000,
		)
		expect(JSON.parse(approvalAsk.text ?? "{}")).toMatchObject({
			tool: "write_file",
			path: "src/main.rs",
			reason: "Ask posture requires confirmation",
			choices: ["allow_once", "allow_session", "deny"],
		})
	})

	it("populates structured commandExecution for completed, failed, cancelled, and approval command messages", () => {
		const okCmd = translateActivityToMessage({
			activityId: "cmd_ok",
			phase: "acting",
			status: "completed",
			message: "run_command (ok, 1200ms)",
			detail: "All 35 tests passed",
			timestamp: 13000,
			metadata: { operation: "command", itemType: "run_command" },
		})
		expect(okCmd.commandExecution).toEqual({ status: "completed", exitCode: 0 })

		const failCmd = translateActivityToMessage({
			activityId: "cmd_fail",
			phase: "acting",
			status: "failed",
			message: "node build.js",
			detail: "Command exited with status 2",
			timestamp: 13001,
			metadata: { operation: "command", itemType: "run_command" },
		})
		expect(failCmd.commandExecution).toEqual({ status: "failed", exitCode: 2 })

		const deniedCmd = translateActivityToMessage({
			activityId: "cmd_denied",
			phase: "acting",
			status: "denied",
			message: "node script.js",
			detail: "Shell command (node) requires approval in Accept Edits mode",
			timestamp: 13002,
			metadata: { operation: "command", itemType: "run_command" },
		})
		expect(deniedCmd.commandExecution).toEqual({
			status: "not_started",
			detail: "Shell command (node) requires approval in Accept Edits mode",
		})

		const cmdApproval = translateApprovalToMessage({
			id: "run_cmd",
			state: "awaiting_approval",
			approval: {
				approvalId: "apr_node_1",
				tool: "run_command",
				command: "node scripts/check.mjs",
				reason: "Shell command (node) requires approval in Accept Edits mode",
			},
		})
		expect(cmdApproval.ask).toBe("command")
		expect(cmdApproval.text).toBe("node scripts/check.mjs")
		expect(cmdApproval.commandExecution).toEqual({
			status: "not_started",
			detail: "Shell command (node) requires approval in Accept Edits mode",
		})
		expect(
			extractPendingApprovalId({
				id: "run_cmd",
				approval: { approvalId: "apr_node_1", tool: "run_command" },
			}),
		).toBe("apr_node_1")
	})
})
