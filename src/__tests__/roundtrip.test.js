// [LAYER: UI]
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { AccountServiceClient, BrowserServiceClient, CheckpointsServiceClient, FileServiceClient, McpServiceClient, ModelsServiceClient, RuntimeServiceClient, SlashServiceClient, StateServiceClient, TaskServiceClient, UiServiceClient, WorktreeServiceClient, } from "@generated/client/rpc-client";
import { UserOrganizationUpdateRequest } from "@shared/proto/dietcode/account";
import { CheckpointRestoreRequest } from "@shared/proto/dietcode/checkpoints";
import { BooleanRequest, EmptyRequest, Int64Request, StringArrayRequest, StringRequest } from "@shared/proto/dietcode/common";
import { AddRemoteMcpServerRequest } from "@shared/proto/dietcode/mcp";
import { ApiProvider, UpdateApiConfigurationPartialRequest } from "@shared/proto/dietcode/models";
import { CodexAccountMutationRequest, MeowAccDeviceStartRequest, ProjectTaskMoveRequest, QueuedTaskEditRequest, RawJsonRequest, RawRpcRequest, SetPostureRequest, SwarmStreamRequest, TaskDeferralRequest, } from "@shared/proto/dietcode/runtime";
import { PlanActMode, UpdateSettingsRequest } from "@shared/proto/dietcode/state";
import { AskResponseRequest, ExplainChangesRequest, NewTaskRequest } from "@shared/proto/dietcode/task";
import { createTestRpcHarness } from "@testing/harness";
import { afterEach, describe, expect, it, vi } from "vitest";
class MockRuntimeClient {
    calls = [];
    listeners = new Set();
    running = true;
    async start() {
        this.running = true;
        return { protocol: 1, runtime: "heav3ns-micro", workspace: "ws-mock", session: "sess-mock", path: "/workspace/demo" };
    }
    isRunning() {
        return this.running;
    }
    async request(method, params = {}) {
        this.calls.push({ method, params });
        if (method === "task.submit") {
            return { accepted: true, run: { id: "run_mock_1", state: "running" } };
        }
        if (method === "models.list") {
            return {
                provider: "openai",
                model: "gpt-4.1",
                providers: [{ id: "openai", models: ["gpt-4.1", "o3"] }],
            };
        }
        if (method === "posture.set" || method === "posture.step") {
            return { posture: params.posture ?? "plan" };
        }
        if (method === "checkpoint.preview") {
            return { diff: "--- a/foo.ts\n+++ b/foo.ts\n+hello\n", total: 1 };
        }
        if (method === "checkpoint.list") {
            return { checkpoints: [{ id: "snap-1", label: "Checkpoint #1" }] };
        }
        if (method === "changes.list") {
            return { files: [{ path: "src/index.ts", status: "modified" }] };
        }
        if (method === "changes.read") {
            return { diff: "@@ -1,1 +1,2 @@\n-old\n+new\n" };
        }
        if (method === "status") {
            return { saved: true, accounts: [{ id: "acc_codex", label: "Work" }] };
        }
        if (method === "meowaccDeviceStart") {
            return { verificationUri: "https://meowacc.dev/device", deviceCode: "dev_code_123" };
        }
        if (method === "profile.set") {
            return { activeProfile: { id: params.id }, posture: "auto_review" };
        }
        if (method === "meowaccStatus") {
            return {
                authenticated: true,
                accountId: "acc_1",
                displayName: "Bozo",
                seatHandle: "bozo@meowacc.dev",
                orgId: "org_1",
                monthlyBudgetCapUsd: 100,
                currentMonthSpendUsd: 12.5,
                workspaces: [
                    { orgId: "org_1", orgName: "Studio", role: "owner", active: true },
                    { orgId: "org_2", orgName: "Lab", role: "member", active: false },
                ],
            };
        }
        if (method === "meowaccSwitchOrg") {
            return {
                authenticated: true,
                accountId: "acc_1",
                displayName: "Bozo",
                orgId: params.orgId,
                workspaces: [],
            };
        }
        if (method === "side.query") {
            return { response: "Side answer" };
        }
        return { ok: true };
    }
    onEvent(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    emit(event) {
        for (const listener of this.listeners)
            listener(event);
    }
    getInfo() {
        return { binaryPath: "mock", workspacePath: "/workspace/demo", capabilities: ["native"] };
    }
    getHealth() {
        return {
            running: this.running,
            binaryPath: "mock",
            workspacePath: "/workspace/demo",
            version: "1.1.12",
            uptimeMs: 1000,
            crashCount: 0,
            restartEpoch: 1,
            stderrTail: [],
            capabilities: ["native"],
        };
    }
    async dispose() {
        this.running = false;
        this.listeners.clear();
    }
}
describe("MEOWACC-VS Full-Stack ProtoBus Roundtrip", () => {
    let harness;
    afterEach(async () => {
        if (harness) {
            await harness.dispose();
            harness = undefined;
        }
    });
    it("hydrates ExtensionState via StateService.subscribeToState and updates settings + posture", async () => {
        const mockRt = new MockRuntimeClient();
        harness = createTestRpcHarness({ runtime: mockRt });
        const snapshots = [];
        const unsub = StateServiceClient.subscribeToState(EmptyRequest.create({}), {
            onResponse: (state) => {
                snapshots.push(JSON.parse(state.stateJson));
            },
        });
        await vi.waitFor(() => expect(snapshots.length).toBeGreaterThanOrEqual(1));
        expect(snapshots[0]?.mode).toBe("act");
        await StateServiceClient.updateSettings(UpdateSettingsRequest.create({
            mode: PlanActMode.PLAN,
            preferredLanguage: "Japanese",
        }));
        await vi.waitFor(() => expect(snapshots.some((s) => s.mode === "plan" && s.preferredLanguage === "Japanese")).toBe(true));
        expect(harness.controller.getActivePosture()).toBe("plan");
        unsub();
    });
    it("isolates API secrets in 0o600 secrets.json and maps ApiProvider enum to runtime", async () => {
        const mockRt = new MockRuntimeClient();
        harness = createTestRpcHarness({ runtime: mockRt });
        await ModelsServiceClient.updateApiConfigurationPartial(UpdateApiConfigurationPartialRequest.create({
            apiConfiguration: {
                openAiApiKey: "sk-test-secret-12345",
                actModeApiProvider: ApiProvider.NOUSRESEARCH,
                actModeNousResearchModelId: "hermes-3",
            },
            updateMask: ["openAiApiKey", "actModeApiProvider", "actModeNousResearchModelId"],
        }));
        expect(harness.storage.secrets.get("openAiApiKey")).toBe("sk-test-secret-12345");
        const extState = await harness.controller.getExtensionState();
        expect(extState.apiConfiguration.actModeApiProvider).toBe("nousResearch");
        const globalJson = fs.readFileSync(path.join(harness.storage.dataDir, "globalState.json"), "utf8");
        expect(globalJson).not.toContain("sk-test-secret-12345");
        expect(mockRt.calls.some((c) => c.method === "provider.saveKey" && c.params.provider === "openai")).toBe(true);
        expect(mockRt.calls.some((c) => c.method === "models.select" && c.params.provider === "nous-research" && c.params.model === "hermes-3")).toBe(true);
    });
    it("executes TaskService.newTask, streams activity/approval, opens checkpoint diff, and explains changes", async () => {
        const mockRt = new MockRuntimeClient();
        const openDiffSpy = vi.fn(async () => ({}));
        harness = createTestRpcHarness({
            runtime: mockRt,
            hostBridge: { windowClient: { openDiff: openDiffSpy } },
        });
        const partials = [];
        const unsubPartial = UiServiceClient.subscribeToPartialMessage(EmptyRequest.create({}), {
            onResponse: (msg) => partials.push(msg.text),
        });
        const taskRes = await TaskServiceClient.newTask(NewTaskRequest.create({ text: "Refactor utils", images: [], files: [] }));
        expect(taskRes.value).toMatch(/^task_/);
        expect(mockRt.calls.some((c) => c.method === "task.submit" && c.params.posture === "accept_edits")).toBe(true);
        mockRt.emit({
            type: "activity",
            payload: { activityId: "act-1", phase: "responding", status: "in_progress", message: "Starting...", timestamp: 101 },
        });
        await vi.waitFor(async () => {
            const s = await harness.controller.getExtensionState();
            expect(s.dietcodeMessages.some((m) => m.text === "Starting...")).toBe(true);
        });
        mockRt.emit({
            type: "activity",
            payload: { activityId: "act-1", phase: "responding", status: "in_progress", message: "Working...", timestamp: 101 },
        });
        await vi.waitFor(() => expect(partials).toContain("Working..."));
        mockRt.emit({
            type: "approval.requested",
            payload: {
                id: "run_mock_1",
                state: "awaiting_approval",
                approval: { id: "apr_1", tool: "run_command", args: "npm test", reason: "Run tests" },
            },
        });
        await vi.waitFor(async () => {
            const s = await harness.controller.getExtensionState();
            expect(s.dietcodeMessages.some((m) => m.type === "ask" && m.ask === "command")).toBe(true);
        });
        await TaskServiceClient.askResponse(AskResponseRequest.create({ responseType: "yesButtonClicked", text: "", images: [], files: [] }));
        expect(mockRt.calls.some((c) => c.method === "approval.resolve" && c.params.id === "apr_1")).toBe(true);
        mockRt.emit({
            type: "run.state",
            payload: {
                id: "run_mock_1",
                state: "completed",
                checkpointBefore: "snap-0",
                checkpointAfter: "snap-1",
                response: "Finished refactoring",
                receipt: { usage: { inputTokens: 150, outputTokens: 60, costUsd: 0.005 } },
            },
        });
        await vi.waitFor(async () => {
            const s = await harness.controller.getExtensionState();
            expect(s.dietcodeMessages.some((m) => m.say === "completion_result" && m.text === "Finished refactoring")).toBe(true);
            expect(s.dietcodeMessages.some((m) => m.ask === "completion_result" && m.text === "HAS_CHANGES")).toBe(true);
            const apiReq = s.dietcodeMessages.find((m) => m.say === "api_req_started");
            expect(JSON.parse(apiReq?.text ?? "{}")).toMatchObject({ tokensIn: 150, tokensOut: 60, cost: 0.005 });
        });
        await CheckpointsServiceClient.checkpointDiff(Int64Request.create({ value: 0 }));
        expect(openDiffSpy).toHaveBeenCalledTimes(1);
        await CheckpointsServiceClient.checkpointRestore(CheckpointRestoreRequest.create({ number: 0, restoreType: "workspace" }));
        expect(mockRt.calls.some((c) => c.method === "checkpoint.restore" && c.params.id === "snap-1")).toBe(true);
        const explainPhases = [];
        await new Promise((resolve) => {
            TaskServiceClient.streamExplainChanges(ExplainChangesRequest.create({ messageTs: 0 }), {
                onResponse: (p) => explainPhases.push(p.phase),
                onComplete: () => resolve(),
            });
        });
        expect(explainPhases).toEqual(["discovering", "explaining", "complete"]);
        await TaskServiceClient.clearTask(EmptyRequest.create({}));
        unsubPartial();
    });
    it("handles RuntimeService RPCs, raw RPC allowlist, and MEOWACC AccountService flows", async () => {
        const mockRt = new MockRuntimeClient();
        harness = createTestRpcHarness({ runtime: mockRt });
        const postureRes = await RuntimeServiceClient.setPosture(SetPostureRequest.create({ posture: "auto_review" }));
        expect(postureRes.ok).toBe(true);
        expect(JSON.parse(postureRes.json).posture).toBe("auto_review");
        const sideRes = await RuntimeServiceClient.sideQuery(StringRequest.create({ value: "What does this do?" }));
        expect(sideRes.ok).toBe(true);
        expect(JSON.parse(sideRes.json).response).toBe("Side answer");
        const spiderRes = await RuntimeServiceClient.runSpiderCheck(StringArrayRequest.create({ value: ["src/main.rs"] }));
        expect(spiderRes.ok).toBe(true);
        const healthRes = await RuntimeServiceClient.getRuntimeHealth(EmptyRequest.create({}));
        expect(healthRes.ok).toBe(true);
        expect(JSON.parse(healthRes.json)).toMatchObject({ running: true, posture: "auto_review" });
        const rawOk = await RuntimeServiceClient.invokeRawRpc(RawRpcRequest.create({ method: "computer.health", paramsJson: "{}" }));
        expect(rawOk.ok).toBe(true);
        await expect(RuntimeServiceClient.invokeRawRpc(RawRpcRequest.create({ method: "forbidden.exec", paramsJson: "{}" }))).rejects.toThrow(/Disallowed/);
        const orgs = await AccountServiceClient.getUserOrganizations(EmptyRequest.create({}));
        expect(orgs.organizations).toHaveLength(2);
        const credits = await AccountServiceClient.getUserCredits(EmptyRequest.create({}));
        expect(credits.balance?.currentBalance).toBe(87.5);
        await AccountServiceClient.setUserOrganization(UserOrganizationUpdateRequest.create({ organizationId: "org_2" }));
        expect(mockRt.calls.some((c) => c.method === "meowaccSwitchOrg" && c.params.orgId === "org_2")).toBe(true);
        await AccountServiceClient.accountLogoutClicked(EmptyRequest.create({}));
        expect(mockRt.calls.some((c) => c.method === "meowaccSignOut")).toBe(true);
    });
    it("handles McpService, FileService (base64 selectFiles), and WorktreeService RPCs", async () => {
        const tmpImg = path.join(os.tmpdir(), `meowacc-test-${Date.now()}.png`);
        fs.writeFileSync(tmpImg, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
        harness = createTestRpcHarness({
            hostBridge: {
                windowClient: {
                    showOpenDialog: async () => ({ paths: [tmpImg, "/workspace/demo/readme.md"] }),
                },
            },
        });
        try {
            const selected = await FileServiceClient.selectFiles(BooleanRequest.create({ value: true }));
            expect(selected.values1[0]).toMatch(/^data:image\/png;base64,/);
            expect(selected.values2).toEqual(["/workspace/demo/readme.md"]);
        }
        finally {
            fs.rmSync(tmpImg, { force: true });
        }
        const mcpAdded = await McpServiceClient.addRemoteMcpServer(AddRemoteMcpServerRequest.create({
            serverName: "local-mcp",
            serverUrl: "http://127.0.0.1:8080/mcp",
        }));
        expect(mcpAdded.mcpServers).toHaveLength(1);
        await FileServiceClient.copyToClipboard(StringRequest.create({ value: "hello" }));
        const wtDefaults = await WorktreeServiceClient.getWorktreeDefaults(EmptyRequest.create({}));
        expect(wtDefaults.suggestedBranch).toContain("worktree/meowacc-");
    });
    it("preserves multi-turn follow-up conversation, approval deny feedback, attachment composition, delete cleanup, and live posture/spider/compact sync", async () => {
        const mockRt = new MockRuntimeClient();
        harness = createTestRpcHarness({ runtime: mockRt });
        const pushedEvents = [];
        const unsubEvents = RuntimeServiceClient.subscribeToRuntimeEvents(EmptyRequest.create({}), {
            onResponse: (ev) => pushedEvents.push(ev.eventType),
        });
        const spiderReports = [];
        const unsubSpider = harness.controller.onSpiderReport((r) => spiderReports.push(r.findings?.length ?? 0));
        // 1. Start task with attachments
        const { value: taskId } = await TaskServiceClient.newTask(NewTaskRequest.create({ text: "Initial task", images: ["data:image/png;base64,AAAA"], files: ["src/a.ts"] }));
        const firstSubmit = mockRt.calls.find((c) => c.method === "task.submit");
        expect(String(firstSubmit?.params.text)).toContain("<attached_files>");
        expect(String(firstSubmit?.params.text)).toContain("<attached_images>");
        // Complete first turn
        mockRt.emit({ type: "run.state", payload: { id: "r1", state: "completed", response: "Done 1" } });
        await vi.waitFor(async () => {
            const s = await harness.controller.getExtensionState();
            expect(s.dietcodeMessages.some((m) => m.ask === "completion_result")).toBe(true);
        });
        // 2. Follow-up via askResponse preserves prior messages & same taskId
        await TaskServiceClient.askResponse(AskResponseRequest.create({ responseType: "messageResponse", text: "Follow-up question", images: [], files: [] }));
        const stateAfterFollowup = await harness.controller.getExtensionState();
        expect(stateAfterFollowup.currentTaskItem?.id).toBe(taskId);
        expect(stateAfterFollowup.dietcodeMessages.some((m) => m.say === "task" && m.text === "Initial task")).toBe(true);
        expect(stateAfterFollowup.dietcodeMessages.some((m) => m.say === "user_feedback" && m.text === "Follow-up question")).toBe(true);
        // 3. Approval deny with feedback preserves feedback message
        mockRt.emit({
            type: "approval.requested",
            payload: { id: "r2", state: "awaiting_approval", approval: { id: "apr_2", tool: "run_command", args: "rm -rf" } },
        });
        await vi.waitFor(async () => {
            const s = await harness.controller.getExtensionState();
            expect(s.dietcodeMessages.some((m) => m.type === "ask" && m.ask === "command")).toBe(true);
        });
        await TaskServiceClient.askResponse(AskResponseRequest.create({ responseType: "noButtonClicked", text: "Use safer command", images: [], files: [] }));
        expect(mockRt.calls.some((c) => c.method === "approval.resolve" && c.params.decision === "deny")).toBe(true);
        const stateAfterDeny = await harness.controller.getExtensionState();
        expect(stateAfterDeny.dietcodeMessages.some((m) => m.say === "user_feedback" && m.text === "Use safer command")).toBe(true);
        // 4. Posture step, spider check, and slash condense broadcast live events & persist info
        await harness.controller.stepActivePosture();
        await RuntimeServiceClient.runSpiderCheck(StringArrayRequest.create({ value: ["src/a.ts"] }));
        await SlashServiceClient.condense(StringRequest.create({ value: "" }));
        await vi.waitFor(() => {
            expect(pushedEvents).toContain("posture.changed");
            expect(pushedEvents).toContain("spider.checked");
            expect(spiderReports.length).toBeGreaterThanOrEqual(1);
        });
        const stateAfterCondense = await harness.controller.getExtensionState();
        expect(stateAfterCondense.dietcodeMessages.some((m) => m.say === "info")).toBe(true);
        // 5. Chat transcript lives in sharded ChatHistoryStore (not monolithic workspaceState) and deleteTasks cleans it up
        expect(harness.storage.workspaceState.get(`taskMessages:${taskId}`)).toBeUndefined();
        expect(harness.storage.chatHistory.hasMessages(taskId)).toBe(true);
        await harness.controller.deleteTasks([taskId]);
        expect(harness.storage.chatHistory.hasMessages(taskId)).toBe(false);
        expect(harness.storage.chatHistory.getHistoryItem(taskId)).toBeUndefined();
        unsubEvents();
        unsubSpider();
    });
    it("aligns conversation.create with taskId, supports 3-mode checkpointRestore, explains changes, hydrates Codex auth, and cleans up device polling", async () => {
        const mockRt = new MockRuntimeClient();
        const openDiffSpy = vi.fn(async () => ({}));
        harness = createTestRpcHarness({
            runtime: mockRt,
            hostBridge: { windowClient: { openDiff: openDiffSpy } },
        });
        // 1. First task creates matching conversation ID in runtime
        const { value: taskId } = await TaskServiceClient.newTask(NewTaskRequest.create({ text: "Verify parity", images: [], files: [] }));
        expect(mockRt.calls.some((c) => c.method === "conversation.create" && c.params.id === taskId)).toBe(true);
        // Verify Codex auth hydration ran during ensureRuntime() -> hydrateFromRuntime()
        await vi.waitFor(async () => {
            const s = await harness.controller.getExtensionState();
            expect(s.openAiCodexIsAuthenticated).toBe(true);
        });
        // 2. streamExplainChanges fetches changes.read and opens walkthrough diff
        const progressFrames = [];
        await new Promise((resolve) => {
            TaskServiceClient.streamExplainChanges(ExplainChangesRequest.create({ messageTs: 0 }), {
                onResponse: (p) => progressFrames.push({ phase: p.phase, commentCount: p.commentCount }),
                onComplete: () => resolve(),
            });
        });
        expect(mockRt.calls.some((c) => c.method === "changes.read" && c.params.path === "src/index.ts")).toBe(true);
        expect(progressFrames.at(-1)).toEqual({ phase: "complete", commentCount: 1 });
        expect(openDiffSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "MEOWACC Explain Changes", language: "markdown" }));
        // 3. 3-mode checkpointRestore: "task" only truncates messages without calling checkpoint.restore
        mockRt.emit({
            type: "run.state",
            payload: { id: "r_cp", state: "completed", checkpointAfter: "snap-cp", response: "Checkpoint turn" },
        });
        await vi.waitFor(async () => {
            const s = await harness.controller.getExtensionState();
            expect(s.dietcodeMessages.some((m) => m.say === "completion_result")).toBe(true);
        });
        const beforeMsgs = (await harness.controller.getExtensionState()).dietcodeMessages;
        const firstTs = beforeMsgs[0].ts;
        await CheckpointsServiceClient.checkpointRestore(CheckpointRestoreRequest.create({ number: firstTs, restoreType: "task" }));
        expect(mockRt.calls.some((c) => c.method === "checkpoint.restore")).toBe(false);
        expect((await harness.controller.getExtensionState()).dietcodeMessages).toHaveLength(1);
        // "workspace" calls checkpoint.restore without truncating messages
        await CheckpointsServiceClient.checkpointRestore(CheckpointRestoreRequest.create({ number: 0, restoreType: "workspace" }));
        expect(mockRt.calls.some((c) => c.method === "checkpoint.restore" && c.params.id === "snap-1")).toBe(true);
        expect((await harness.controller.getExtensionState()).dietcodeMessages).toHaveLength(1);
        // 4. accountLoginClicked registers device poll timer cleaned up deterministically on dispose()
        const loginRes = await AccountServiceClient.accountLoginClicked(EmptyRequest.create({}));
        expect(loginRes.value).toBe("https://meowacc.dev/device");
        await harness.dispose();
        harness = undefined;
    });
    it("hot-swaps runtime via Controller.replaceRuntime, disposes old runtime, re-syncs posture, and notifies health listeners", async () => {
        const rtA = new MockRuntimeClient();
        const disposeSpy = vi.spyOn(rtA, "dispose");
        harness = createTestRpcHarness({ runtime: rtA });
        const healthEvents = [];
        const unsubHealth = harness.controller.onRuntimeHealthChanged((h) => healthEvents.push(h));
        const pushedEvents = [];
        const unsubEvents = RuntimeServiceClient.subscribeToRuntimeEvents(EmptyRequest.create({}), {
            onResponse: (ev) => pushedEvents.push(ev.eventType),
        });
        await harness.controller.setActivePosture("plan");
        const rtB = new MockRuntimeClient();
        await harness.controller.replaceRuntime(rtB);
        expect(disposeSpy).toHaveBeenCalledTimes(1);
        expect(harness.controller.runtime).toBe(rtB);
        expect(rtB.calls.some((c) => c.method === "posture.set" && c.params.posture === "plan")).toBe(true);
        expect(healthEvents).toContain(true);
        await vi.waitFor(() => {
            expect(pushedEvents).toContain("runtime.reconnected");
        });
        unsubHealth();
        unsubEvents();
    });
    it("dispatches all 14 extended Phase 1 RuntimeService RPCs and rejects invalid Codex mutations", async () => {
        const mockRt = new MockRuntimeClient();
        harness = createTestRpcHarness({ runtime: mockRt });
        await RuntimeServiceClient.editQueuedTask(QueuedTaskEditRequest.create({ taskId: "q1", text: "Updated" }));
        await RuntimeServiceClient.removeQueuedTask(StringRequest.create({ value: "q1" }));
        await RuntimeServiceClient.cancelAllTasks(EmptyRequest.create({}));
        await RuntimeServiceClient.resumeTask(StringRequest.create({ value: "t1" }));
        await RuntimeServiceClient.listProjectTasks(EmptyRequest.create({}));
        await RuntimeServiceClient.moveProjectTask(ProjectTaskMoveRequest.create({ taskId: "pt1", column: "done", index: 0 }));
        await RuntimeServiceClient.listSwarmHistory(EmptyRequest.create({}));
        await RuntimeServiceClient.reconcileSwarmFormation(StringRequest.create({ value: "f1" }));
        await RuntimeServiceClient.updateSwarmSettings(RawJsonRequest.create({ paramsJson: '{"maxSpecialists":4}' }));
        await RuntimeServiceClient.getContextHistory(EmptyRequest.create({}));
        await RuntimeServiceClient.configureHygiene(RawJsonRequest.create({ paramsJson: '{"enabled":true}' }));
        await RuntimeServiceClient.getSoulStatus(EmptyRequest.create({}));
        await RuntimeServiceClient.listCodexAccounts(EmptyRequest.create({}));
        await RuntimeServiceClient.mutateCodexAccount(CodexAccountMutationRequest.create({ action: "switch", account: "acc_1" }));
        const methods = mockRt.calls.map((c) => c.method);
        for (const expected of [
            "task.edit",
            "task.remove",
            "task.cancelAll",
            "task.resume",
            "project.tasks.list",
            "project.tasks.move",
            "agentSwarm.formHistory",
            "agentSwarm.formReconcile",
            "agentSwarm.settings",
            "context.history",
            "hygiene.configure",
            "soul.status",
            "accounts",
            "switch",
        ]) {
            expect(methods).toContain(expected);
        }
        await expect(RuntimeServiceClient.mutateCodexAccount(CodexAccountMutationRequest.create({ action: "exec" }))).rejects.toThrow(/Unsupported Codex account action/);
    });
    it("syncs posture on setProfile and dispatches Phase 5 project/skills/git RPCs", async () => {
        const mockRt = new MockRuntimeClient();
        harness = createTestRpcHarness({ runtime: mockRt });
        await RuntimeServiceClient.setProfile(StringRequest.create({ value: "architect" }));
        expect(harness.controller.getActivePosture()).toBe("auto_review");
        await RuntimeServiceClient.setProjectHealing(BooleanRequest.create({ value: true }));
        await RuntimeServiceClient.clearProjectOutput(EmptyRequest.create({}));
        await RuntimeServiceClient.listSkillsDag(EmptyRequest.create({}));
        await RuntimeServiceClient.lintSkills(EmptyRequest.create({}));
        await RuntimeServiceClient.getGitBranches(EmptyRequest.create({}));
        await RuntimeServiceClient.stageGitFiles(StringArrayRequest.create({ value: [] }));
        await RuntimeServiceClient.stageGitFiles(StringArrayRequest.create({ value: ["src/index.ts"] }));
        await RuntimeServiceClient.commitGitChanges(StringRequest.create({ value: "feat: parity" }));
        await RuntimeServiceClient.generateCommitMessage(EmptyRequest.create({}));
        expect(mockRt.calls.some((c) => c.method === "git.stage" && c.params.all === true)).toBe(true);
        expect(mockRt.calls.some((c) => c.method === "git.stage" && c.params.path === "src/index.ts")).toBe(true);
        const methods = mockRt.calls.map((c) => c.method);
        for (const expected of [
            "project.healing",
            "project.clearOutput",
            "skills.dag",
            "skills.lint",
            "git.branchList",
            "git.stage",
            "git.commit",
            "git.generateCommitMessage",
        ]) {
            expect(methods).toContain(expected);
        }
    });
    it("dispatches onboarding and execution telemetry ProtoBus RPCs cleanly", async () => {
        const mockRt = new MockRuntimeClient();
        harness = createTestRpcHarness({ runtime: mockRt });
        const statusRes = await RuntimeServiceClient.getOnboardingStatus(EmptyRequest.create({}));
        expect(statusRes.ok).toBe(true);
        const optRes = await RuntimeServiceClient.setTelemetryOptIn(BooleanRequest.create({ value: true }));
        expect(optRes.ok).toBe(true);
        expect(JSON.parse(optRes.json).telemetryOptIn).toBe(true);
        const telRes = await RuntimeServiceClient.getExecutionTelemetry(EmptyRequest.create({}));
        expect(telRes.ok).toBe(true);
        expect(JSON.parse(telRes.json).telemetryOptIn).toBe(true);
        expect(JSON.parse(telRes.json).snapshot.connected).toBe(true);
        await RuntimeServiceClient.syncMeowAccEntitlement(EmptyRequest.create({}));
        await RuntimeServiceClient.switchMeowAccWorkspace(StringRequest.create({ value: "org_2" }));
        await RuntimeServiceClient.startMeowAccDeviceFlow(MeowAccDeviceStartRequest.create({ provider: "google" }));
        await RuntimeServiceClient.cancelMeowAccDeviceFlow(EmptyRequest.create({}));
        await RuntimeServiceClient.signOutMeowAcc(EmptyRequest.create({}));
        expect(mockRt.calls.some((c) => c.method === "meowaccSwitchOrg" && c.params.orgId === "org_2")).toBe(true);
        expect(mockRt.calls.some((c) => c.method === "meowaccSignOut")).toBe(true);
    });
    it("dispatches Computer Use, Browser, Spatial, Skill Forge, Swarm Stream, Flight, GitHub & live models.changed sync", async () => {
        const mockRt = new MockRuntimeClient();
        harness = createTestRpcHarness({ runtime: mockRt });
        await RuntimeServiceClient.runComputerAction(RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "capture" }) }));
        await RuntimeServiceClient.runComputerAction(RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "observe" }) }));
        await RuntimeServiceClient.runBrowserAction(RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "snapshot" }) }));
        await RuntimeServiceClient.runBrowserAction(RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "navigate", url: "https://example.com" }) }));
        await RuntimeServiceClient.runSpatialAction(RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "ground", targetSelector: "#btn" }) }));
        await RuntimeServiceClient.forgeSkill(RawJsonRequest.create({ paramsJson: JSON.stringify({ prompt: "audit-skill" }) }));
        await RuntimeServiceClient.getSwarmStream(SwarmStreamRequest.create({ formationId: "formation-1", specialistId: "spec-1" }));
        await RuntimeServiceClient.setTaskDeferral(TaskDeferralRequest.create({ enabled: true }));
        await RuntimeServiceClient.inspectRuntimeState(EmptyRequest.create({}));
        await RuntimeServiceClient.runFlightTest(EmptyRequest.create({}));
        await RuntimeServiceClient.repairProject(StringRequest.create({ value: "launch-7" }));
        await RuntimeServiceClient.getGitHubStatus(EmptyRequest.create({}));
        await RuntimeServiceClient.runGitRemoteAction(RawJsonRequest.create({ paramsJson: JSON.stringify({ method: "git.log" }) }));
        await expect(RuntimeServiceClient.runGitRemoteAction(RawJsonRequest.create({ paramsJson: JSON.stringify({ method: "git.evilExec" }) }))).rejects.toThrow(/Unsupported Git remote action/);
        await BrowserServiceClient.getBrowserConnectionInfo(EmptyRequest.create({}));
        const methods = mockRt.calls.map((c) => c.method);
        for (const expected of [
            "computer.capture",
            "computer.observe",
            "browser.snapshot",
            "browser.navigate",
            "spatial.ground",
            "skills.forge",
            "agentSwarm.formStream",
            "task.defer",
            "state.inspect",
            "flight",
            "task.submit",
            "git.githubStatus",
            "git.log",
        ]) {
            expect(methods).toContain(expected);
        }
        expect(methods).not.toContain("browser.status");
        // Live models.changed event syncs provider, model & reasoning into persisted apiConfiguration
        mockRt.emit({
            type: "models.changed",
            payload: { provider: "anthropic", model: "claude-sonnet-4-5", reasoningEffort: "high" },
        });
        await vi.waitFor(async () => {
            const state = await harness.controller.getExtensionState();
            expect(state.apiConfiguration?.actModeApiProvider).toBe("anthropic");
            expect(state.apiConfiguration?.actModeApiModelId).toBe("claude-sonnet-4-5");
            expect(state.apiConfiguration?.actModeReasoningEffort).toBe("high");
        });
    });
});
//# sourceMappingURL=roundtrip.test.js.map