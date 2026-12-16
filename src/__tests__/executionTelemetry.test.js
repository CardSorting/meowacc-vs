// [LAYER: UI]
import { completeOnboarding, getExecutionTelemetry, getOnboardingStatus, setTelemetryOptIn, signInMeowAcc, } from "@core/controller/runtime/index";
import { formatCompactTimingSummary, formatDetailedTimingSummary, formatDurationMs, projectExecutionTelemetry, } from "@core/runtime/executionTelemetry";
import { ExecutionTelemetryTracker } from "@core/runtime/executionTelemetryTracker";
import { RuntimeServiceClient } from "@generated/client/rpc-client";
import { BooleanRequest, EmptyRequest } from "@shared/proto/dietcode/common";
import { MeowAccSignInRequest, OnboardingCompleteRequest } from "@shared/proto/dietcode/runtime";
import { createTestRpcHarness } from "@testing/harness";
import { afterEach, describe, expect, it } from "vitest";
class MockTelemetryRuntime {
    calls = [];
    listeners = new Set();
    running = true;
    async start() {
        return { protocol: 1, runtime: "heav3ns-micro", workspace: "/tmp/ws", session: "s1", path: "/tmp/ws" };
    }
    isRunning() {
        return this.running;
    }
    async request(method, params = {}) {
        this.calls.push({ method, params });
        if (method === "meowaccStatus") {
            return {
                authenticated: true,
                legalAccepted: true,
                telemetryOptIn: true,
                planTier: "studio",
                orgName: "Sovereign Labs",
                monthlyBudgetCapUsd: 200,
                currentMonthSpendUsd: 24.5,
            };
        }
        if (method === "meowaccSignIn") {
            return {
                authenticated: true,
                accountId: "acc_99",
                displayName: "Pilot",
                seatHandle: "pilot@meowacc.dev",
                planTier: "pro",
                legalAccepted: Boolean(params.acceptTerms && params.acceptPrivacy),
                telemetryOptIn: Boolean(params.acceptTelemetry),
            };
        }
        if (method === "meowaccCreditWatch") {
            return { standing: "healthy", remainingUsd: 175.5 };
        }
        if (method === "meowaccHarnessTrends") {
            return { passRate: 0.98, window: "7d" };
        }
        if (method === "providers.list") {
            return { providers: [{ id: "anthropic" }, { id: "ollama" }] };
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
        return { binaryPath: "mock", workspacePath: "/tmp/ws", capabilities: ["native"] };
    }
    getHealth() {
        return {
            running: this.running,
            binaryPath: "mock",
            workspacePath: "/tmp/ws",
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
describe("Execution Telemetry Engine", () => {
    it("formats durations and compact/detailed timing summaries truthfully", () => {
        expect(formatDurationMs(-5)).toBe("—");
        expect(formatDurationMs(420)).toBe("420ms");
        expect(formatDurationMs(2350)).toBe("2.4s");
        expect(formatDurationMs(125_000)).toBe("2m 5s");
        expect(formatDurationMs(3_720_000)).toBe("1h 2m");
        const compact = formatCompactTimingSummary({
            totalElapsedMs: 12_000,
            queueMs: 500,
            externalWaitMs: 6_000,
            toolExecMs: 1_500,
            approvalWaitMs: 1_000,
            timeSinceMeaningfulActivityMs: 20_000,
        }, "running");
        expect(compact).toContain("Elapsed 12.0s");
        expect(compact).toContain("Queued 500ms");
        expect(compact).toContain("Provider wait 6.0s");
        expect(compact).toContain("Tools 1.5s");
        expect(compact).toContain("Review wait 1.0s");
        expect(compact).toContain("Quiet 20.0s");
        expect(formatDetailedTimingSummary({})).toBe("No timing recorded yet.");
    });
    it("normalizes Unix-second timestamps, clamps implausible durations, and classifies all phases", () => {
        const nowMs = 1_700_000_100_000;
        const verifying = projectExecutionTelemetry({
            workspaceId: "ws1",
            workspaceName: "Demo",
            connected: true,
            nowMs,
            runs: [
                {
                    id: "r1",
                    state: "running",
                    text: "Verify auth module",
                    submittedAt: 1_700_000_000, // 10-digit seconds -> normalized to ms
                    dispatchedAt: 1_700_000_002,
                    activities: [
                        {
                            activityId: "a1",
                            sequence: 1,
                            phase: "verifying",
                            status: "running",
                            message: "Running spider_check",
                            timestamp: 1_700_000_070,
                            elapsedMs: 1200,
                            metadata: { operation: "verify", itemType: "spider_check" },
                        },
                    ],
                },
            ],
        });
        expect(verifying.lifecyclePhase).toBe("verifying");
        expect(verifying.activityKind).toBe("testing");
        expect(verifying.timing.queueMs).toBe(2000);
        expect(verifying.timing.toolExecMs).toBe(1200);
        expect(verifying.timing.timeSinceMeaningfulActivityMs).toBe(30_000);
        expect(verifying.narrativeSummary).toContain("quiet for 30s");
        expect(verifying.isLiveWork).toBe(true);
        expect(verifying.isStalled).toBe(false);
        const stalled = projectExecutionTelemetry({
            workspaceId: "ws1",
            workspaceName: "Demo",
            connected: true,
            nowMs: 1_700_000_130_000,
            runs: [
                {
                    id: "r1",
                    state: "running",
                    dispatchedAt: 1_700_000_000_000,
                    lastMeaningfulActivityAt: 1_700_000_060_000,
                },
            ],
        });
        expect(stalled.isStalled).toBe(true);
        expect(stalled.stallWarning).toContain("70s");
        const disconnected = projectExecutionTelemetry({
            workspaceId: "ws1",
            workspaceName: "Demo",
            connected: false,
            nowMs,
            runs: [{ id: "r2", state: "running", text: "Active work" }],
        });
        expect(disconnected.lifecyclePhase).toBe("disconnected");
        expect(disconnected.isUncertain).toBe(true);
        expect(disconnected.requiresUserAttention).toBe(true);
        const approval = projectExecutionTelemetry({
            workspaceId: "ws1",
            workspaceName: "Demo",
            connected: true,
            hasApprovalRequest: true,
            nowMs,
            runs: [{ id: "r3", state: "awaiting_approval", approval: { tool: "run_command", reason: "Needs check" } }],
        });
        expect(approval.lifecyclePhase).toBe("awaiting_input");
        expect(approval.requiresUserAttention).toBe(true);
    });
    it("tracks live runtime events in ExecutionTelemetryTracker", () => {
        const tracker = new ExecutionTelemetryTracker();
        tracker.setWorkspace("/tmp/app", "app");
        tracker.setConnected(true);
        tracker.ingestRun({ id: "run-1", state: "queued", createdAt: 1000 });
        expect(tracker.getSnapshot(1500).lifecyclePhase).toBe("queued");
        tracker.ingestRun({ id: "run-1", state: "running", dispatchedAt: 1500 });
        tracker.ingestActivity("run-1", {
            activityId: "act-1",
            sequence: 1,
            phase: "writing",
            status: "running",
            message: "Editing file",
            timestamp: 2000,
            metadata: { operation: "write", files: ["src/a.ts"] },
        });
        const running = tracker.getSnapshot(2500);
        expect(running.lifecyclePhase).toBe("running");
        expect(running.activityKind).toBe("implementing");
        tracker.ingestRun({ id: "run-1", state: "completed", finishedAt: 3000 });
        expect(tracker.getSnapshot(3000).lifecyclePhase).toBe("completed");
    });
});
describe("Onboarding & Telemetry Consent Controller Sync", () => {
    let harness;
    afterEach(async () => {
        if (harness) {
            await harness.dispose();
            harness = undefined;
        }
    });
    it("completes onboarding with zero-key local provider and syncs telemetryOptIn + legalAccepted", async () => {
        const rt = new MockTelemetryRuntime();
        harness = createTestRpcHarness({ runtime: rt });
        const { controller } = harness;
        const { storage } = controller;
        const events = [];
        const unsub = RuntimeServiceClient.subscribeToRuntimeEvents(EmptyRequest.create({}), {
            onResponse: (ev) => events.push({ eventType: ev.eventType, payloadJson: ev.payloadJson }),
        });
        await new Promise((r) => setTimeout(r, 10));
        const completeRes = await completeOnboarding(controller, OnboardingCompleteRequest.create({
            provider: "ollama",
            model: "qwen2.5-coder:32b",
            baseUrl: "http://127.0.0.1:11434",
            posture: "auto_review",
            acceptTerms: true,
            acceptPrivacy: true,
            acceptTelemetry: true,
            skipped: false,
        }));
        expect(completeRes.ok).toBe(true);
        expect(storage.globalState.get("welcomeViewCompleted")).toBe(true);
        expect(storage.globalState.get("telemetryOptIn")).toBe(true);
        expect(storage.globalState.get("legalAccepted")).toBe(true);
        expect(controller.getActivePosture()).toBe("auto_review");
        const statusRes = await getOnboardingStatus(controller, EmptyRequest.create({}));
        const statusJson = JSON.parse(statusRes.json);
        expect(statusJson.providerReadiness.localZeroKey).toBe(true);
        expect(statusJson.providerReadiness.ready).toBe(true);
        expect(statusJson.telemetryOptIn).toBe(true);
        const optOutRes = await setTelemetryOptIn(controller, BooleanRequest.create({ value: false }));
        expect(JSON.parse(optOutRes.json).telemetryOptIn).toBe(false);
        expect(events.some((e) => e.eventType === "onboarding.completed")).toBe(true);
        expect(events.some((e) => e.eventType === "telemetry.updated")).toBe(true);
        unsub();
    });
    it("forwards consent flags on signInMeowAcc and returns FinOps + harness trends in getExecutionTelemetry", async () => {
        const rt = new MockTelemetryRuntime();
        harness = createTestRpcHarness({ runtime: rt });
        const { controller } = harness;
        const { storage } = controller;
        const signInRes = await signInMeowAcc(controller, MeowAccSignInRequest.create({
            mode: "login",
            email: "pilot@meowacc.dev",
            password: "super-secret-password",
            acceptTerms: true,
            acceptPrivacy: true,
            acceptTelemetry: true,
        }));
        expect(signInRes.ok).toBe(true);
        const call = rt.calls.find((c) => c.method === "meowaccSignIn");
        expect(call?.params.acceptTelemetry).toBe(true);
        expect(call?.params.acceptTerms).toBe(true);
        expect(storage.globalState.get("meowaccAuthenticated")).toBe(true);
        const telRes = await getExecutionTelemetry(controller, EmptyRequest.create({}));
        const telJson = JSON.parse(telRes.json);
        expect(telJson.snapshot.connected).toBe(true);
        expect(telJson.creditWatch.standing).toBe("healthy");
        expect(telJson.harnessTrends.passRate).toBe(0.98);
        expect(telJson.sessionMetrics.turns).toBe(0);
    });
});
//# sourceMappingURL=executionTelemetry.test.js.map