// [LAYER: CORE]
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { deleteTasksFromStorage, listTaskHistoryFromStorage, persistTaskHistoryItemInStorage, saveTaskMessagesInStorage, selectTaskFromStorage, } from "@core/controller/index";
import { createStorageContext } from "@infrastructure/storage/storage-context";
import { afterEach, describe, expect, it } from "vitest";
function makeMessages(seed, repeat = 1) {
    return [
        {
            ts: 1_700_000_000_000,
            type: "say",
            say: "task",
            text: `Prompt ${seed}: ${"sovereign-chat-payload-".repeat(repeat)}`,
        },
        {
            ts: 1_700_000_001_000,
            type: "say",
            say: "text",
            text: `Response ${seed}: ${"deterministic-code-output-".repeat(repeat)}`,
        },
    ];
}
function makeItem(id, ts, overrides = {}) {
    return {
        id,
        ts,
        task: `Task ${id}`,
        tokensIn: 100,
        tokensOut: 50,
        totalCost: 0.01,
        ...overrides,
    };
}
describe("TaskHistory Legacy Storage Migration (Core Orchestration)", () => {
    const tempDirs = [];
    function makeTempDir() {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meowacc-task-migration-"));
        tempDirs.push(dir);
        return dir;
    }
    afterEach(() => {
        while (tempDirs.length > 0) {
            const dir = tempDirs.pop();
            if (dir) {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        }
    });
    it("transparently migrates legacy globalState.taskHistory and workspaceState.taskMessages:* with single-flight safety", async () => {
        const baseDir = makeTempDir();
        const storage = createStorageContext({ baseDir, workspacePath: "/tmp/legacy-ws" });
        const legacyItem = makeItem("legacy_1", 1_700_000_000_000);
        const legacyMsgs = makeMessages("legacy_1", 25);
        await storage.globalState.update("taskHistory", [legacyItem]);
        await storage.workspaceState.update("taskMessages:legacy_1", legacyMsgs);
        expect(listTaskHistoryFromStorage(storage).map((h) => h.id)).toEqual(["legacy_1"]);
        // Fire concurrent selectTaskFromStorage calls to prove single-flight migration has zero races
        const [selA, selB] = await Promise.all([
            selectTaskFromStorage(storage, null, "legacy_1"),
            selectTaskFromStorage(storage, null, "legacy_1"),
        ]);
        expect(selA?.item.id).toBe("legacy_1");
        expect(selB?.item.id).toBe("legacy_1");
        expect((selA?.item.size ?? 0) > 0).toBe(true);
        expect(selA?.messages).toEqual(legacyMsgs);
        expect(storage.globalState.get("taskHistory")).toBeUndefined();
        expect(storage.workspaceState.get("taskMessages:legacy_1")).toBeUndefined();
        expect(storage.chatHistory.hasMessages("legacy_1")).toBe(true);
        await saveTaskMessagesInStorage(storage, "new_2", makeMessages("new_2", 10));
        await persistTaskHistoryItemInStorage(storage, makeItem("new_2", 1_700_000_005_000));
        expect(storage.workspaceState.get("taskMessages:new_2")).toBeUndefined();
        expect(storage.chatHistory.hasMessages("new_2")).toBe(true);
        await deleteTasksFromStorage(storage, null, ["legacy_1", "new_2"]);
        expect(storage.chatHistory.listHistory()).toEqual([]);
        expect(storage.chatHistory.hasMessages("legacy_1")).toBe(false);
        expect(storage.chatHistory.hasMessages("new_2")).toBe(false);
    });
});
//# sourceMappingURL=taskHistoryMigration.test.js.map