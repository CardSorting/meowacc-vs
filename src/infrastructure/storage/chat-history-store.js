/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs";
import * as path from "node:path";
import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { Logger } from "@infrastructure/logger";
import { runChatHistoryDoctor, } from "./chat-history-doctor";
import { parsePositiveEnvMb, planRetentionEvictions, } from "./chat-history-policy";
import { ChatIndexWal } from "./chat-index-wal";
import { SHARD_BAK_EXT, SHARD_EXT, readShardWithBackupFallback, scanShardDirectoryMetadataSync, } from "./chat-shard-io";
import { cloneValueSafe as cloneValue } from "@plumbing/clone";
import { IntrusiveLru } from "@plumbing/lru-cache";
import { atomicBackupExisting, atomicWriteFile, cleanupStaleTempFilesSync, encodeShardEnvelope, fsyncDir, sha256Digest, statSignatureSync, validateObjectKey, } from "./storage-coherence";
/**
 * Zenith-grade sharded, lazy disk-indexed, integrity-verified, bounded-cache,
 * multi-window-coherent WAL + snapshot recent chat storage engine.
 *
 * Extends dreambees-alpha's persistence architecture with:
 * - Lazy metadata-only startup indexing (`statSync()` only, zero eager transcript reads)
 * - Entry- and byte-bounded O(1) `IntrusiveLru` RAM cache + single-flight cold read coalescing
 * - `HCS1` SHA-256 integrity-verified shards + libuv async winner-take-all gzip (> 32 KiB)
 * - O(1) hard-link per-shard `.chat.bak` rotation + automatic bit-rot fallback & self-healing
 * - Content-hash write deduplication (elides redundant SSD writes when transcript is unchanged)
 * - Strict ACID RAM cache rollback on disk I/O failure (`ENOSPC` / `EIO`)
 * - Multi-window VS Code coherence via cross-process locking & automatic disk-fingerprint sync
 * - Favorite-preserving dual retention enforcement (count cap + total disk byte budget)
 * - Self-healing `doctor({ repair })` auditor for orphan sweeps & SHA-256 verification
 */
