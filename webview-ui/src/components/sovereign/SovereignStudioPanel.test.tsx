/** [LAYER: UI] */
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { SovereignStudioPanel } from "./SovereignStudioPanel"

describe("SovereignStudioPanel", () => {
	beforeEach(() => {
		vi.restoreAllMocks()
		vi.spyOn(RuntimeServiceClient, "getRuntimeHealth").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ running: true, version: "1.1.0", crashCount: 0, restartEpoch: 1 }),
		})
		vi.spyOn(RuntimeServiceClient, "listProfiles").mockResolvedValue({
			ok: true,
			json: JSON.stringify({
				activeProfile: { id: "architect" },
				profiles: [{ id: "architect", label: "Architect" }, { id: "fast", label: "Fast" }],
			}),
		})
		vi.spyOn(RuntimeServiceClient, "listReceipts").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ receipts: [{ turnId: "t1", outcome: "completed", posture: "accept_edits" }] }),
		})
		vi.spyOn(RuntimeServiceClient, "getHygieneStatus").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ status: "clean" }),
		})
		vi.spyOn(RuntimeServiceClient, "getSoulStatus").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ status: "active" }),
		})
		vi.spyOn(RuntimeServiceClient, "listCodexAccounts").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ accounts: [{ id: "acc_1", label: "Work", active: true }, { id: "acc_2", label: "Lab" }], autoSwitch: false }),
		})
		vi.spyOn(RuntimeServiceClient, "invokeRawRpc").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ runs: [{ id: "q1", text: "Queued task", state: "queued" }] }),
		})
	})

	it("renders all 7 Sovereign Studio tabs and exercises runtime actions cleanly", async () => {
		const setProfileSpy = vi.spyOn(RuntimeServiceClient, "setProfile").mockResolvedValue({ ok: true, json: "{}" })
		const mutateCodexSpy = vi.spyOn(RuntimeServiceClient, "mutateCodexAccount").mockResolvedValue({ ok: true, json: "{}" })
		const inspectCtxSpy = vi.spyOn(RuntimeServiceClient, "inspectContext").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ tokens: 1200 }),
		})
		const skillsDagSpy = vi.spyOn(RuntimeServiceClient, "listSkillsDag").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ nodes: ["joyzoning"] }),
		})
		const onClose = vi.fn()

		render(<SovereignStudioPanel onClose={onClose} />)

		await waitFor(() => {
			expect(screen.getByTestId("profile-btn-fast")).toBeInTheDocument()
		})
		expect(screen.getByTestId("profile-btn-architect")).toHaveClass("bg-primary")
		fireEvent.click(screen.getByTestId("profile-btn-fast"))
		await waitFor(() => expect(setProfileSpy).toHaveBeenCalled())

		fireEvent.click(screen.getByTestId("inspect-context-btn"))
		await waitFor(() => {
			expect(inspectCtxSpy).toHaveBeenCalled()
			expect(screen.getByTestId("studio-inspect-output")).toHaveTextContent("1200")
		})
		fireEvent.click(screen.getByTestId("skills-dag-btn"))
		await waitFor(() => expect(skillsDagSpy).toHaveBeenCalled())
		const overviewJoySpy = vi.spyOn(RuntimeServiceClient, "runJoyCommand").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ status: "ok" }),
		})
		const ctxHistSpy = vi.spyOn(RuntimeServiceClient, "getContextHistory").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ text: "history", size: 7 }),
		})
		const stateInspectSpy = vi.spyOn(RuntimeServiceClient, "inspectRuntimeState").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ verified: 1 }),
		})
		const flightSpy = vi.spyOn(RuntimeServiceClient, "runFlightTest").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ passed: 5 }),
		})
		fireEvent.click(screen.getByTestId("overview-trust-btn"))
		await waitFor(() =>
			expect(overviewJoySpy).toHaveBeenCalledWith(
				expect.objectContaining({ command: "joy.trust" }),
			),
		)
		fireEvent.click(screen.getByTestId("overview-docs-btn"))
		await waitFor(() =>
			expect(overviewJoySpy).toHaveBeenCalledWith(
				expect.objectContaining({ command: "joy.docsCheck" }),
			),
		)
		fireEvent.click(screen.getByTestId("context-history-btn"))
		await waitFor(() => expect(ctxHistSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("state-inspect-btn"))
		await waitFor(() => expect(stateInspectSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("flight-test-btn"))
		await waitFor(() => expect(flightSpy).toHaveBeenCalled())

		const editQueueSpy = vi.spyOn(RuntimeServiceClient, "editQueuedTask").mockResolvedValue({ ok: true, json: "{}" })
		const removeQueueSpy = vi.spyOn(RuntimeServiceClient, "removeQueuedTask").mockResolvedValue({ ok: true, json: "{}" })
		const cancelAllSpy = vi.spyOn(RuntimeServiceClient, "cancelAllTasks").mockResolvedValue({ ok: true, json: "{}" })

		fireEvent.click(screen.getByTestId("codex-switch-acc_2"))
		await waitFor(() => expect(mutateCodexSpy).toHaveBeenCalled())

		await waitFor(() => expect(screen.getByTestId("queued-instructions-section")).toBeInTheDocument())
		fireEvent.change(screen.getByTestId("queue-input-q1"), { target: { value: "Updated queue" } })
		fireEvent.click(screen.getByTestId("queue-save-q1"))
		await waitFor(() => expect(editQueueSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("queue-remove-q1"))
		await waitFor(() => expect(removeQueueSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("queue-cancel-all-btn"))
		await waitFor(() => expect(cancelAllSpy).toHaveBeenCalled())

		// REWIND Checkpoints tab
		vi.spyOn(RuntimeServiceClient, "listCheckpoints").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ checkpoints: [{ id: "cp-1", label: "Before edit", files: 2, flagged: false }] }),
		})
		vi.spyOn(RuntimeServiceClient, "previewCheckpoint").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ diff: "+added line" }),
		})
		const flagSpy = vi.spyOn(RuntimeServiceClient, "flagCheckpoint").mockResolvedValue({ ok: true, json: "{}" })
		const restoreSpy = vi.spyOn(RuntimeServiceClient, "restoreCheckpoint").mockResolvedValue({ ok: true, json: "{}" })

		fireEvent.click(screen.getByTestId("studio-tab-checkpoints"))
		await waitFor(() => expect(screen.getByTestId("cp-preview-cp-1")).toBeInTheDocument())
		fireEvent.click(screen.getByTestId("cp-preview-cp-1"))
		await waitFor(() => expect(screen.getByTestId("checkpoint-preview-diff")).toHaveTextContent("+added line"))
		fireEvent.click(screen.getByTestId("cp-flag-cp-1"))
		await waitFor(() => expect(flagSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("cp-restore-cp-1"))
		await waitFor(() => expect(restoreSpy).toHaveBeenCalled())

		// Memory tab
		vi.spyOn(RuntimeServiceClient, "listMemory").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ keys: ["note_1"] }),
		})
		const writeMemSpy = vi.spyOn(RuntimeServiceClient, "writeMemory").mockResolvedValue({ ok: true, json: "{}" })
		const removeMemSpy = vi.spyOn(RuntimeServiceClient, "removeMemory").mockResolvedValue({ ok: true, json: "{}" })

		fireEvent.click(screen.getByTestId("studio-tab-memory"))
		await waitFor(() => expect(screen.getByTestId("memory-item-note_1")).toBeInTheDocument())
		fireEvent.change(screen.getByTestId("memory-key-input"), { target: { value: "note_2" } })
		fireEvent.change(screen.getByTestId("memory-content-input"), { target: { value: "hello" } })
		fireEvent.click(screen.getByTestId("memory-save-btn"))
		await waitFor(() => expect(writeMemSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("memory-delete-note_1"))
		await waitFor(() => expect(removeMemSpy).toHaveBeenCalled())

		// Swarm tab
		vi.spyOn(RuntimeServiceClient, "listSwarmHistory").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ formations: [{ id: "f1", objective: "Audit", status: "completed" }] }),
		})
		const classifySpy = vi.spyOn(RuntimeServiceClient, "classifySwarm").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ tier: "multi" }),
		})
		const reconcileSpy = vi.spyOn(RuntimeServiceClient, "reconcileSwarmFormation").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ status: "reconciled" }),
		})

		fireEvent.click(screen.getByTestId("studio-tab-swarm"))
		await waitFor(() => expect(screen.getByTestId("swarm-reconcile-f1")).toBeInTheDocument())
		fireEvent.change(screen.getByTestId("swarm-objective-input"), { target: { value: "Audit auth" } })
		fireEvent.click(screen.getByTestId("swarm-classify-btn"))
		await waitFor(() => expect(classifySpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("swarm-reconcile-f1"))
		await waitFor(() => expect(reconcileSpy).toHaveBeenCalled())
		expect(screen.getByTestId("swarm-resume-f1")).toBeInTheDocument()

		// Project tab
		vi.spyOn(RuntimeServiceClient, "discoverProject").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ defaultTarget: "web" }),
		})
		vi.spyOn(RuntimeServiceClient, "getProjectStatus").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ running: false }),
		})
		vi.spyOn(RuntimeServiceClient, "listProjectTasks").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ tasks: [{ id: "pt1", title: "Fix build", column: "todo" }] }),
		})
		const moveSpy = vi.spyOn(RuntimeServiceClient, "moveProjectTask").mockResolvedValue({ ok: true, json: "{}" })
		const healingSpy = vi.spyOn(RuntimeServiceClient, "setProjectHealing").mockResolvedValue({ ok: true, json: "{}" })
		const clearOutSpy = vi.spyOn(RuntimeServiceClient, "clearProjectOutput").mockResolvedValue({ ok: true, json: "{}" })

		fireEvent.click(screen.getByTestId("studio-tab-project"))
		await waitFor(() => expect(screen.getByTestId("task-move-done-pt1")).toBeInTheDocument())
		fireEvent.click(screen.getByTestId("task-move-done-pt1"))
		await waitFor(() => expect(moveSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("project-healing-btn"))
		await waitFor(() => expect(healingSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("project-clear-output-btn"))
		await waitFor(() => expect(clearOutSpy).toHaveBeenCalled())

		// Git tab
		vi.spyOn(RuntimeServiceClient, "getGitBranches").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ current: "main", branches: ["main", "feat/parity"] }),
		})
		vi.spyOn(RuntimeServiceClient, "getGitHubStatus").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ ghInstalled: true, ghAuthenticated: true, ghUser: "bozoegg", remoteName: "org/repo" }),
		})
		const gitRemoteSpy = vi.spyOn(RuntimeServiceClient, "runGitRemoteAction").mockImplementation(async (req) => {
			const parsed = JSON.parse(req.paramsJson) as { method?: string }
			if (parsed.method === "git.log") {
				return { ok: true, json: JSON.stringify({ commits: [{ hash: "abc1234", shortHash: "abc1234", subject: "Initial" }] }) }
			}
			return { ok: true, json: JSON.stringify({ ok: true, summary: "Remote action ok" }) }
		})
		const rawGitSpy = vi.spyOn(RuntimeServiceClient, "invokeRawRpc").mockImplementation(async (req) => {
			if (req.method === "changes.list") {
				return { ok: true, json: JSON.stringify({ entries: [{ path: "src/app.ts", status: "M" }] }) }
			}
			if (req.method === "changes.read") {
				return { ok: true, json: JSON.stringify({ diff: "@@ -1 +1 @@\n+const x = 1" }) }
			}
			return { ok: true, json: "{}" }
		})
		const stageSpy = vi.spyOn(RuntimeServiceClient, "stageGitFiles").mockResolvedValue({ ok: true, json: "{}" })
		const genMsgSpy = vi.spyOn(RuntimeServiceClient, "generateCommitMessage").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ message: "feat: sovereign parity" }),
		})
		const commitSpy = vi.spyOn(RuntimeServiceClient, "commitGitChanges").mockResolvedValue({ ok: true, json: "{}" })

		fireEvent.click(screen.getByTestId("studio-tab-git"))
		await waitFor(() => expect(screen.getByTestId("git-stage-all-btn")).toHaveTextContent("Stage All (1)"))
		fireEvent.click(screen.getByTestId("git-file-src/app.ts"))
		await waitFor(() => expect(screen.getByTestId("git-file-diff")).toHaveTextContent("+const x = 1"))
		fireEvent.click(screen.getByTestId("git-stage-all-btn"))
		await waitFor(() => expect(stageSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("git-unstage-all-btn"))
		fireEvent.click(screen.getByTestId("git-pull-btn"))
		fireEvent.click(screen.getByTestId("git-push-btn"))
		fireEvent.click(screen.getByTestId("git-fetch-btn"))
		fireEvent.click(screen.getByTestId("git-sync-btn"))
		fireEvent.click(screen.getByTestId("git-stash-btn"))
		fireEvent.change(screen.getByTestId("git-branch-select"), { target: { value: "feat/parity" } })
		fireEvent.click(screen.getByTestId("git-checkout-btn"))
		await waitFor(() => {
			const calls = rawGitSpy.mock.calls.map((c) => c[0])
			expect(calls.some((c) => c.method === "git.unstage" && JSON.parse(c.paramsJson).all === true)).toBe(true)
			expect(calls.some((c) => c.method === "git.checkout" && JSON.parse(c.paramsJson).target === "feat/parity")).toBe(true)
			expect(calls.some((c) => c.method === "git.pull")).toBe(true)
			expect(calls.some((c) => c.method === "git.push")).toBe(true)
			expect(calls.some((c) => c.method === "git.stash")).toBe(true)
		})
		fireEvent.click(screen.getByTestId("git-generate-msg-btn"))
		await waitFor(() => expect(genMsgSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("git-commit-btn"))
		await waitFor(() => expect(commitSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("git-commit-abc1234"))
		await waitFor(() =>
			expect(gitRemoteSpy).toHaveBeenCalledWith(
				expect.objectContaining({ paramsJson: expect.stringContaining("git.show") }),
			),
		)

		// Automation tab (Computer Use, Spatial Engine, Browser DOM, Skill Forge)
		const cuaSpy = vi.spyOn(RuntimeServiceClient, "runComputerAction").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ status: "healthy", displays: 1 }),
		})
		const spatialSpy = vi.spyOn(RuntimeServiceClient, "runSpatialAction").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ grounded: true, selector: "#submit" }),
		})
		const browserSpy = vi.spyOn(RuntimeServiceClient, "runBrowserAction").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ url: "https://example.com", elements: [] }),
		})
		const forgeSpy = vi.spyOn(RuntimeServiceClient, "forgeSkill").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ forged: "custom-op" }),
		})
		fireEvent.click(screen.getByTestId("studio-tab-automation"))
		await waitFor(() => expect(screen.getByTestId("studio-automation-tab")).toBeInTheDocument())
		fireEvent.click(screen.getByTestId("cua-capture-btn"))
		await waitFor(() => expect(cuaSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("spatial-ground-btn"))
		await waitFor(() => expect(spatialSpy).toHaveBeenCalled())
		fireEvent.click(screen.getByTestId("browser-snapshot-btn"))
		await waitFor(() => expect(browserSpy).toHaveBeenCalled())
		fireEvent.change(screen.getByTestId("skill-forge-input"), { target: { value: "custom-op" } })
		fireEvent.click(screen.getByTestId("skill-forge-btn"))
		await waitFor(() => expect(forgeSpy).toHaveBeenCalled())
		expect(screen.getByTestId("automation-output-pre")).toHaveTextContent("custom-op")

		// Walkthrough tab (deterministic activity stream + live diff preview)
		vi.spyOn(RuntimeServiceClient, "getRuntimeSnapshot").mockResolvedValue({
			ok: true,
			json: JSON.stringify({
				seq: 4,
				active: "run_wt_1",
				runs: [
					{
						id: "run_wt_1",
						state: "running",
						progressSummary: "1 running · 1 completed",
						activities: [
							{
								activityId: "wt-1",
								sequence: 2,
								phase: "writing",
								status: "in_progress",
								message: "Streaming diff · src/app.ts",
								files: ["src/app.ts"],
								preview: { kind: "diff", text: "--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1 +1 @@\n-old\n+new" },
							},
						],
					},
				],
			}),
		})
		fireEvent.click(screen.getByTestId("studio-tab-walkthrough"))
		await waitFor(() => expect(screen.getByTestId("walkthrough-item-wt-1")).toBeInTheDocument())
		expect(screen.getByTestId("walkthrough-seq-badge")).toHaveTextContent("seq #4")
		expect(screen.getByTestId("streaming-diff-card")).toBeInTheDocument()

		// Side Query tab
		vi.spyOn(RuntimeServiceClient, "sideQuery").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ response: "Side answer ready" }),
		})
		vi.spyOn(RuntimeServiceClient, "runSpiderCheck").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ summary: "0 issues", findings: [] }),
		})

		fireEvent.click(screen.getByTestId("studio-tab-sidequery"))
		fireEvent.change(screen.getByTestId("sidequery-input"), { target: { value: "What does this do?" } })
		fireEvent.click(screen.getByTestId("sidequery-submit-btn"))
		await waitFor(() => expect(screen.getByTestId("sidequery-answer")).toHaveTextContent("Side answer ready"))

		// Telemetry tab
		vi.spyOn(RuntimeServiceClient, "getExecutionTelemetry").mockResolvedValue({
			ok: true,
			json: JSON.stringify({
				telemetryOptIn: false,
				legalAccepted: true,
				sessionMetrics: {
					turns: 3,
					tokensIn: 4200,
					tokensOut: 950,
					totalCostUsd: 0.0142,
					provider: "anthropic",
					model: "claude-sonnet-4-5",
				},
				snapshot: {
					lifecyclePhase: "completed",
					activityKind: "completed",
					narrativeHeadline: "Completed",
					narrativeSummary: "Finished cleanly.",
					timing: { totalElapsedMs: 2400, queueMs: 300, externalWaitMs: 1200, toolExecMs: 800 },
					completedChecksCount: 2,
					observedActivityCount: 4,
				},
				meowacc: {
					authenticated: true,
					planTier: "open_access",
					orgName: "Sovereign",
					currentMonthSpendUsd: 10,
					monthlyBudgetCapUsd: 100,
					permissionsSummaryLine: "Open Access · 250 seats · 32 windows · Swarm + Critical Review",
					effectivePermissions: {
						tierLabel: "Open Access",
						agentSwarmEnabled: true,
						criticalReviewEnabled: true,
						studioProjectsEnabled: true,
					},
				},
				telemetrySync: { syncedTurns: 7, pendingTurns: 0 },
				personalInsights: { kpis: { total_sessions: 4, total_turns: 18, open_error_codes_count: 1 } },
				creditWatch: { standing: "healthy" },
				harnessTrends: { passRate: 1 },
			}),
		})
		const syncEntSpy = vi.spyOn(RuntimeServiceClient, "syncMeowAccEntitlement").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ authenticated: true, planTier: "open_access", orgName: "Sovereign" }),
		})
		const optSpy = vi.spyOn(RuntimeServiceClient, "setTelemetryOptIn").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ telemetryOptIn: true }),
		})
		fireEvent.click(screen.getByTestId("studio-tab-telemetry"))
		await waitFor(() => expect(screen.getByTestId("telemetry-phase-badge")).toHaveTextContent("completed"))
		expect(screen.getByTestId("timing-total-ms")).toHaveTextContent("2.4s")
		expect(screen.getByTestId("telemetry-creditwatch-json")).toHaveTextContent("healthy")
		expect(screen.getByTestId("telemetry-session-metrics")).toHaveTextContent("$0.0142")
		expect(screen.getByTestId("telemetry-permissions-summary")).toHaveTextContent("Open Access")
		expect(screen.getByTestId("telemetry-sync-status")).toHaveTextContent("7 synced · 0 queued")
		expect(screen.getByTestId("telemetry-personal-insights")).toHaveTextContent("30d Sessions: 4")
		fireEvent.click(screen.getByTestId("telemetry-sync-entitlement-btn"))
		await waitFor(() => expect(syncEntSpy).toHaveBeenCalledTimes(1))
		fireEvent.click(screen.getByTestId("telemetry-optin-toggle"))
		await waitFor(() => expect(optSpy).toHaveBeenCalled())

		// MEOW-JOY tab
		const joySpy = vi.spyOn(RuntimeServiceClient, "runJoyCommand").mockImplementation(async (req) => {
			if (req.command === "joy.check") {
				return {
					ok: true,
					json: JSON.stringify({
						findings: [{ file: "src/app.ts", line: 1, code: "SPI-206", message: "Missing layer header" }],
					}),
				}
			}
			return { ok: true, json: JSON.stringify({ status: "ok", command: req.command }) }
		})
		fireEvent.click(screen.getByTestId("studio-tab-joy"))
		fireEvent.click(screen.getByTestId("joy-check-btn"))
		await waitFor(() => expect(joySpy).toHaveBeenCalled())
		expect(screen.getByTestId("joy-findings-list")).toHaveTextContent("SPI-206")
		fireEvent.change(screen.getByTestId("joy-explain-input"), { target: { value: "ZENITH" } })
		fireEvent.click(screen.getByTestId("joy-explain-btn"))
		await waitFor(() => expect(screen.getByTestId("joy-output-pre")).toHaveTextContent("joy.explain"))

		fireEvent.click(screen.getByTestId("studio-close-btn"))
		expect(onClose).toHaveBeenCalledTimes(1)
	})
})
