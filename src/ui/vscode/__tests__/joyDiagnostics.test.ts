/** [LAYER: UI] */
import { runJoyCommand } from "@core/controller/runtime"
import type { IHeav3nsRuntimeClient, RuntimePushEvent } from "@domain/runtime-types"
import { JoyCommandRequest } from "@shared/proto/dietcode/runtime"
import { createTestRpcHarness, type TestRpcHarness } from "@testing/harness"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("vscode", () => {
	class Range {
		constructor(
			public readonly startLine: number,
			public readonly startCharacter: number,
			public readonly endLine: number,
			public readonly endCharacter: number,
		) {}
	}
	class Diagnostic {
		public source?: string
		public code?: string | number
		constructor(
			public readonly range: Range,
			public readonly message: string,
			public readonly severity: number,
		) {}
	}
	class CodeAction {
		public command?: { command: string; title: string; arguments?: unknown[] }
		public diagnostics?: Diagnostic[]
		public isPreferred?: boolean
		constructor(
			public readonly title: string,
			public readonly kind: string,
		) {}
	}
	return {
		DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
		CodeActionKind: { QuickFix: "quickfix" },
		Range,
		Diagnostic,
		CodeAction,
		Uri: {
			file: (p: string) => ({ fsPath: p, scheme: "file", toString: () => `file://${p}` }),
		},
	}
})

import {
	JOY_DIAGNOSTIC_SOURCE,
	JoyCodeActionProvider,
	shouldCheckSavedDocument,
	updateJoyDiagnostics,
} from "@ui/vscode/joyDiagnostics"
import type * as vscode from "vscode"

class MockJoyRuntime implements IHeav3nsRuntimeClient {
	public calls: Array<{ method: string; params: Record<string, unknown> }> = []
	private readonly listeners = new Set<(event: RuntimePushEvent) => void>()
	async start() {
		return { protocol: 1, runtime: "heav3ns-micro", workspace: "/ws", session: "s1", path: "/ws" }
	}
	isRunning() {
		return true
	}
	async request<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
		this.calls.push({ method, params })
		if (method === "joy.check") {
			return {
				outcome: "findings",
				violations: [
					{ file: "src/app.ts", line: 1, column: 1, severity: "error", code: "SPI-206", message: "Missing layer tag" },
				],
			} as T
		}
		return { ok: true } as T
	}
	onEvent(listener: (event: RuntimePushEvent) => void): () => void {
		this.listeners.add(listener)
		return () => this.listeners.delete(listener)
	}
	emit(event: RuntimePushEvent): void {
		for (const listener of this.listeners) listener(event)
	}
	getInfo() {
		return { binaryPath: "mock", workspacePath: "/ws", capabilities: ["native"] }
	}
	getHealth() {
		return {
			running: true,
			binaryPath: "mock",
			workspacePath: "/ws",
			version: "1.1.12",
			uptimeMs: 100,
			crashCount: 0,
			restartEpoch: 1,
			stderrTail: [],
			capabilities: [],
		}
	}
	async dispose() {
		this.listeners.clear()
	}
}

