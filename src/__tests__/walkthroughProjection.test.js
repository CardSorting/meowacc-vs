// [LAYER: UI]
import { translateActivityToMessage } from "@core/runtime/eventTranslator";
import { applyActivitiesToProjectedRun, boundUtf8Text, computeActivityPreviewDelta, isSafeRelativePath, mergeProjectedRun, normalizeWalkthroughActivity, retainBoundedActivities, WALKTHROUGH_ACTIVITY_LIMIT, WalkthroughProjectionStore, } from "@core/runtime/walkthroughProjection";
import { createTestRpcHarness } from "@testing/harness";
import { afterEach, describe, expect, it, vi } from "vitest";
class SeqMockRuntime {
    snapshotCalls = 0;
    listeners = new Set();
    snapshotPayload = {
        runtime: "heav3ns-micro",
        workspace: "ws",
        session: "sess",
        seq: 10,
        runs: [
            {
                id: "run_1",
                state: "running",
                revision: 2,
                activities: [
                    {
                        activityId: "act-2",
                        sequence: 2,
                        phase: "writing",
                        status: "completed",
                        message: "Recovered edit",
                        timestamp: 2000,
                    },
                ],
            },
        ],
    };
    async start() {
        return { protocol: 1, runtime: "heav3ns-micro", workspace: "ws", session: "sess", path: "/ws" };
    }
    isRunning() {
        return true;
    }
    async request(method) {
        if (method === "snapshot") {
            this.snapshotCalls += 1;
            return this.snapshotPayload;
        }
        return {};
    }
    onEvent(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    emit(ev) {
        for (const l of this.listeners)
            l(ev);
    }
    getInfo() {
        return { binaryPath: "/bin/mock", workspacePath: "/ws", capabilities: [] };
    }
    getHealth() {
        return { running: true, binaryPath: "/bin/mock", workspacePath: "/ws", uptimeMs: 100, crashCount: 0, restartEpoch: 0, stderrTail: [], capabilities: [] };
    }
    async dispose() {
        this.listeners.clear();
    }
}
describe("Deterministic WalkthroughProjection & Streaming Code Updates", () => {
    let harness;
    afterEach(async () => {
        if (harness) {
            await harness.dispose();
            harness = undefined;
        }
    });
    it("bounds UTF-8 strings safely and validates relative paths", () => {
        const emoji = "🚀".repeat(10); // 40 UTF-8 bytes
        const bounded = boundUtf8Text(emoji, 15);
        expect(Buffer.byteLength(bounded, "utf8")).toBeLessThanOrEqual(15);
        expect(bounded.endsWith("…")).toBe(true);
        expect(isSafeRelativePath("src/core/engine.rs")).toBe(true);
        expect(isSafeRelativePath("/etc/passwd")).toBe(false);
        expect(isSafeRelativePath("../secret.txt")).toBe(false);
        expect(isSafeRelativePath("src\\windows\\path.ts")).toBe(false);
        expect(isSafeRelativePath("https://example.com/a")).toBe(false);
    });
    it("enforces monotonic sequence gating, revision ordering, terminal freeze, and preserved startedSequence", () => {
        const store = new WalkthroughProjectionStore();
        expect(store.gateEventSeq(1)).toBe("accept");
        expect(store.gateEventSeq(1)).toBe("drop_stale");
        expect(store.gateEventSeq(0)).toBe("accept"); // unsequenced local event
        expect(store.gateEventSeq(2)).toBe("accept");
        expect(store.gateEventSeq(5)).toBe("gap_resync");
        expect(store.gateEventSeq(4)).toBe("drop_stale");
        const run = store.applyRun({ id: "run_1", state: "running", revision: 2, activities: [] });
        const step1 = applyActivitiesToProjectedRun(run, [
            { activityId: "a1", sequence: 1, phase: "writing", status: "started", message: "Drafting code", timestamp: 1000 },
        ]);
        expect(step1.changed).toBe(true);
        expect(step1.run.activities[0].startedSequence).toBe(1);
        // Out-of-order / duplicate sequence is rejected
        const stale = applyActivitiesToProjectedRun(step1.run, [
            { activityId: "a1", sequence: 1, phase: "writing", status: "completed", message: "Stale", timestamp: 1001 },
        ]);
        expect(stale.changed).toBe(false);
        // Newer update to same activityId preserves startedSequence = 1
        const step2 = applyActivitiesToProjectedRun(step1.run, [
            { activityId: "a1", sequence: 3, phase: "writing", status: "completed", message: "Drafting code", timestamp: 1002 },
        ]);
        expect(step2.changed).toBe(true);
        expect(step2.run.activities[0].startedSequence).toBe(1);
        expect(step2.run.activities[0].sequence).toBe(3);
        // Older revision merge is rejected; terminal run cannot be reopened or mutated
        const terminal = mergeProjectedRun(step2.run, { id: "run_1", state: "completed", revision: 3, activities: [] });
        expect(terminal.state).toBe("completed");
        expect(mergeProjectedRun(terminal, { id: "run_1", state: "running", revision: 2, activities: [] }).state).toBe("completed");
        expect(mergeProjectedRun(terminal, { id: "run_1", state: "running", revision: 4, activities: [] }).state).toBe("completed");
        const frozen = applyActivitiesToProjectedRun(terminal, [
            { activityId: "a2", sequence: 10, phase: "writing", status: "started", message: "Late", timestamp: 2000 },
        ]);
        expect(frozen.changed).toBe(false);
    });
    it("enforces 120-activity and 256 KiB retention caps and computes incremental deltas", () => {
        const many = Array.from({ length: 150 }, (_, idx) => normalizeWalkthroughActivity({
            activityId: `act-${idx + 1}`,
            sequence: idx + 1,
            phase: "inspecting",
            status: "completed",
            message: `Read file ${idx + 1}`,
            timestamp: 1000 + idx,
        }));
        const retained = retainBoundedActivities(many);
        expect(retained).toHaveLength(WALKTHROUGH_ACTIVITY_LIMIT);
        expect(retained[0].activityId).toBe("act-31");
        expect(retained[retained.length - 1].activityId).toBe("act-150");
        const prev = new Map();
        const fullDelta = computeActivityPreviewDelta(retained.slice(0, 2), prev, true);
        expect(fullDelta.mode).toBe("full");
        expect(fullDelta.added).toHaveLength(2);
        const nextSlice = [
            { ...retained[0], sequence: 999, detail: "updated" },
            retained[2],
        ];
        const incDelta = computeActivityPreviewDelta(nextSlice, prev, false);
        expect(incDelta.mode).toBe("delta");
        expect(incDelta.changed.map((a) => a.activityId)).toEqual(["act-31"]);
        expect(incDelta.added.map((a) => a.activityId)).toEqual(["act-33"]);
        expect(incDelta.removed).toEqual(["act-32"]);
    });
    it("translates llm-stream-diff with phase=responding into a live streaming diff tool card", () => {
        const msg = translateActivityToMessage({
            activityId: "llm-stream-diff",
            sequence: 7,
            phase: "responding",
            status: "in_progress",
            message: "Streaming diff · src/app.ts",
            detail: "Live edit in progress for src/app.ts",
            timestamp: 5000,
            metadata: {
                source: "provider",
                scope: "turn",
                itemType: "tool",
                files: ["src/app.ts"],
                linesAdded: 2,
                linesRemoved: 1,
            },
            preview: {
                kind: "diff",
                text: "--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1 +1,2 @@\n-const a = 1\n+const a = 2\n+const b = 3",
            },
        });
        expect(msg.say).toBe("tool");
        expect(msg.partial).toBe(true);
        expect(JSON.parse(msg.text ?? "{}")).toMatchObject({
            tool: "editedExistingFile",
            path: "src/app.ts",
            previewKind: "diff",
            isDraftStream: true,
            linesAdded: 2,
            linesRemoved: 1,
            activityId: "llm-stream-diff",
            sequence: 7,
        });
    });
    it("triggers automatic snapshot reconciliation on sequence gaps and handles activity.batch in Controller", async () => {
        const mockRt = new SeqMockRuntime();
        harness = createTestRpcHarness({ runtime: mockRt });
        mockRt.emit({
            type: "run.state",
            seq: 1,
            payload: { id: "run_1", state: "running", revision: 1, activities: [] },
        });
        mockRt.emit({
            type: "activity.batch",
            seq: 2,
            run: "run_1",
            payload: {
                activities: [
                    { activityId: "b1", sequence: 1, phase: "inspecting", status: "completed", message: "Read A", timestamp: 100 },
                    { activityId: "b2", sequence: 2, phase: "writing", status: "in_progress", message: "Edit B", timestamp: 101 },
                ],
            },
        });
        // Emit a stale duplicate seq=2 -> must be ignored
        mockRt.emit({
            type: "activity",
            seq: 2,
            run: "run_1",
            payload: { activityId: "stale", sequence: 99, phase: "writing", status: "completed", message: "Stale", timestamp: 102 },
        });
        // Emit a sequence gap (seq=6 after seq=2) -> must trigger snapshot reconciliation
        mockRt.emit({
            type: "activity",
            seq: 6,
            run: "run_1",
            payload: { activityId: "b3", sequence: 3, phase: "verifying", status: "completed", message: "Verify", timestamp: 103 },
        });
        await vi.waitFor(() => {
            expect(mockRt.snapshotCalls).toBeGreaterThanOrEqual(1);
            const state = harness.controller.walkthroughProjection.getState();
            expect(state.lastSeq).toBe(10);
            const ids = state.runs[0]?.activities.map((a) => a.activityId) ?? [];
            expect(ids).toContain("b1");
            expect(ids).toContain("b2");
            expect(ids).toContain("b3");
            expect(ids).not.toContain("stale");
        });
    });
});
//# sourceMappingURL=walkthroughProjection.test.js.map