const DEFAULT_MAX_HISTORY_ITEMS = 100;
const DEFAULT_MAX_CACHE_ENTRIES = 24;
const DEFAULT_MAX_CACHE_BYTES = 16 * 1024 * 1024; // 16 MiB
const DEFAULT_MAX_TOTAL_DISK_BYTES = 256 * 1024 * 1024; // 256 MiB
const DEFAULT_WAL_COMPACTION_THRESHOLD = 64;
const DEFAULT_STALE_TEMP_MIN_AGE_MS = 60_000;
const DEFAULT_MIN_FREE_DISK_BYTES = 64 * 1024 * 1024; // 64 MiB
const MAX_INFLIGHT_READS = 64;
const COLD_READ_DEADLINE_MS = 10_000;
function cloneHistoryItem(item, diskBytes) {
    return diskBytes !== undefined ? { ...item, size: diskBytes } : { ...item };
}
export class ChatHistoryStore {
    rootDir;
    objectsDir;
    snapshotPath;
    snapshotBackupPath;
    walPath;
    sealedWalPath;
    lockPath;
    maxHistoryItems;
    maxTotalDiskBytes;
    wal;
    cache;
    objectSizes = new Map();
    shardFingerprints = new Map();
    shardHashes = new Map();
    pendingMessageSnapshots = new Map();
    objectGenerations = new Map();
    objectWriteChains = new Map();
    inFlightReads = new Map();
    objectsDirSig = "missing";
    totalDiskBytes = 0;
    dedupedWrites = 0;
    recoveredFromBackup = 0;
    singleFlightCoalescedReads = 0;
    quarantinedShards = 0;
    orphanTempsCleaned = 0;
    constructor(rootDir, options = {}) {
        this.rootDir = rootDir;
        this.objectsDir = path.join(rootDir, "objects");
        this.maxHistoryItems = Math.max(1, Math.floor(options.maxHistoryItems ?? DEFAULT_MAX_HISTORY_ITEMS));
        this.maxTotalDiskBytes = Math.max(0, Math.floor(options.maxTotalDiskBytes ?? parsePositiveEnvMb("MEOWACC_CHAT_MAX_DISK_MB") ?? DEFAULT_MAX_TOTAL_DISK_BYTES));
        const minFreeDiskBytes = Math.max(0, Math.floor(options.minFreeDiskBytes ??
            parsePositiveEnvMb("MEOWACC_CHAT_MIN_FREE_DISK_MB") ??
            DEFAULT_MIN_FREE_DISK_BYTES));
        this.wal = new ChatIndexWal(rootDir, {
            compactionThreshold: options.walCompactionThreshold ?? DEFAULT_WAL_COMPACTION_THRESHOLD,
            minFreeDiskBytes,
            onExternalSync: () => this.reconcileObjectsMetadataDiffSync(),
        });
        this.snapshotPath = this.wal.snapshotPath;
        this.snapshotBackupPath = this.wal.snapshotBackupPath;
        this.walPath = this.wal.walPath;
        this.sealedWalPath = this.wal.sealedWalPath;
        this.lockPath = this.wal.lockPath;
        const maxCacheEntries = Math.max(1, Math.floor(options.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES));
        const maxCacheBytes = Math.max(0, Math.floor(options.maxCacheBytes ?? parsePositiveEnvMb("MEOWACC_CHAT_CACHE_MB") ?? DEFAULT_MAX_CACHE_BYTES));
        this.cache = new IntrusiveLru(maxCacheEntries, maxCacheBytes);
        this.openSync(options.staleTempMinAgeMs ?? DEFAULT_STALE_TEMP_MIN_AGE_MS);
    }
    /**
     * Checks whether another VS Code window updated `<rootDir>` or `objects/` on disk via
     * O(1) `statSync` fingerprint checks. Selectively invalidates ONLY changed/removed shard
     * cache entries so untouched hot chats stay resident in `IntrusiveLru` with zero cache thrash.
     */
    syncFromDisk() {
        const walChanged = this.wal.syncFromDiskIfChangedSync(false);
        const currentObjectsDirSig = statSignatureSync(this.objectsDir);
        if (currentObjectsDirSig !== this.objectsDirSig) {
            this.reconcileObjectsMetadataDiffSync();
            return true;
        }
        return walChanged;
    }
    /** Returns a cloned list of recent chat metadata ordered most-recent-first. */
    listHistory() {
        this.syncFromDisk();
        return this.snapshotHistoryItems();
    }
    /** Returns metadata for a single chat by ID in O(1), or `undefined` if not indexed. */
    getHistoryItem(taskId) {
        this.syncFromDisk();
        const found = this.wal.getById(taskId);
        if (!found) {
            return undefined;
        }
        return cloneHistoryItem(found, this.objectSizes.get(taskId));
    }
    /** Returns true if a transcript shard is indexed on disk or cached in RAM (O(1)). */
    hasMessages(taskId) {
        this.syncFromDisk();
        return (this.pendingMessageSnapshots.has(taskId) ||
            this.cache.peek(taskId) !== undefined ||
            this.objectSizes.has(taskId));
    }
    /** Returns the persisted on-disk byte size for a chat shard, if present. */
    getObjectSize(taskId) {
        this.syncFromDisk();
        return this.objectSizes.get(taskId);
    }
    /**
     * Reads a chat's transcript messages with:
     * 1. Pending read-your-writes & O(1) bounded `IntrusiveLru` hit path
     * 2. Single-flight cold read coalescing (eliminates duplicate concurrent disk reads)
     * 3. `HCS1` SHA-256 verification + automatic `.chat.bak` fallback & self-healing on corruption
     */
    async getMessages(taskId) {
        const safeId = validateObjectKey(taskId);
        this.syncFromDisk();
        const pending = this.pendingMessageSnapshots.get(safeId);
        if (pending !== undefined) {
            return cloneValue(pending);
        }
        const cached = this.cache.get(safeId);
        if (cached !== undefined) {
            return cloneValue(cached);
        }
        const existingRead = this.inFlightReads.get(safeId);
        if (existingRead) {
            this.singleFlightCoalescedReads += 1;
            const shared = await existingRead;
            return shared ? cloneValue(shared) : undefined;
        }
        if (this.inFlightReads.size >= MAX_INFLIGHT_READS) {
            throw new RpcError(RpcErrorCode.RESOURCE_EXHAUSTED, `Too many concurrent cold chat reads in flight (${this.inFlightReads.size} >= ${MAX_INFLIGHT_READS})`);
        }
        let deadlineTimer;
        const deadline = new Promise((_, reject) => {
            deadlineTimer = setTimeout(() => {
                reject(new RpcError(RpcErrorCode.DEADLINE_EXCEEDED, `Cold read timed out for chat "${safeId}"`));
            }, COLD_READ_DEADLINE_MS);
        });
        const readPromise = Promise.race([this.loadShardFromDiskWithFallback(safeId), deadline]).finally(() => {
            if (deadlineTimer) {
                clearTimeout(deadlineTimer);
            }
            if (this.inFlightReads.get(safeId) === readPromise) {
                this.inFlightReads.delete(safeId);
            }
            this.pruneGenerationIfIdle(safeId);
        });
        this.inFlightReads.set(safeId, readPromise);
        const loaded = await readPromise;
        return loaded ? cloneValue(loaded) : undefined;
    }
    /**
     * Persists a chat's transcript messages into its own `HCS1` SHA-256 integrity-verified
     * sharded file with:
     * - Content-hash no-op deduplication (zero disk I/O when unchanged)
     * - Per-chat serialized + coalesced writes with O(1) hard-link `.chat.bak` backup rotation
     * - Libuv async gzip (> 32 KiB) so large chats never stall the event loop
     * - Strict ACID cache rollback on disk write failure (`ENOSPC` / `EIO`)
     */
    async putMessages(taskId, messages, options = {}) {
        const safeId = validateObjectKey(taskId);
        if (!Array.isArray(messages)) {
            throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Chat messages for "${safeId}" must be an array`);
        }
        let serialized;
        try {
            serialized = JSON.stringify(messages);
        }
        catch (error) {
            throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Chat messages for "${safeId}" are not JSON-serializable: ${error instanceof Error ? error.message : String(error)}`);
        }
        const rawBuf = Buffer.from(serialized, "utf8");
        const sha256Hex = sha256Digest(rawBuf).toString("hex");
        this.syncFromDisk();
        // Content-hash no-op write elision when persisted bytes are already identical
        const existingSize = this.objectSizes.get(safeId);
        if (existingSize !== undefined &&
            this.shardHashes.get(safeId) === sha256Hex &&
            !this.pendingMessageSnapshots.has(safeId) &&
            !this.objectWriteChains.has(safeId)) {
            this.dedupedWrites += 1;
            return {
                storedBytes: existingSize,
                rawBytes: rawBuf.length,
                compressed: existingSize < rawBuf.length,
                deduped: true,
                sha256Hex,
            };
        }
        const validatedSnapshot = JSON.parse(serialized);
        const gen = this.bumpGeneration(safeId);
        // Capture prior in-memory state for strict ACID rollback if disk write fails
        const prevPending = this.pendingMessageSnapshots.get(safeId);
        const prevCached = this.cache.peek(safeId);
        const prevCachedBytes = this.cache.peekBytes(safeId);
        this.pendingMessageSnapshots.set(safeId, validatedSnapshot);
        this.cache.insert(safeId, validatedSnapshot, rawBuf.length);
        const prevChain = this.objectWriteChains.get(safeId) ?? Promise.resolve();
        let result = {
            storedBytes: rawBuf.length,
            rawBytes: rawBuf.length,
            compressed: false,
            deduped: false,
            sha256Hex,
        };
        const nextWrite = prevChain
            .catch(() => { })
            .then(async () => {
            if (this.objectGenerations.get(safeId) !== gen) {
                const latestStored = this.objectSizes.get(safeId);
                if (latestStored !== undefined) {
                    result = {
                        storedBytes: latestStored,
                        rawBytes: rawBuf.length,
                        compressed: latestStored < rawBuf.length,
                        deduped: false,
                        sha256Hex: this.shardHashes.get(safeId) ?? sha256Hex,
                    };
                }
                return;
            }
            const encoded = await encodeShardEnvelope(rawBuf);
            const objectPath = this.objectPathFor(safeId);
            const backupPath = this.backupPathFor(safeId);
            try {
                // Rotate previous committed shard to `.chat.bak` via O(1) hard-link before overwrite
                if (fs.existsSync(objectPath)) {
                    await atomicBackupExisting(objectPath, backupPath);
                }
                await atomicWriteFile(objectPath, encoded.data);
            }
            catch (error) {
                // ACID rollback: restore prior cache/pending state if no newer write superseded us
                if (this.objectGenerations.get(safeId) === gen) {
                    if (prevPending !== undefined) {
                        this.pendingMessageSnapshots.set(safeId, prevPending);
                    }
                    else {
                        this.pendingMessageSnapshots.delete(safeId);
                    }
                    if (prevCached !== undefined && prevCachedBytes !== undefined) {
                        this.cache.insert(safeId, prevCached, prevCachedBytes);
                    }
                    else {
                        this.cache.remove(safeId);
                    }
                }
                throw error;
            }
            if (this.objectGenerations.get(safeId) !== gen) {
                return;
            }
            this.setObjectIndexSize(safeId, encoded.storedBytes);
            this.shardFingerprints.set(safeId, statSignatureSync(objectPath));
            this.objectsDirSig = statSignatureSync(this.objectsDir);
            this.shardHashes.set(safeId, encoded.sha256Hex);
            if (this.pendingMessageSnapshots.get(safeId) === validatedSnapshot) {
                this.pendingMessageSnapshots.delete(safeId);
            }
            result = {
                storedBytes: encoded.storedBytes,
                rawBytes: encoded.rawBytes,
                compressed: encoded.compressed,
                deduped: false,
                sha256Hex: encoded.sha256Hex,
            };
            if (!options.skipWalSizeSync) {
                const existing = this.wal.getById(safeId);
                if (existing && existing.size !== encoded.storedBytes) {
                    await this.wal.commitMutation((items) => {
                        const current = items.find((h) => h.id === safeId);
                        if (!current || current.size === encoded.storedBytes) {
                            return { result: undefined };
                        }
                        return {
                            record: { op: "size", id: safeId, size: encoded.storedBytes },
                            result: undefined,
                        };
                    }, () => this.snapshotHistoryItems());
                }
            }
        });
        this.trackObjectChain(safeId, nextWrite);
        await nextWrite;
        return result;
    }
    /**
     * Upserts a recent chat metadata entry under cross-process lock, enforces favorite-preserving
     * count AND total-disk-byte retention caps, and automatically deletes evicted shards + `.bak` files.
     */
    async upsertHistoryItem(item) {
        const safeId = validateObjectKey(item.id);
        const evictedIds = await this.wal.commitMutation((items) => {
            const normalized = cloneValue({
                ...item,
                id: safeId,
                size: this.objectSizes.get(safeId) ?? item.size ?? 0,
            });
            const evicted = planRetentionEvictions(items, normalized, this.objectSizes, this.maxHistoryItems, this.maxTotalDiskBytes);
            return {
                record: {
                    op: "upsert",
                    item: normalized,
                    evictedIds: evicted.length > 0 ? evicted : undefined,
                },
                result: evicted,
            };
        }, () => this.snapshotHistoryItems());
        if (evictedIds.length > 0) {
            await Promise.all(evictedIds.map((id) => this.deleteObjectShard(id)));
        }
        return evictedIds;
    }
    /** Toggles favorite status for a chat under cross-process lock. */
    async toggleFavorite(taskId, isFavorited) {
        const safeId = validateObjectKey(taskId);
        return this.wal.commitMutation((items) => {
            if (!items.some((item) => item.id === safeId)) {
                return { result: false };
            }
            return {
                record: { op: "favorite", id: safeId, isFavorited },
                result: true,
            };
        }, () => this.snapshotHistoryItems());
    }
    /** Deletes chat metadata entries and their `.chat` + `.chat.bak` files + LRU cache entries. */
    async deleteTasks(taskIds) {
        if (taskIds.length === 0) {
            return;
        }
        const validIds = [];
        for (const id of taskIds) {
            try {
                validIds.push(validateObjectKey(id));
            }
            catch {
                // Ignore malformed IDs during bulk delete
            }
        }
        if (validIds.length === 0) {
            return;
        }
        await Promise.all([
            this.wal.commitMutation(() => ({
                record: { op: "delete", ids: validIds },
                result: undefined,
            }), () => this.snapshotHistoryItems()),
            ...validIds.map((id) => this.deleteObjectShard(id)),
        ]);
    }
    /** Clears all chat history metadata, sharded `.chat`/`.chat.bak` files, and RAM cache. */
    async clear() {
        this.syncFromDisk();
        const existingIds = new Set([
            ...this.wal.items.map((item) => item.id),
            ...this.objectSizes.keys(),
            ...this.pendingMessageSnapshots.keys(),
        ]);
        this.cache.clear();
        this.shardHashes.clear();
        this.pendingMessageSnapshots.clear();
        await Promise.all([
            this.wal.commitMutation(() => ({
                record: { op: "clear" },
                result: undefined,
                forceCompact: true,
            }), () => this.snapshotHistoryItems()),
            ...Array.from(existingIds).map((id) => this.deleteObjectShard(id)),
        ]);
    }
    /** Triggers sealed-WAL atomic snapshot compaction + O(1) hard-link `.bak` rotation. */
    async compact(options = {}) {
        return this.wal.compact(() => this.snapshotHistoryItems(), options);
    }
    /** Runs the self-healing integrity auditor (`doctor`) across shards, backups, and orphans. */
    async doctor(options = {}) {
        await this.flush();
        this.syncFromDisk();
        return runChatHistoryDoctor({
            rootDir: this.rootDir,
            objectsDir: this.objectsDir,
            listHistory: () => this.snapshotHistoryItems(),
            reindexObjects: () => this.indexObjectsMetadataSync(),
            onShardHealed: (taskId, newBytes) => {
                this.recoveredFromBackup += 1;
                this.setObjectIndexSize(taskId, newBytes);
                this.cache.remove(taskId);
                this.shardHashes.delete(taskId);
            },
            onShardQuarantined: (taskId) => {
                this.quarantinedShards += 1;
                this.removeObjectIndexEntry(taskId);
                this.shardFingerprints.delete(taskId);
                this.cache.remove(taskId);
                this.shardHashes.delete(taskId);
            },
            onResurrectChat: async (item) => {
                await this.upsertHistoryItem(item);
            },
        }, options);
    }
    /** Waits for all in-flight shard writes, deletions, WAL appends, and compactions. */
    async flush() {
        await Promise.all([
            this.wal.flush(),
            ...Array.from(this.objectWriteChains.values()).map((p) => p.catch(() => { })),
        ]);
    }
    /** Returns operational diagnostics for telemetry, health checks, and tests. */
    getStats() {
        const lru = this.cache.getStats();
        const walStats = this.wal.getStats();
        return {
            historyCount: this.wal.items.length,
            objectCount: this.objectSizes.size,
            totalDiskBytes: this.totalDiskBytes,
            maxTotalDiskBytes: this.maxTotalDiskBytes,
            cacheEntries: lru.entries,
            cacheBytes: lru.totalBytes,
            maxCacheEntries: lru.maxEntries,
            maxCacheBytes: lru.maxBytes,
            cacheHits: lru.hits,
            cacheMisses: lru.misses,
            cacheEvictions: lru.evictions,
            dedupedWrites: this.dedupedWrites,
            recoveredFromBackup: this.recoveredFromBackup,
            singleFlightCoalescedReads: this.singleFlightCoalescedReads,
            authoritativeSeq: walStats.authoritativeSeq,
            walRecords: walStats.walRecords,
            compactions: walStats.compactions,
            compactionSkippedLowDisk: walStats.compactionSkippedLowDisk,
            replayedRecords: walStats.replayedRecords,
            externalSyncs: walStats.externalSyncs,
            truncatedTornTailBytes: walStats.truncatedTornTailBytes,
            corruptWalRecords: walStats.corruptWalRecords,
            quarantinedFiles: walStats.quarantinedFiles + this.quarantinedShards,
            orphanTempsCleaned: this.orphanTempsCleaned,
        };
    }
    snapshotHistoryItems() {
        return this.wal.items.map((item) => cloneHistoryItem(item, this.objectSizes.get(item.id)));
    }
    async loadShardFromDiskWithFallback(safeId) {
        const readGen = this.objectGenerations.get(safeId) ?? 0;
        const outcome = await readShardWithBackupFallback({
            safeId,
            primaryPath: this.objectPathFor(safeId),
            backupPath: this.backupPathFor(safeId),
            hasIndexedPrimary: this.objectSizes.has(safeId),
            isGenerationCurrent: () => (this.objectGenerations.get(safeId) ?? 0) === readGen,
        });
        this.quarantinedShards += outcome.quarantinedCount;
        // ABA guard: a concurrent write or delete superseded this cold read while disk I/O was in flight
        if (outcome.superseded) {
            const latestPending = this.pendingMessageSnapshots.get(safeId);
            if (latestPending !== undefined) {
                return cloneValue(latestPending);
            }
            const latestCached = this.cache.peek(safeId);
            return latestCached !== undefined ? cloneValue(latestCached) : undefined;
        }
        if (outcome.messages !== undefined) {
            if (outcome.recoveredFromBackup) {
                this.recoveredFromBackup += 1;
                this.objectsDirSig = statSignatureSync(this.objectsDir);
            }
            if (outcome.diskBytesLength !== undefined) {
                this.setObjectIndexSize(safeId, outcome.diskBytesLength);
            }
            if (outcome.fingerprint) {
                this.shardFingerprints.set(safeId, outcome.fingerprint);
            }
            if (outcome.sha256Hex) {
                this.shardHashes.set(safeId, outcome.sha256Hex);
            }
            this.cache.insert(safeId, cloneValue(outcome.messages), outcome.rawBytes ?? 0);
            return outcome.messages;
        }
        this.removeObjectIndexEntry(safeId);
        this.shardFingerprints.delete(safeId);
        this.shardHashes.delete(safeId);
        this.cache.remove(safeId);
        return undefined;
    }
    objectPathFor(safeId) {
        return path.join(this.objectsDir, `${safeId}${SHARD_EXT}`);
    }
    backupPathFor(safeId) {
        return path.join(this.objectsDir, `${safeId}${SHARD_BAK_EXT}`);
    }
    bumpGeneration(safeId) {
        const next = (this.objectGenerations.get(safeId) ?? 0) + 1;
        this.objectGenerations.set(safeId, next);
        return next;
    }
    pruneGenerationIfIdle(safeId) {
        if (!this.inFlightReads.has(safeId) &&
            !this.objectWriteChains.has(safeId) &&
            !this.objectSizes.has(safeId) &&
            !this.pendingMessageSnapshots.has(safeId)) {
            this.objectGenerations.delete(safeId);
        }
    }
    trackObjectChain(safeId, chain) {
        const tracked = chain
            .catch(() => { })
            .finally(() => {
            if (this.objectWriteChains.get(safeId) === tracked) {
                this.objectWriteChains.delete(safeId);
            }
        });
        this.objectWriteChains.set(safeId, tracked);
    }
    setObjectIndexSize(safeId, bytes) {
        const prev = this.objectSizes.get(safeId) ?? 0;
        this.objectSizes.set(safeId, bytes);
        this.totalDiskBytes = Math.max(0, this.totalDiskBytes - prev + bytes);
    }
    removeObjectIndexEntry(safeId) {
        const prev = this.objectSizes.get(safeId);
        if (prev !== undefined) {
            this.objectSizes.delete(safeId);
            this.totalDiskBytes = Math.max(0, this.totalDiskBytes - prev);
        }
    }
    async deleteObjectShard(safeId) {
        const gen = this.bumpGeneration(safeId);
        this.pendingMessageSnapshots.delete(safeId);
        this.cache.remove(safeId);
        this.shardHashes.delete(safeId);
        this.removeObjectIndexEntry(safeId);
        const prevChain = this.objectWriteChains.get(safeId) ?? Promise.resolve();
        const nextDelete = prevChain
            .catch(() => { })
            .then(async () => {
            if (this.objectGenerations.get(safeId) !== gen) {
                return;
            }
            let unlinked = false;
            for (const target of [this.objectPathFor(safeId), this.backupPathFor(safeId)]) {
                try {
                    await fs.promises.unlink(target);
                    unlinked = true;
                }
                catch (error) {
                    if (error?.code !== "ENOENT") {
                        Logger.warn(`[ChatHistoryStore] Failed to unlink ${target}:`, error);
                    }
                }
            }
            if (unlinked) {
                await fsyncDir(this.objectsDir);
                this.shardFingerprints.delete(safeId);
                this.objectsDirSig = statSignatureSync(this.objectsDir);
            }
            // Prune generation map only if no in-flight cold read is observing it (ABA-safe)
            if (this.objectGenerations.get(safeId) === gen && !this.inFlightReads.has(safeId)) {
                this.objectGenerations.delete(safeId);
            }
        });
        this.trackObjectChain(safeId, nextDelete);
        await nextDelete;
    }
    openSync(staleTempMinAgeMs) {
        fs.mkdirSync(this.objectsDir, { recursive: true });
        // 1. Clean orphaned temp/baklink files from prior crashes
        this.orphanTempsCleaned =
            cleanupStaleTempFilesSync(this.rootDir, staleTempMinAgeMs) +
                cleanupStaleTempFilesSync(this.objectsDir, staleTempMinAgeMs);
        // 2. Recover index snapshot (with .bak fallback) + streaming CRC32-verified WAL replay
        this.wal.recoverSync();
        // 3. Lazy metadata-only indexing of `objects/` (`statSync` only — zero payload reads!)
        this.indexObjectsMetadataSync();
    }
    indexObjectsMetadataSync() {
        this.reconcileObjectsMetadataDiffSync(true);
    }
    /**
     * Lazy metadata-only scan of `objects/` (`statSync` only — zero payload reads!).
     * When `initial === false`, selectively invalidates ONLY the `IntrusiveLru` and hash-dedup
     * entries whose on-disk `ino:size:mtimeMs` signature actually changed or disappeared.
     */
    reconcileObjectsMetadataDiffSync(initial = false) {
        const scan = scanShardDirectoryMetadataSync(this.objectsDir, this.shardFingerprints, initial);
        for (const id of scan.invalidatedIds) {
            if (!this.pendingMessageSnapshots.has(id)) {
                this.cache.remove(id);
                this.shardHashes.delete(id);
            }
        }
        this.objectSizes.clear();
        for (const [k, v] of scan.sizes) {
            this.objectSizes.set(k, v);
        }
        this.shardFingerprints.clear();
        for (const [k, v] of scan.fingerprints) {
            this.shardFingerprints.set(k, v);
        }
        this.totalDiskBytes = scan.totalBytes;
        this.objectsDirSig = scan.dirSig;
    }
}
//# sourceMappingURL=chat-history-store.js.map