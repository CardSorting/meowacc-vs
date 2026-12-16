/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs";
import * as path from "node:path";
import { Logger } from "@infrastructure/logger";
import { encodeWalLine, streamReplayWalFileSync } from "./chat-wal-codec";
import { atomicBackupExisting, atomicWriteFile, decodeShardEnvelopeSync, diskFreeBytes, encodeShardEnvelopeSync, fsyncDir, isLockHeldByLiveProcessSync, quarantineCorruptFileSync, statSignatureSync, withCrossProcessLock, } from "./storage-coherence";
/**
 * Crash-coherent, multi-window-safe append-only WAL + sealed-WAL atomic snapshot kernel
 * for recent chat metadata (`HistoryItem[]`).
 *
 * Zenith hardening over dreambees-alpha's `D1Ledger` (`ADR-0001` / `ADR-0003`):
 * - IEEE CRC32 integrity verification on every WAL line (detects silent mid-line bit-rot)
 * - Bounded 64 KiB streaming chunk WAL replay (never loads entire WAL into a single heap Buffer)
 * - Exact `durableSeq` allocation under cross-process lock (eliminates seq/compaction ordering races)
 * - PID-liveness-verified cross-process lock + automatic disk-fingerprint sync so multiple open
 *   VS Code windows share `<dataDir>/chats/` without ever clobbering each other
 * - Free-disk-space preflight circuit breaker before snapshot compaction (prevents ENOSPC spirals)
 * - Sealed-WAL (`index.wal.sealed.jsonl`) + O(1) hard-link `.bak` rotation + winner-take-all gzip
 */