describe("Native MEOW-JOY VS Code Integration", () => {
	let harness: TestRpcHarness | undefined

	afterEach(async () => {
		if (harness) {
			await harness.dispose()
			harness = undefined
		}
	})

	it("maps joy/spider findings into scoped VS Code diagnostics and offers Quick Fix code actions", () => {
		const store = new Map<string, vscode.Diagnostic[]>()
		const mockCollection = {
			clear: () => store.clear(),
			delete: (uri: vscode.Uri) => store.delete(uri.fsPath),
			set: (uri: vscode.Uri, diags: vscode.Diagnostic[]) => store.set(uri.fsPath, diags),
		} as unknown as vscode.DiagnosticCollection

		updateJoyDiagnostics(mockCollection, "/workspace", {
			findings: [
				{ file: "src/core/engine.ts", line: 12, column: 3, severity: "error", rule: "SPI-206", message: "Missing tag" },
				{ file: "src/ui/view.ts", line: 4, severity: "warning", code: "SEC-001", message: "Check URL" },
			],
		})

		expect(store.get("/workspace/src/core/engine.ts")).toHaveLength(1)
		const diag = store.get("/workspace/src/core/engine.ts")![0]!
		expect(diag.source).toBe(JOY_DIAGNOSTIC_SOURCE)
		expect(diag.code).toBe("SPI-206")

		// Scoped update clears only the scoped file and preserves others
		updateJoyDiagnostics(mockCollection, "/workspace", { findings: [] }, ["src/core/engine.ts"])
		expect(store.has("/workspace/src/core/engine.ts")).toBe(false)
		expect(store.has("/workspace/src/ui/view.ts")).toBe(true)

		// CodeActionProvider emits Explain, Heal, and Trust Quick Fixes
		const provider = new JoyCodeActionProvider()
		const actions = provider.provideCodeActions(
			{} as vscode.TextDocument,
			{} as vscode.Range,
			{ diagnostics: [diag] } as unknown as vscode.CodeActionContext,
		)
		expect(actions.map((a) => a.title)).toEqual([
			"MEOW-JOY: Explain SPI-206",
			"MEOW-JOY: Heal Layer Headers & Rot",
			"MEOW-JOY: Run Trust Scan",
		])
		expect(actions[0]?.command?.arguments).toEqual(["SPI-206"])
	})

	it("filters non-workspace and build-artifact paths in shouldCheckSavedDocument", () => {
		expect(
			shouldCheckSavedDocument(
				{ uri: { scheme: "file", fsPath: "/ws/src/core/a.ts" } } as vscode.TextDocument,
				"/ws",
			),
		).toBe("src/core/a.ts")
		expect(
			shouldCheckSavedDocument(
				{ uri: { scheme: "file", fsPath: "/ws/node_modules/pkg/index.js" } } as vscode.TextDocument,
				"/ws",
			),
		).toBeNull()
		expect(
			shouldCheckSavedDocument(
				{ uri: { scheme: "file", fsPath: "/ws/.meow-sweep-trash-123/src/a.ts" } } as vscode.TextDocument,
				"/ws",
			),
		).toBeNull()
		expect(
			shouldCheckSavedDocument(
				{ uri: { scheme: "file", fsPath: "/ws/.heav3ns-sweep-trash-9/src/b.ts" } } as vscode.TextDocument,
				"/ws",
			),
		).toBeNull()
		expect(
			shouldCheckSavedDocument(
				{ uri: { scheme: "file", fsPath: "/ws/.meow-joy-archive/docs-visuals/a.md" } } as vscode.TextDocument,
				"/ws",
			),
		).toBeNull()
		expect(
			shouldCheckSavedDocument(
				{ uri: { scheme: "untitled", fsPath: "Untitled-1" } } as vscode.TextDocument,
				"/ws",
			),
		).toBeNull()
	})

	it("emits SpiderReport when runJoyCommand executes joy.check", async () => {
		harness = createTestRpcHarness({ runtime: new MockJoyRuntime() })
		const reports: unknown[] = []
		harness.controller.onSpiderReport((r) => reports.push(r))

		const res = await runJoyCommand(
			harness.controller,
			JoyCommandRequest.create({ command: "joy.check", paramsJson: "{}" }),
		)
		expect(res.ok).toBe(true)
		expect(reports).toHaveLength(1)
	})

	it("automatically runs scoped joy.check after an agent turn completes with file edits", async () => {
		const rt = new MockJoyRuntime()
		harness = createTestRpcHarness({ runtime: rt })
		const reports: Array<{ scopedPaths?: string[]; findings?: unknown[] }> = []
		harness.controller.onSpiderReport((r) => reports.push(r))

		rt.emit({
			type: "run.state",
			payload: {
				id: "run-edit-1",
				state: "completed",
				activities: [
					{
						activityId: "a1",
						phase: "writing",
						status: "completed",
						message: "Edited src/app.ts",
						timestamp: Date.now(),
						metadata: { operation: "write", files: ["src/app.ts"] },
					},
				],
			},
		})

		await new Promise((r) => setTimeout(r, 40))
		const checkCall = rt.calls.find((c) => c.method === "joy.check")
		expect(checkCall).toBeDefined()
		expect(checkCall?.params.scope).toEqual(["src/app.ts"])
		expect(checkCall?.params.rotLocal).toBe(true)
		expect(reports.some((r) => r.scopedPaths?.includes("src/app.ts"))).toBe(true)
	})
})
