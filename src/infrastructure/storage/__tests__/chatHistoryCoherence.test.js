// [LAYER: INFRASTRUCTURE]
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { ChatHistoryStore } from "@infrastructure/storage/chat-history-store";
import { isHcs1Envelope, withCrossProcessLock } from "@infrastructure/storage/storage-coherence";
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
describe("ChatHistoryStore Coherence, Doctor & ABA Safety", () => {
    const tempDirs = [];
    function makeTempDir() {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meowacc-chat-coherence-"));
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
    it("audits and self-heals orphans, stale temps, and bit-rotted shards via doctor({ repair })", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir);
        const v1 = makeMessages("doc_v1", 5);
        const v2 = makeMessages("doc_v2", 5);
        await store.putMessages("doc_chat", v1);
        await store.putMessages("doc_chat", v2); // creates doc_chat.chat.bak with v1
        await store.upsertHistoryItem(makeItem("doc_chat", 1000));
        await store.flush();
        // Plant: (1) orphan shard + backup, (2) corrupt primary shard, (3) stale temp file
        const orphanPath = path.join(store.objectsDir, "ghost_orphan.chat");
        const orphanBakPath = path.join(store.objectsDir, "ghost_orphan.chat.bak");
        fs.writeFileSync(orphanPath, "orphan-payload");
        fs.writeFileSync(orphanBakPath, "orphan-backup");
        const primaryPath = path.join(store.objectsDir, "doc_chat.chat");
        fs.writeFileSync(primaryPath, Buffer.from("HCS1corrupt-bytes-that-fail-sha256-verification!!"));
        const staleTmp = path.join(store.objectsDir, ".doc_chat.chat.tmp.9999.1.abcd");
        fs.writeFileSync(staleTmp, "stale-tmp");
        const oldTime = new Date(Date.now() - 120_000);
        fs.utimesSync(staleTmp, oldTime, oldTime);
        // Dry-run doctor reports issues without mutating disk
        const dryReport = await store.doctor({ repair: false });
        expect(dryReport.healthy).toBe(false);
        expect(dryReport.corruptShards).toEqual(["doc_chat"]);
        expect(dryReport.orphanShardFiles).toHaveLength(2);
        expect(fs.existsSync(orphanPath)).toBe(true);
        // Repairing doctor sweeps orphans & stale temps and heals doc_chat from .chat.bak
        const repairReport = await store.doctor({ repair: true });
        expect(repairReport.healthy).toBe(true);
        expect(repairReport.healedFromBackup).toEqual(["doc_chat"]);
        expect(repairReport.staleTempFilesCleaned).toBe(1);
        expect(repairReport.reclaimedBytes).toBeGreaterThan(0);
        expect(fs.existsSync(orphanPath)).toBe(false);
        expect(fs.existsSync(orphanBakPath)).toBe(false);
        expect(fs.existsSync(staleTmp)).toBe(false);
        // Follow-up dry-run doctor is 100% healthy and recovered transcript is readable
        const finalReport = await store.doctor({ repair: false });
        expect(finalReport.healthy).toBe(true);
        expect(await store.getMessages("doc_chat")).toEqual(v1);
    });
    it("never truncates another live window's in-flight WAL write during lock-free sync or startup", async () => {
        const dir = makeTempDir();
        const windowA = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        const windowB = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        await windowA.upsertHistoryItem(makeItem("live_1", 1000));
        await windowA.flush();
        // Simulate Window A actively holding `.index.lock` mid-append (partial line without newline yet)
        fs.writeFileSync(windowA.lockPath, `${JSON.stringify({ pid: process.pid, host: os.hostname(), token: "active-win-a", acquiredAt: Date.now() })}\n`);
        const fullSecondLine = `${JSON.stringify({ op: "upsert", seq: 2, ts: 2000, item: makeItem("live_2", 2000) })}\n`;
        const halfIdx = Math.floor(fullSecondLine.length / 2);
        fs.appendFileSync(windowA.walPath, fullSecondLine.slice(0, halfIdx), "utf8");
        const sizeMidWrite = fs.statSync(windowA.walPath).size;
        // Lock-free read in Window B AND fresh startup open must NOT truncate the in-flight tail
        expect(windowB.listHistory().map((h) => h.id)).toEqual(["live_1"]);
        expect(fs.statSync(windowA.walPath).size).toBe(sizeMidWrite);
        expect(windowB.getStats().truncatedTornTailBytes).toBe(0);
        const freshWhileLocked = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        expect(freshWhileLocked.listHistory().map((h) => h.id)).toEqual(["live_1"]);
        expect(fs.statSync(windowA.walPath).size).toBe(sizeMidWrite);
        expect(freshWhileLocked.getStats().truncatedTornTailBytes).toBe(0);
        // Finish the append and release the lock -> Window B seamlessly sees live_2 with zero loss
        fs.appendFileSync(windowA.walPath, fullSecondLine.slice(halfIdx), "utf8");
        fs.unlinkSync(windowA.lockPath);
        expect(windowB.listHistory().map((h) => h.id)).toEqual(["live_2", "live_1"]);
    });
    it("detects single-byte silent bit-rot inside HCS1 index.snapshot.json (both raw and gzip) and recovers via .bak", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        // 1. Compact once with 1 short item (<= 256 B -> HCS1-raw), then update & compact so .bak holds v1
        await store.upsertHistoryItem(makeItem("s1", 1000, { task: "v1-ok" }));
        await store.compact();
        await store.upsertHistoryItem(makeItem("s1", 1001, { task: "v2-ok" }));
        await store.compact();
        const rawSnap = Buffer.from(fs.readFileSync(store.snapshotPath));
        expect(isHcs1Envelope(rawSnap)).toBe(true);
        expect(rawSnap[4]).toBe(0); // ENCODING_RAW
        const idx = rawSnap.indexOf(Buffer.from("v2-ok"));
        expect(idx).toBeGreaterThan(0);
        // Flip 1 ASCII char inside valid JSON string -> JSON.parse would pass, HCS1 SHA-256 MUST reject!
        rawSnap[idx] = "Z".charCodeAt(0);
        fs.writeFileSync(store.snapshotPath, rawSnap);
        const recoveredRaw = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        expect(recoveredRaw.getStats().quarantinedFiles).toBe(1);
        expect(recoveredRaw.getHistoryItem("s1")?.task).toBe("v1-ok");
        // 2. Also verify HCS1-gzip snapshot (> 256 B) bit-rot recovery via .bak
        await recoveredRaw.upsertHistoryItem(makeItem("s2", 2000, { task: "long-title-".repeat(20) }));
        await recoveredRaw.compact();
        await recoveredRaw.upsertHistoryItem(makeItem("s3", 3000, { task: "another-title-".repeat(20) }));
        await recoveredRaw.compact();
        const gzSnap = Buffer.from(fs.readFileSync(store.snapshotPath));
        expect(isHcs1Envelope(gzSnap)).toBe(true);
        expect(gzSnap[4]).toBe(1); // ENCODING_GZIP
        // Flip 1 bit in the stored SHA-256 digest header (byte 10)
        gzSnap[10] = gzSnap[10] ^ 0x01;
        fs.writeFileSync(store.snapshotPath, gzSnap);
        const recoveredGz = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        expect(recoveredGz.getStats().quarantinedFiles).toBe(1);
        expect(recoveredGz.getHistoryItem("s2")).toBeDefined();
        expect(recoveredGz.getHistoryItem("s1")).toBeDefined();
    });
    it("selectively invalidates ONLY externally modified shards across windows without thrashing untouched LRU entries", async () => {
        const dir = makeTempDir();
        const windowA = new ChatHistoryStore(dir);
        const windowB = new ChatHistoryStore(dir);
        await windowA.putMessages("chat_A", [{ ts: 1, type: "say", say: "task", text: "alpha-001" }]);
        await windowA.putMessages("chat_B", [{ ts: 2, type: "say", say: "task", text: "bravo-001" }]);
        await windowA.upsertHistoryItem(makeItem("chat_A", 1000));
        await windowA.upsertHistoryItem(makeItem("chat_B", 2000));
        // Warm BOTH chat_A and chat_B in Window B's LRU RAM cache
        expect((await windowB.getMessages("chat_A"))?.[0]?.text).toBe("alpha-001");
        expect((await windowB.getMessages("chat_B"))?.[0]?.text).toBe("bravo-001");
        // Window A overwrites chat_A with exact same byte length (WAL size unchanged, objects/ updated)
        await windowA.putMessages("chat_A", [{ ts: 1, type: "say", say: "task", text: "alpha-999" }]);
        const readSpy = vi.spyOn(fs.promises, "readFile");
        // Untouched chat_B MUST remain a 100% RAM cache hit (ZERO disk reads!)
        expect((await windowB.getMessages("chat_B"))?.[0]?.text).toBe("bravo-001");
        expect(readSpy).toHaveBeenCalledTimes(0);
        // Modified chat_A MUST be selectively invalidated and reloaded with fresh bytes (1 disk read)
        expect((await windowB.getMessages("chat_A"))?.[0]?.text).toBe("alpha-999");
        expect(readSpy).toHaveBeenCalledTimes(1);
    });
    it("enforces TOCTOU-free dead-PID lock reclamation and strict mutual exclusion across 8 concurrent contenders", async () => {
        const dir = makeTempDir();
        const lockPath = path.join(dir, ".concurrent.lock");
        // Plant dead-PID lock so all 8 contenders race to reclaim it simultaneously
        fs.writeFileSync(lockPath, `${JSON.stringify({ pid: 999_999, host: os.hostname(), token: "dead-race", acquiredAt: Date.now() - 5000 })}\n`);
        const oldTime = new Date(Date.now() - 5000);
        fs.utimesSync(lockPath, oldTime, oldTime);
        let active = 0;
        let maxConcurrent = 0;
        let completed = 0;
        await Promise.all(Array.from({ length: 8 }, () => withCrossProcessLock(lockPath, async () => {
            active += 1;
            maxConcurrent = Math.max(maxConcurrent, active);
            await new Promise((resolve) => setTimeout(resolve, 10));
            completed += 1;
            active -= 1;
        }, { timeoutMs: 5000, deadOwnerGraceMs: 50 })));
        expect(maxConcurrent).toBe(1);
        expect(completed).toBe(8);
        expect(fs.readdirSync(dir)).toEqual([]);
    });
    it("resurrects chat history from verified .chat shards when snapshot, .bak, and WAL are completely wiped", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir);
        const m1 = [{ ts: 1_700_000_001_000, type: "say", say: "task", text: "Build sovereign router" }];
        const m2 = [{ ts: 1_700_000_002_000, type: "say", say: "task", text: "Harden WAL replay" }];
        const m3 = [{ ts: 1_700_000_003_000, type: "say", say: "task", text: "Verify zero data loss" }];
        await store.putMessages("res_1", m1);
        await store.putMessages("res_2", m2);
        await store.putMessages("res_3", m3);
        await store.upsertHistoryItem(makeItem("res_1", m1[0].ts, { task: m1[0].text }));
        await store.upsertHistoryItem(makeItem("res_2", m2[0].ts, { task: m2[0].text }));
        await store.upsertHistoryItem(makeItem("res_3", m3[0].ts, { task: m3[0].text }));
        await store.compact();
        await store.flush();
        // Simulate catastrophic index wipe (snapshot, .bak, and WAL all gone; only objects/*.chat survive)
        for (const p of [store.snapshotPath, store.snapshotBackupPath, store.walPath, store.sealedWalPath]) {
            if (fs.existsSync(p)) {
                fs.unlinkSync(p);
            }
        }
        const wiped = new ChatHistoryStore(dir);
        expect(wiped.listHistory()).toEqual([]);
        // Doctor in repair mode MUST resurrect all 3 chats instead of deleting them!
        const report = await wiped.doctor({ repair: true });
        expect(report.healthy).toBe(true);
        expect(report.resurrectedChats).toEqual(["res_1", "res_2", "res_3"]);
        // Ordered newest-first with recovered prompt titles and intact transcripts
        const recoveredHistory = wiped.listHistory();
        expect(recoveredHistory.map((h) => h.id)).toEqual(["res_3", "res_2", "res_1"]);
        expect(recoveredHistory[0]?.task).toBe("Verify zero data loss");
        expect(await wiped.getMessages("res_1")).toEqual(m1);
        expect(await wiped.getMessages("res_2")).toEqual(m2);
        expect(await wiped.getMessages("res_3")).toEqual(m3);
    });
    it("repairs unterminated trailing WAL lines so subsequent appends never glue two JSONL records together", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        await store.upsertHistoryItem(makeItem("nl_1", 1000));
        await store.flush();
        // Strip the trailing '\n' from index.wal.jsonl to simulate power loss right before newline
        const raw = fs.readFileSync(store.walPath, "utf8").replace(/\n+$/, "");
        fs.writeFileSync(store.walPath, raw, "utf8");
        // Reopen (repairs trailing newline) and append a second item
        const reopened = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        expect(reopened.listHistory().map((h) => h.id)).toEqual(["nl_1"]);
        await reopened.upsertHistoryItem(makeItem("nl_2", 2000));
        await reopened.flush();
        // Reopen again -> BOTH nl_1 and nl_2 must decode cleanly with zero glued-line corruption
        const verified = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        expect(verified.getStats().corruptWalRecords).toBe(0);
        expect(verified.listHistory().map((h) => h.id)).toEqual(["nl_2", "nl_1"]);
    });
    it("reclaims corrupt partial-JSON lockfiles after grace period instead of deadlocking permanently", async () => {
        const dir = makeTempDir();
        const lockPath = path.join(dir, ".corrupt.lock");
        fs.writeFileSync(lockPath, '{"pid":12345,"broken', "utf8");
        const oldTime = new Date(Date.now() - 5000);
        fs.utimesSync(lockPath, oldTime, oldTime);
        const res = await withCrossProcessLock(lockPath, async () => "recovered-from-corrupt-lock", {
            timeoutMs: 500,
            deadOwnerGraceMs: 100,
        });
        expect(res).toBe("recovered-from-corrupt-lock");
        expect(fs.existsSync(lockPath)).toBe(false);
    });
    it("prevents stale in-flight cold reads from poisoning cache or resurrecting deleted chats (ABA-safe)", async () => {
        const dir = makeTempDir();
        const seed = new ChatHistoryStore(dir);
        const v1 = [{ ts: 1, type: "say", say: "task", text: "stale-v1" }];
        const v2 = [{ ts: 2, type: "say", say: "task", text: "fresh-v2" }];
        await seed.putMessages("aba_write", v1);
        await seed.putMessages("aba_delete", v1);
        await seed.upsertHistoryItem(makeItem("aba_write", 1000));
        await seed.upsertHistoryItem(makeItem("aba_delete", 2000));
        await seed.flush();
        const store = new ChatHistoryStore(dir);
        const realReadFile = fs.promises.readFile.bind(fs.promises);
        // 1. Pause cold read of aba_write, overwrite with v2 while paused, then release stale v1 read
        let releaseWriteRead;
        const writeGate = new Promise((resolve) => {
            releaseWriteRead = resolve;
        });
        let writeReadStarted;
        const writeStartedPromise = new Promise((resolve) => {
            writeReadStarted = resolve;
        });
        const spy = vi.spyOn(fs.promises, "readFile").mockImplementation(async (p, opts) => {
            if (String(p).endsWith("aba_write.chat")) {
                const bytes = await realReadFile(p, opts);
                writeReadStarted();
                await writeGate;
                return bytes;
            }
            return realReadFile(p, opts);
        });
        const coldReadPromise = store.getMessages("aba_write");
        await writeStartedPromise;
        await store.putMessages("aba_write", v2);
        releaseWriteRead();
        const coldReadResult = await coldReadPromise;
        spy.mockRestore();
        expect(coldReadResult).toEqual(v2);
        expect(await store.getMessages("aba_write")).toEqual(v2);
        // 2. Pause cold read of aba_delete, delete it while paused, then release stale read
        let releaseDeleteRead;
        const deleteGate = new Promise((resolve) => {
            releaseDeleteRead = resolve;
        });
        let deleteReadStarted;
        const deleteStartedPromise = new Promise((resolve) => {
            deleteReadStarted = resolve;
        });
        const spyDel = vi.spyOn(fs.promises, "readFile").mockImplementation(async (p, opts) => {
            if (String(p).endsWith("aba_delete.chat")) {
                const bytes = await realReadFile(p, opts);
                deleteReadStarted();
                await deleteGate;
                return bytes;
            }
            return realReadFile(p, opts);
        });
        const coldDelPromise = store.getMessages("aba_delete");
        await deleteStartedPromise;
        await store.deleteTasks(["aba_delete"]);
        releaseDeleteRead();
        const coldDelResult = await coldDelPromise;
        spyDel.mockRestore();
        expect(coldDelResult).toBeUndefined();
        expect(store.hasMessages("aba_delete")).toBe(false);
        expect(await store.getMessages("aba_delete")).toBeUndefined();
    });
    it("elides duplicate WAL size fsync when skipWalSizeSync is paired with upsertHistoryItem", async () => {
        const dir = makeTempDir();
        const store = new ChatHistoryStore(dir, { walCompactionThreshold: 100 });
        await store.upsertHistoryItem(makeItem("turn_1", 1000));
        const seqBefore = store.getStats().authoritativeSeq;
        const put = await store.putMessages("turn_1", makeMessages("updated", 10), { skipWalSizeSync: true });
        expect(store.getStats().authoritativeSeq).toBe(seqBefore); // no redundant size WAL append
        await store.upsertHistoryItem(makeItem("turn_1", 1001, { size: put.storedBytes }));
        expect(store.getStats().authoritativeSeq).toBe(seqBefore + 1); // single atomic WAL commit
        expect(store.getHistoryItem("turn_1")?.size).toBe(put.storedBytes);
    });
});
//# sourceMappingURL=chatHistoryCoherence.test.js.map