const SNAPSHOT_VERSION = 1;
const DEFAULT_MIN_FREE_DISK_BYTES = 64 * 1024 * 1024; // 64 MiB safety floor
export class ChatIndexWal {
    rootDir;
    snapshotPath;
    snapshotBackupPath;
    walPath;
    sealedWalPath;
    lockPath;
    compactionThreshold;
    minFreeDiskBytes;
    lockTimeoutMs;
    onExternalSync;
    history = [];
    indexById = new Map();
    durableSeq = 0;
    walRecordsSinceCompaction = 0;
    compactions = 0;
    compactionSkippedLowDisk = 0;
    replayedRecords = 0;
    externalSyncs = 0;
    truncatedTornTailBytes = 0;
    corruptWalRecords = 0;
    quarantinedFiles = 0;
    lastFingerprint = { snapshotSig: "missing", walSig: "missing", sealedSig: "missing" };
    writeChain = Promise.resolve();
    constructor(rootDir, options = {}) {
        this.rootDir = rootDir;
        this.snapshotPath = path.join(rootDir, "index.snapshot.json");
        this.snapshotBackupPath = path.join(rootDir, "index.snapshot.json.bak");
        this.walPath = path.join(rootDir, "index.wal.jsonl");
        this.sealedWalPath = path.join(rootDir, "index.wal.sealed.jsonl");
        this.lockPath = path.join(rootDir, ".index.lock");
        this.compactionThreshold = Math.max(1, Math.floor(options.compactionThreshold ?? 64));
        this.minFreeDiskBytes = Math.max(0, Math.floor(options.minFreeDiskBytes ?? DEFAULT_MIN_FREE_DISK_BYTES));
        this.lockTimeoutMs = Math.max(100, Math.floor(options.lockTimeoutMs ?? 10_000));
        this.onExternalSync = options.onExternalSync;
    }
    get items() {
        return this.history;
    }
    getById(id) {
        return this.indexById.get(id);
    }
    getStats() {
        return {
            authoritativeSeq: this.durableSeq,
            walRecords: this.walRecordsSinceCompaction,
            compactions: this.compactions,
            compactionSkippedLowDisk: this.compactionSkippedLowDisk,
            replayedRecords: this.replayedRecords,
            externalSyncs: this.externalSyncs,
            truncatedTornTailBytes: this.truncatedTornTailBytes,
            corruptWalRecords: this.corruptWalRecords,
            quarantinedFiles: this.quarantinedFiles,
        };
    }
    /**
     * Loads snapshot (with `.bak` fallback) and replays sealed + active WAL via streaming chunks.
     * Only truncates torn WAL tails when `allowTruncate` is true (defaults to checking that no
     * live process holds `.index.lock`, so we never truncate another window's in-flight write).
     */
    recoverSync(allowTruncate) {
        const canTruncate = allowTruncate ?? !isLockHeldByLiveProcessSync(this.lockPath);
        this.history = [];
        this.indexById.clear();
        this.durableSeq = 0;
        this.walRecordsSinceCompaction = 0;
        this.loadSnapshotWithFallbackSync();
        this.rebuildIdIndex();
        this.replayWalFileStreamingSync(this.sealedWalPath, false, canTruncate);
        this.replayWalFileStreamingSync(this.walPath, true, canTruncate);
        this.lastFingerprint = this.captureFingerprintSync();
    }
    /**
     * Cheap O(1) `statSync` check that reloads index state ONLY if another process/window
     * modified the snapshot or WAL files on disk. Passes `holdsLock` so lock-free readers
     * NEVER truncate another live window's in-flight WAL append.
     */
    syncFromDiskIfChangedSync(holdsLock = false) {
        const current = this.captureFingerprintSync();
        if (current.snapshotSig === this.lastFingerprint.snapshotSig &&
            current.walSig === this.lastFingerprint.walSig &&
            current.sealedSig === this.lastFingerprint.sealedSig) {
            return false;
        }
        this.recoverSync(holdsLock);
        this.externalSyncs += 1;
        this.onExternalSync?.();
        return true;
    }
    /**
     * Executes a serialized, cross-process-locked ACID mutation:
     * 1. Syncs any external changes from other VS Code windows before mutating.
     * 2. Runs `plan(currentItems)` to compute the WAL record payload and return value.
     * 3. Allocates the exact monotonic `seq = durableSeq + 1` and durably appends + `datasync`s
     *    the CRC32-framed WAL record BEFORE mutating in-memory state (ACID rollback on I/O failure!).
     * 4. Triggers sealed-WAL compaction automatically once `walRecordsSinceCompaction >= threshold`.
     */
    async commitMutation(plan, snapshotItemsProvider) {
        let output;
        const op = this.writeChain
            .catch(() => { })
            .then(async () => {
            await withCrossProcessLock(this.lockPath, async () => {
                this.syncFromDiskIfChangedSync(true);
                const planned = plan(this.history);
                output = planned.result;
                if (!planned.record) {
                    return;
                }
                const seq = this.durableSeq + 1;
                const fullRecord = {
                    ...planned.record,
                    seq,
                    ts: Date.now(),
                };
                const line = encodeWalLine(fullRecord);
                await fs.promises.mkdir(this.rootDir, { recursive: true });
                let handle;
                try {
                    handle = await fs.promises.open(this.walPath, "a", 0o644);
                    await handle.writeFile(line, "utf8");
                    await handle.datasync();
                }
                finally {
                    if (handle) {
                        await handle.close().catch(() => { });
                    }
                }
                // Commit to memory ONLY after WAL record is durably synced to disk
                this.applyRecordInMemory(fullRecord);
                this.durableSeq = seq;
                this.walRecordsSinceCompaction += 1;
                if (planned.forceCompact || this.walRecordsSinceCompaction >= this.compactionThreshold) {
                    await this.compactLocked(snapshotItemsProvider);
                }
                this.lastFingerprint = this.captureFingerprintSync();
            }, { timeoutMs: this.lockTimeoutMs });
        });
        this.writeChain = op.catch(() => { });
        await op;
        return output;
    }
    /** Performs crash-safe sealed-WAL atomic snapshot compaction + O(1) hard-link `.bak` rotation. */
    async compact(snapshotItemsProvider, options = {}) {
        let compacted = false;
        const op = this.writeChain
            .catch(() => { })
            .then(async () => {
            await withCrossProcessLock(this.lockPath, async () => {
                this.syncFromDiskIfChangedSync(true);
                compacted = await this.compactLocked(snapshotItemsProvider, options.force);
                this.lastFingerprint = this.captureFingerprintSync();
            }, { timeoutMs: this.lockTimeoutMs });
        });
        this.writeChain = op.catch(() => { });
        await op;
        return compacted;
    }
    async flush() {
        await this.writeChain.catch(() => { });
    }
    captureFingerprintSync() {
        return {
            snapshotSig: statSignatureSync(this.snapshotPath),
            walSig: statSignatureSync(this.walPath),
            sealedSig: statSignatureSync(this.sealedWalPath),
        };
    }
    rebuildIdIndex() {
        this.indexById.clear();
        for (const item of this.history) {
            if (item && typeof item.id === "string") {
                this.indexById.set(item.id, item);
            }
        }
    }
    async compactLocked(snapshotItemsProvider, bypassDiskPreflight = false) {
        await fs.promises.mkdir(this.rootDir, { recursive: true });
        // Disk-space preflight circuit breaker (ADR-0003 / PM-001)
        if (!bypassDiskPreflight && this.minFreeDiskBytes > 0) {
            const free = await diskFreeBytes(this.rootDir);
            if (free !== undefined && free < this.minFreeDiskBytes) {
                this.compactionSkippedLowDisk += 1;
                Logger.warn(`[ChatIndexWal] Skipping snapshot compaction due to low disk space (${free} B free < ${this.minFreeDiskBytes} B floor)`);
                return false;
            }
        }
        // 1. Seal active WAL before snapshot write so crashes mid-compaction preserve all committed ops
        if (fs.existsSync(this.walPath)) {
            if (fs.existsSync(this.sealedWalPath)) {
                const activeBytes = await fs.promises.readFile(this.walPath);
                if (activeBytes.length > 0) {
                    await fs.promises.appendFile(this.sealedWalPath, activeBytes);
                }
                await fs.promises.unlink(this.walPath).catch(() => { });
            }
            else {
                await fs.promises.rename(this.walPath, this.sealedWalPath);
            }
            await fsyncDir(this.rootDir);
        }
        // 2. O(1) hard-link backup rotation of existing primary snapshot
        if (fs.existsSync(this.snapshotPath)) {
            await atomicBackupExisting(this.snapshotPath, this.snapshotBackupPath);
        }
        // 3. Serialize & atomically write HCS1 SHA-256 verified snapshot with exact durableSeq
        const payload = {
            version: SNAPSHOT_VERSION,
            seq: this.durableSeq,
            updatedAt: Date.now(),
            items: snapshotItemsProvider(),
        };
        const raw = Buffer.from(JSON.stringify(payload), "utf8");
        const encoded = encodeShardEnvelopeSync(raw);
        await atomicWriteFile(this.snapshotPath, encoded.data);
        // 4. Remove sealed WAL after snapshot is durable on disk
        if (fs.existsSync(this.sealedWalPath)) {
            await fs.promises.unlink(this.sealedWalPath).catch(() => { });
            await fsyncDir(this.rootDir);
        }
        this.walRecordsSinceCompaction = 0;
        this.compactions += 1;
        return true;
    }
    loadSnapshotWithFallbackSync() {
        const tryLoad = (filePath) => {
            if (!fs.existsSync(filePath)) {
                return undefined;
            }
            const rawBytes = fs.readFileSync(filePath);
            const decoded = decodeShardEnvelopeSync(rawBytes);
            const parsed = JSON.parse(decoded.raw.toString("utf8"));
            if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
                throw new Error("Invalid snapshot structure");
            }
            return {
                version: typeof parsed.version === "number" ? parsed.version : SNAPSHOT_VERSION,
                seq: typeof parsed.seq === "number" && Number.isFinite(parsed.seq) ? parsed.seq : 0,
                updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
                items: parsed.items,
            };
        };
        if (fs.existsSync(this.snapshotPath)) {
            try {
                const primary = tryLoad(this.snapshotPath);
                if (primary) {
                    this.history = primary.items;
                    this.durableSeq = primary.seq;
                    return;
                }
            }
            catch (error) {
                Logger.warn("[ChatIndexWal] Primary index snapshot corrupt, quarantining and trying backup:", error);
                if (quarantineCorruptFileSync(this.snapshotPath)) {
                    this.quarantinedFiles += 1;
                }
            }
        }
        if (fs.existsSync(this.snapshotBackupPath)) {
            try {
                const backup = tryLoad(this.snapshotBackupPath);
                if (backup) {
                    this.history = backup.items;
                    this.durableSeq = backup.seq;
                }
            }
            catch (error) {
                Logger.warn("[ChatIndexWal] Backup index snapshot corrupt, quarantining:", error);
                if (quarantineCorruptFileSync(this.snapshotBackupPath)) {
                    this.quarantinedFiles += 1;
                }
            }
        }
    }
    replayWalFileStreamingSync(filePath, countTowardActiveWal, allowTruncate) {
        streamReplayWalFileSync(filePath, countTowardActiveWal, allowTruncate, {
            getDurableSeq: () => this.durableSeq,
            onRecord: (record) => {
                this.applyRecordInMemory(record);
                this.durableSeq = record.seq;
                this.replayedRecords += 1;
            },
            onActiveWalRecord: () => {
                this.walRecordsSinceCompaction += 1;
            },
            onCorruptRecord: () => {
                this.corruptWalRecords += 1;
            },
            onTruncatedTail: (lostBytes) => {
                this.truncatedTornTailBytes += lostBytes;
            },
        });
    }
    applyRecordInMemory(record) {
        switch (record.op) {
            case "upsert": {
                const drop = new Set(record.evictedIds ?? []);
                drop.add(record.item.id);
                const filtered = this.history.filter((h) => !drop.has(h.id));
                filtered.unshift(record.item);
                this.history = filtered;
                for (const evictedId of drop) {
                    this.indexById.delete(evictedId);
                }
                this.indexById.set(record.item.id, record.item);
                break;
            }
            case "favorite": {
                const target = this.indexById.get(record.id);
                if (target) {
                    target.isFavorited = record.isFavorited;
                }
                break;
            }
            case "size": {
                const target = this.indexById.get(record.id);
                if (target) {
                    target.size = record.size;
                }
                break;
            }
            case "delete": {
                const drop = new Set(record.ids);
                this.history = this.history.filter((h) => !drop.has(h.id));
                for (const id of drop) {
                    this.indexById.delete(id);
                }
                break;
            }
            case "clear": {
                this.history = [];
                this.indexById.clear();
                break;
            }
        }
    }
}
//# sourceMappingURL=chat-index-wal.js.map