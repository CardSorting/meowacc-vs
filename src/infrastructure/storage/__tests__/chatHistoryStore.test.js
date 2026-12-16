// [LAYER: INFRASTRUCTURE]
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { ChatHistoryStore } from "@infrastructure/storage/chat-history-store";
import { isHcs1Envelope, withCrossProcessLock } from "@infrastructure/storage/storage-coherence";
import { IntrusiveLru } from "@plumbing/lru-cache";
import { afterEach, describe, expect, it, vi } from "vitest";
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
describe("IntrusiveLru (O(1) entry- and byte-bounded arena cache)", () => {
    it("promotes hot entries, evicts LRU tail, and recycles arena slots without unbounded growth", () => {
        const lru = new IntrusiveLru(3, 1024);
        lru.insert("a", 1, 100);
        lru.insert("b", 2, 100);
        lru.insert("c", 3, 100);
        expect(lru.get("a")).toBe(1);
        expect(lru.hits).toBe(1);
        lru.insert("d", 4, 100);
        expect(lru.evictions).toBe(1);
        expect(lru.get("b")).toBeUndefined();
        expect(lru.misses).toBe(1);
        expect(lru.get("a")).toBe(1);
        expect(lru.get("c")).toBe(3);
        expect(lru.get("d")).toBe(4);
        for (let i = 0; i < 500; i++) {
            lru.insert(`k${i % 5}`, i, 200);
        }
        expect(lru.len).toBeLessThanOrEqual(3);
        expect(lru.totalBytes).toBeLessThanOrEqual(600);
        expect(lru.arenaCapacity).toBeLessThanOrEqual(4);
    });
    it("enforces byte budget, exposes peekBytes, and evicts stale keys when oversized entries arrive", () => {
        const lru = new IntrusiveLru(16, 250);
        lru.insert("k1", "a", 100);
        lru.insert("k2", "b", 100);
        expect(lru.totalBytes).toBe(200);
        expect(lru.peekBytes("k2")).toBe(100);
        lru.insert("k3", "c", 100);
        expect(lru.totalBytes).toBe(200);
        expect(lru.evictions).toBe(1);
        expect(lru.peek("k1")).toBeUndefined();
        expect(lru.peek("k2")).toBe("b");
        expect(lru.peek("k3")).toBe("c");
        lru.insert("k2", "oversized", 300);
        expect(lru.peek("k2")).toBeUndefined();
        expect(lru.totalBytes).toBe(100);
    });
});
describe("ChatHistoryStore (Zenith dreambees-alpha storage engine)", () => {
    const tempDirs = [];
    function makeTempDir() {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meowacc-chat-store-"));
        tempDirs.push(dir);
        return dir;
    }
    afterEach(() => {
        vi.restoreAllMocks();
        while (tempDirs.length > 0) {
            const dir = tempDirs.pop();
            if (dir) {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        }
    });
    it("indexes sharded chats lazily by metadata only on open() with zero eager transcript reads", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir, { maxCacheEntries: 4, maxCacheBytes: 4096 });
        for (let i = 1; i <= 8; i++) {
            const id = `task_${i}`;
            const msgs = makeMessages(id, 40);
            const put = await store.putMessages(id, msgs);
            expect(put.compressed).toBe(true);
            expect(put.storedBytes).toBeLessThan(put.rawBytes);
            await store.upsertHistoryItem(makeItem(id, 1000 + i, { size: put.storedBytes }));
        }
        await store.flush();
        // Lock a shard with chmod 0o000 on POSIX to prove open() ONLY calls statSync()
        const lockedShardPath = path.join(store.objectsDir, "task_1.chat");
        if (process.platform !== "win32") {
            fs.chmodSync(lockedShardPath, 0o000);
        }
        const reopened = new ChatHistoryStore(dir, { maxCacheEntries: 3, maxCacheBytes: 2500 });
        if (process.platform !== "win32") {
            fs.chmodSync(lockedShardPath, 0o644);
        }
        const statsAfterOpen = reopened.getStats();
        expect(statsAfterOpen.historyCount).toBe(8);
        expect(statsAfterOpen.objectCount).toBe(8);
        expect(statsAfterOpen.cacheEntries).toBe(0);
        expect(statsAfterOpen.quarantinedFiles).toBe(0);
        expect(statsAfterOpen.totalDiskBytes).toBeGreaterThan(0);
        const listed = reopened.listHistory();
        expect(listed[0]?.id).toBe("task_8");
        expect(listed.every((item) => (item.size ?? 0) > 0)).toBe(true);
        // First read hits disk and populates cache; second read is an O(1) cache hit
        const readFileAsyncSpy = vi.spyOn(fs.promises, "readFile");
        const loaded = await reopened.getMessages("task_8");
        expect(loaded).toHaveLength(2);
        expect(loaded?.[0]?.text).toContain("Prompt task_8");
        expect(readFileAsyncSpy).toHaveBeenCalledTimes(1);
        const cached = await reopened.getMessages("task_8");
        expect(cached).toEqual(loaded);
        expect(readFileAsyncSpy).toHaveBeenCalledTimes(1);
        expect(reopened.getStats().cacheHits).toBe(1);
        expect(reopened.getStats().cacheMisses).toBe(1);
        // Reading multiple chats enforces the bounded RAM cache budget without losing cold shards
        for (let i = 1; i <= 6; i++) {
            const msgs = await reopened.getMessages(`task_${i}`);
            expect(msgs).toHaveLength(2);
        }
        const statsAfterReads = reopened.getStats();
        expect(statsAfterReads.cacheEntries).toBeLessThanOrEqual(3);
        expect(statsAfterReads.cacheBytes).toBeLessThanOrEqual(2500);
        expect(statsAfterReads.cacheEvictions).toBeGreaterThan(0);
    });
    it("writes HCS1 SHA-256 envelopes (including >32KiB async gzip) and stays backwards-compatible with plain JSON shards", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir);
        // Tiny transcript -> HCS1 raw envelope (uncompressed)
        const tinyRes = await store.putMessages("tiny_chat", [{ ts: 1, type: "say", say: "task", text: "hi" }]);
        expect(tinyRes.compressed).toBe(false);
        const tinyDisk = fs.readFileSync(path.join(store.objectsDir, "tiny_chat.chat"));
        expect(isHcs1Envelope(tinyDisk)).toBe(true);
        // Large > 64 KiB transcript -> exercises libuv async gzip + HCS1 envelope
        const bigMsgs = makeMessages("big", 2000);
        const bigRes = await store.putMessages("big_chat", bigMsgs);
        expect(bigRes.rawBytes).toBeGreaterThan(64 * 1024);
        expect(bigRes.compressed).toBe(true);
        expect(bigRes.storedBytes).toBeLessThan(bigRes.rawBytes / 10);
        const bigDisk = fs.readFileSync(path.join(store.objectsDir, "big_chat.chat"));
        expect(isHcs1Envelope(bigDisk)).toBe(true);
        // Legacy plain JSON shard on disk (no HCS1 header) loads transparently
        const plainPath = path.join(store.objectsDir, "plain_legacy.chat");
        const plainMsgs = makeMessages("plain", 2);
        fs.writeFileSync(plainPath, JSON.stringify(plainMsgs), "utf8");
        const reopened = new ChatHistoryStore(dir);
        expect(await reopened.getMessages("plain_legacy")).toEqual(plainMsgs);
        expect(await reopened.getMessages("big_chat")).toEqual(bigMsgs);
        expect(await reopened.getMessages("tiny_chat")).toEqual([{ ts: 1, type: "say", say: "task", text: "hi" }]);
    });
    it("detects single-byte silent bit-rot via HCS1 SHA-256 and automatically self-heals from .chat.bak", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir);
        const v1 = [{ ts: 1, type: "say", say: "task", text: "revision-one" }];
        const v2 = [{ ts: 2, type: "say", say: "task", text: "revision-two" }];
        await store.putMessages("heal_me", v1);
        await store.putMessages("heal_me", v2); // rotates v1 into heal_me.chat.bak via O(1) hard-link
        await store.flush();
        const primaryPath = path.join(store.objectsDir, "heal_me.chat");
        const backupPath = path.join(store.objectsDir, "heal_me.chat.bak");
        expect(fs.existsSync(backupPath)).toBe(true);
        // Flip a single ASCII character inside the raw JSON string (still valid JSON, but invalid SHA-256!)
        const rawBytes = Buffer.from(fs.readFileSync(primaryPath));
        const idx = rawBytes.indexOf(Buffer.from("revision-two"));
        expect(idx).toBeGreaterThan(0);
        rawBytes[idx] = "X".charCodeAt(0);
        fs.writeFileSync(primaryPath, rawBytes);
        const reopened = new ChatHistoryStore(dir);
        const recovered = await reopened.getMessages("heal_me");
        expect(recovered).toEqual(v1);
        expect(reopened.getStats().recoveredFromBackup).toBe(1);
        expect(reopened.getStats().quarantinedFiles).toBe(1);
        // Primary shard on disk was self-healed back to valid v1
        const reopenedAgain = new ChatHistoryStore(dir);
        expect(await reopenedAgain.getMessages("heal_me")).toEqual(v1);
        expect(reopenedAgain.getStats().recoveredFromBackup).toBe(0);
    });
    it("elides redundant disk writes via content-hash deduplication and rolls back RAM cache on ENOSPC failure (ACID)", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir);
        const v1 = makeMessages("acid_v1", 5);
        const first = await store.putMessages("acid_chat", v1);
        expect(first.deduped).toBe(false);
        // Identical write must be elided with ZERO disk open() calls
        const openSpy = vi.spyOn(fs.promises, "open");
        const second = await store.putMessages("acid_chat", v1);
        expect(second.deduped).toBe(true);
        expect(openSpy).not.toHaveBeenCalled();
        expect(store.getStats().dedupedWrites).toBe(1);
        openSpy.mockRestore();
        // Simulate ENOSPC during v2 temp-file write -> RAM cache must roll back to v1!
        const v2 = makeMessages("acid_v2_unpersisted", 5);
        const realOpen = fs.promises.open.bind(fs.promises);
        const failSpy = vi.spyOn(fs.promises, "open").mockImplementation(async (p, flags, mode) => {
            if (String(p).includes(".tmp.")) {
                throw new Error("ENOSPC: no space left on device");
            }
            return realOpen(p, flags, mode);
        });
        await expect(store.putMessages("acid_chat", v2)).rejects.toThrow("ENOSPC");
        failSpy.mockRestore();
        expect(await store.getMessages("acid_chat")).toEqual(v1);
        // Store remains healthy for subsequent writes
        const v3 = makeMessages("acid_v3_recovered", 5);
        await store.putMessages("acid_chat", v3);
        expect(await new ChatHistoryStore(dir).getMessages("acid_chat")).toEqual(v3);
    });
    it("coalesces concurrent cold reads via single-flight deduplication and isolates caller mutations", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir);
        const msgs = makeMessages("sf", 30);
        await store.putMessages("sf_chat", msgs);
        await store.flush();
        const reopened = new ChatHistoryStore(dir);
        const readSpy = vi.spyOn(fs.promises, "readFile");
        // 10 simultaneous cold reads must trigger exactly 1 disk read
        const results = await Promise.all(Array.from({ length: 10 }, () => reopened.getMessages("sf_chat")));
        expect(readSpy).toHaveBeenCalledTimes(1);
        expect(reopened.getStats().singleFlightCoalescedReads).toBe(9);
        // Mutating one returned array must not affect sibling callers or cache
        results[0][0].text = "mutated-by-caller";
        expect(results[1][0].text).toContain("Prompt sf");
        expect((await reopened.getMessages("sf_chat"))?.[0]?.text).toContain("Prompt sf");
    });
    it("maintains full multi-window VS Code coherence across concurrent ChatHistoryStore instances", async () => {
        const dir = makeTempDir();
        const windowA = new ChatHistoryStore(dir, { walCompactionThreshold: 5 });
        const windowB = new ChatHistoryStore(dir, { walCompactionThreshold: 5 });
        await windowA.putMessages("win_a_1", makeMessages("from_A", 5));
        await windowA.upsertHistoryItem(makeItem("win_a_1", 1000));
        await windowB.putMessages("win_b_1", makeMessages("from_B", 5));
        await windowB.upsertHistoryItem(makeItem("win_b_1", 2000));
        await windowB.toggleFavorite("win_a_1", true);
        await windowB.compact();
        // Neither window may clobber the other's history!
        const idsA = windowA.listHistory().map((h) => h.id);
        const idsB = windowB.listHistory().map((h) => h.id);
        expect(idsA).toEqual(["win_b_1", "win_a_1"]);
        expect(idsB).toEqual(["win_b_1", "win_a_1"]);
        expect(windowA.getHistoryItem("win_a_1")?.isFavorited).toBe(true);
        expect((await windowA.getMessages("win_b_1"))?.[0]?.text).toContain("Prompt from_B");
        expect((await windowB.getMessages("win_a_1"))?.[0]?.text).toContain("Prompt from_A");
        expect(windowA.getStats().externalSyncs).toBeGreaterThanOrEqual(1);
    });
    it("streams >64KiB WAL files in bounded chunks, detects CRC32 bit-rot, recovers from .bak & sealed WAL, and enforces low-disk circuit breaker", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir, { walCompactionThreshold: 500, maxHistoryItems: 200 });
        // Write > 64 KiB of WAL records to cross multiple 64 KiB streaming read chunks
        const bigTitle = "x".repeat(1200);
        for (let i = 1; i <= 70; i++) {
            await store.upsertHistoryItem(makeItem(`stream_${i}`, 1000 + i, { task: `${bigTitle}_${i}` }));
        }
        await store.flush();
        expect(fs.statSync(store.walPath).size).toBeGreaterThan(70 * 1024);
        // Corrupt 1 character inside the final WAL line's JSON string (valid JSON syntax, INVALID CRC32!)
        const walText = fs.readFileSync(store.walPath, "utf8");
        const lines = walText.trimEnd().split("\n");
        lines[lines.length - 1] = lines[lines.length - 1].replace("_70", "_99");
        fs.writeFileSync(store.walPath, `${lines.join("\n")}\n`, "utf8");
        const recoveredCrc = new ChatHistoryStore(dir, { walCompactionThreshold: 500, maxHistoryItems: 200 });
        expect(recoveredCrc.getStats().corruptWalRecords).toBe(1);
        expect(recoveredCrc.getStats().truncatedTornTailBytes).toBeGreaterThan(0);
        expect(recoveredCrc.listHistory()).toHaveLength(69);
        expect(recoveredCrc.getHistoryItem("stream_69")).toBeDefined();
        expect(recoveredCrc.getHistoryItem("stream_70")).toBeUndefined();
        // Primary snapshot corruption -> automatic .bak fallback recovery + sealed WAL replay
        await recoveredCrc.compact();
        await recoveredCrc.upsertHistoryItem(makeItem("after_snap", 5000));
        await recoveredCrc.compact();
        await recoveredCrc.upsertHistoryItem(makeItem("post_bak", 6000));
        await recoveredCrc.flush();
        fs.writeFileSync(store.snapshotPath, "{corrupt-primary!!!", "utf8");
        const recoveredBak = new ChatHistoryStore(dir, { walCompactionThreshold: 500, maxHistoryItems: 200 });
        expect(recoveredBak.getStats().quarantinedFiles).toBe(1);
        expect(recoveredBak.getHistoryItem("post_bak")).toBeDefined();
        expect(recoveredBak.getHistoryItem("stream_69")).toBeDefined();
        // Crash mid-compaction leaving committed record in index.wal.sealed.jsonl
        await recoveredBak.compact();
        const nextSeq = recoveredBak.getStats().authoritativeSeq + 1;
        fs.writeFileSync(store.sealedWalPath, `${JSON.stringify({ op: "upsert", seq: nextSeq, ts: 7000, item: makeItem("c_sealed", 7000) })}\n`, "utf8");
        const recoveredSealed = new ChatHistoryStore(dir, { walCompactionThreshold: 500, maxHistoryItems: 200 });
        expect(recoveredSealed.getHistoryItem("c_sealed")?.task).toBe("Task c_sealed");
        // Disk-space preflight circuit breaker skips compaction when free bytes < minFreeDiskBytes
        const lowDiskStore = new ChatHistoryStore(dir, { minFreeDiskBytes: Number.MAX_SAFE_INTEGER });
        const compacted = await lowDiskStore.compact();
        if (typeof fs.promises.statfs === "function") {
            expect(compacted).toBe(false);
            expect(lowDiskStore.getStats().compactionSkippedLowDisk).toBe(1);
        }
    });
    it("enforces PID-liveness cross-process locking (reclaims dead-PID locks, never steals live locks)", async () => {
        const dir = makeTempDir();
        const lockPath = path.join(dir, ".test.lock");
        // Dead-PID lock on same host -> reclaimed cleanly
        fs.writeFileSync(lockPath, `${JSON.stringify({ pid: 999_999, host: os.hostname(), token: "dead-tok", acquiredAt: Date.now() - 5000 })}\n`);
        const oldTime = new Date(Date.now() - 5000);
        fs.utimesSync(lockPath, oldTime, oldTime);
        const ran = await withCrossProcessLock(lockPath, async () => "reclaimed", {
            timeoutMs: 500,
            deadOwnerGraceMs: 100,
        });
        expect(ran).toBe("reclaimed");
        expect(fs.existsSync(lockPath)).toBe(false);
        // Live-PID lock -> must NOT be stolen even if old
        fs.writeFileSync(lockPath, `${JSON.stringify({ pid: process.pid, host: os.hostname(), token: "live-tok", acquiredAt: Date.now() - 60_000 })}\n`);
        await expect(withCrossProcessLock(lockPath, async () => "should-not-run", { timeoutMs: 120, deadOwnerGraceMs: 0 })).rejects.toMatchObject({ name: "RpcError", code: "UNAVAILABLE" });
        fs.unlinkSync(lockPath);
    });
    it("enforces favorite-preserving count AND total-disk-byte caps, rejects unsafe keys, and coalesces concurrent writes", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir, { maxHistoryItems: 4 });
        await expect(store.putMessages("../escape", makeMessages("x"))).rejects.toMatchObject({
            name: "RpcError",
            code: "INVALID_ARGUMENT",
        });
        await expect(store.putMessages("sub/key", makeMessages("x"))).rejects.toMatchObject({
            name: "RpcError",
            code: "INVALID_ARGUMENT",
        });
        await expect(store.putMessages("__proto__", makeMessages("x"))).rejects.toMatchObject({
            name: "RpcError",
            code: "INVALID_ARGUMENT",
        });
        // Count cap with favorite preservation + automatic .chat & .chat.bak cleanup
        for (let i = 1; i <= 6; i++) {
            const id = `chat_${i}`;
            await store.putMessages(id, makeMessages(id, 4));
            await store.putMessages(id, makeMessages(`${id}_rev2`, 4)); // creates .chat.bak too
            await store.upsertHistoryItem(makeItem(id, 100 + i, { isFavorited: i === 1 }));
        }
        await store.flush();
        const remainingIds = store.listHistory().map((h) => h.id);
        expect(remainingIds).toHaveLength(4);
        expect(remainingIds).toContain("chat_1");
        expect(remainingIds).not.toContain("chat_2");
        expect(remainingIds).not.toContain("chat_3");
        expect(fs.existsSync(path.join(store.objectsDir, "chat_2.chat"))).toBe(false);
        expect(fs.existsSync(path.join(store.objectsDir, "chat_2.chat.bak"))).toBe(false);
        // Disk-byte cap eviction (favorite-preserving)
        const byteCapDir = makeTempDir();
        const byteCapStore = new ChatHistoryStore(byteCapDir, { maxHistoryItems: 50, maxTotalDiskBytes: 550 });
        for (let i = 1; i <= 5; i++) {
            const id = `disk_${i}`;
            const put = await byteCapStore.putMessages(id, makeMessages(id, 8));
            await byteCapStore.upsertHistoryItem(makeItem(id, 200 + i, { isFavorited: i === 1, size: put.storedBytes }));
        }
        await byteCapStore.flush();
        const byteCapIds = byteCapStore.listHistory().map((h) => h.id);
        expect(byteCapIds).toContain("disk_1"); // favorited survives
        expect(byteCapIds).toContain("disk_5"); // latest survives
        expect(byteCapIds.length).toBeLessThan(5);
        // Concurrent write storm on one chat coalesces cleanly with zero temp leaks
        const storm = [];
        for (let i = 1; i <= 30; i++) {
            storm.push(store.putMessages("chat_6", makeMessages(`v${i}`, 3)));
        }
        await Promise.all(storm);
        await store.flush();
        const latest = await new ChatHistoryStore(dir, { maxHistoryItems: 4 }).getMessages("chat_6");
        expect(latest?.[0]?.text).toContain("Prompt v30");
        const leftoverTemps = fs.readdirSync(store.objectsDir).filter((f) => f.includes(".tmp."));
        expect(leftoverTemps).toEqual([]);
    });
});
//# sourceMappingURL=chatHistoryStore.test.js.map