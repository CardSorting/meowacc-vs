/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FileStorage } from "@infrastructure/storage/file-storage";
import { createStorageContext } from "@infrastructure/storage/storage-context";
import { afterEach, describe, expect, it, vi } from "vitest";
describe("FileStorage & StorageContext (hardened)", () => {
    const tempDirs = [];
    function makeTempDir() {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rpc-framework-storage-"));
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
    it("persists values atomically, reloads from disk, and isolates internal cache via deep cloning", async () => {
        const dir = makeTempDir();
        const filePath = path.join(dir, "state.json");
        const store = new FileStorage(filePath);
        const listener = vi.fn();
        const unsubscribe = store.onDidChange(listener);
        const input = { nested: { flag: true } };
        await store.update("cfg", input);
        // Mutating caller input or returned objects MUST NOT mutate stored state
        input.nested.flag = false;
        const read = store.get("cfg");
        read.nested.flag = false;
        const all = store.getAll();
        all.cfg.nested.flag = false;
        expect(store.get("cfg")?.nested.flag).toBe(true);
        expect(listener).toHaveBeenCalledTimes(1);
        unsubscribe();
        await store.update("cfg", undefined);
        expect(listener).toHaveBeenCalledTimes(1);
        const reloaded = new FileStorage(filePath);
        expect(reloaded.get("cfg")).toBeUndefined();
    });
    it("serializes and coalesces 50 concurrent writes with datasync durability and zero temp leaks", async () => {
        const dir = makeTempDir();
        const filePath = path.join(dir, "storm.json");
        const store = new FileStorage(filePath);
        const writes = [];
        for (let i = 1; i <= 50; i++) {
            writes.push(store.update("counter", i));
            writes.push(store.update(`k_${i}`, i));
        }
        await Promise.all(writes);
        await store.flush();
        const files = fs.readdirSync(dir);
        expect(files).toEqual(["storm.json"]);
        const reloaded = new FileStorage(filePath);
        expect(reloaded.get("counter")).toBe(50);
        expect(reloaded.get("k_1")).toBe(1);
        expect(reloaded.get("k_50")).toBe(50);
    });
    it("quarantines corrupted JSON files instead of silently erasing them", async () => {
        const dir = makeTempDir();
        const filePath = path.join(dir, "broken.json");
        fs.writeFileSync(filePath, "{ not valid json !!!", "utf8");
        const store = new FileStorage(filePath);
        expect(store.keys()).toEqual([]);
        const backups = fs.readdirSync(dir).filter((f) => f.startsWith("broken.json.corrupt."));
        expect(backups).toHaveLength(1);
        await store.update("recovered", true);
        expect(new FileStorage(filePath).get("recovered")).toBe(true);
    });
    it("isolates workspace storage by path hash, protects secrets mode, and supports atomic clear/flushAll", async () => {
        const baseDir = makeTempDir();
        const ctxA = createStorageContext({ baseDir, workspacePath: "/tmp/workspace-a" });
        const ctxB = createStorageContext({ baseDir, workspacePath: "/tmp/workspace-b" });
        expect(ctxA.workspaceStoragePath).not.toBe(ctxB.workspaceStoragePath);
        await ctxA.workspaceState.updateBatch({ branch: "main", dirty: true });
        await ctxB.workspaceState.update("branch", "feat");
        await ctxA.secrets.update("token", "super-secret");
        await ctxA.flushAll();
        expect(ctxA.workspaceState.get("branch")).toBe("main");
        expect(ctxB.workspaceState.get("branch")).toBe("feat");
        if (process.platform !== "win32") {
            const secretPath = path.join(ctxA.dataDir, "secrets.json");
            const stat = fs.statSync(secretPath);
            expect(stat.mode & 0o777).toBe(0o600);
        }
        await ctxA.workspaceState.clear();
        expect(ctxA.workspaceState.keys()).toEqual([]);
    });
    it("blocks prototype-polluting keys and prevents unserializable values from poisoning future writes", async () => {
        const dir = makeTempDir();
        const filePath = path.join(dir, "safe.json");
        const store = new FileStorage(filePath);
        // Prototype properties never bleed through get()
        expect(store.get("toString")).toBeUndefined();
        expect(store.get("constructor")).toBeUndefined();
        // Forbidden prototype keys are rejected cleanly
        await expect(store.update("__proto__", { polluted: true })).rejects.toMatchObject({
            name: "RpcError",
            code: "INVALID_ARGUMENT",
        });
        await expect(store.update("constructor", "bad")).rejects.toMatchObject({
            name: "RpcError",
            code: "INVALID_ARGUMENT",
        });
        // Unserializable BigInt rejects BEFORE mutating cache, so subsequent writes still succeed
        await expect(store.update("badBigInt", { n: 1n })).rejects.toMatchObject({
            name: "RpcError",
            code: "INVALID_ARGUMENT",
        });
        await store.update("healthy", "still-works");
        expect(new FileStorage(filePath).get("healthy")).toBe("still-works");
        expect(new FileStorage(filePath).get("badBigInt")).toBeUndefined();
    });
    it("rolls back in-memory cache on disk write failure (ACID) and tightens pre-existing secret permissions", async () => {
        const dir = makeTempDir();
        const filePath = path.join(dir, "acid.json");
        // Pre-create file with overly loose permissions (0o644) and verify FileStorage tightens to 0o600 on load
        fs.writeFileSync(filePath, JSON.stringify({ initial: "ok" }), { mode: 0o644 });
        const store = new FileStorage(filePath, { fileMode: 0o600, renameRetries: 0 });
        expect(store.get("initial")).toBe("ok");
        if (process.platform !== "win32") {
            expect(fs.statSync(filePath).mode & 0o777).toBe(0o600);
        }
        // Simulate disk failure during flush — memory must roll back to `{ initial: "ok" }`
        const openSpy = vi.spyOn(fs.promises, "open").mockRejectedValueOnce(new Error("ENOSPC: disk full"));
        await expect(store.update("unpersisted", "ghost")).rejects.toThrow("ENOSPC");
        openSpy.mockRestore();
        expect(store.get("unpersisted")).toBeUndefined();
        expect(store.get("initial")).toBe("ok");
        // Store remains healthy for subsequent writes
        await store.update("afterRecovery", "saved");
        expect(new FileStorage(filePath).get("afterRecovery")).toBe("saved");
    });
});
//# sourceMappingURL=storage.test.js.map