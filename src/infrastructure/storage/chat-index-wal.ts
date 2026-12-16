/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs"
import * as path from "node:path"
import type { HistoryItem } from "@domain/messages-dietcode"
import { Logger } from "@infrastructure/logger"
import { type ChatIndexWalRecord, type ChatIndexWalRecordPayload, encodeWalLine, streamReplayWalFileSync } from "./chat-wal-codec"
import {
	atomicBackupExisting,
	atomicWriteFile,
	decodeShardEnvelopeSync,
	diskFreeBytes,
	encodeShardEnvelopeSync,
	fsyncDir,
	isLockHeldByLiveProcessSync,
	quarantineCorruptFileSync,
	statSignatureSync,
	withCrossProcessLock,
} from "./storage-coherence"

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

const SNAPSHOT_VERSION = 1
const DEFAULT_MIN_FREE_DISK_BYTES = 64 * 1024 * 1024 // 64 MiB safety floor

interface IndexSnapshotPayload {
	version: number
	seq: number
	updatedAt: number
	items: HistoryItem[]
}

interface ChatIndexWalOptions {
	compactionThreshold?: number
	minFreeDiskBytes?: number
	lockTimeoutMs?: number
	/** Called immediately whenever an external process's WAL/snapshot changes are synced into memory. */
	onExternalSync?: () => void
}

interface ChatIndexWalStats {
	authoritativeSeq: number
	walRecords: number
	compactions: number
	compactionSkippedLowDisk: number
	replayedRecords: number
	externalSyncs: number
	truncatedTornTailBytes: number
	corruptWalRecords: number
	quarantinedFiles: number
}

interface DiskFingerprint {
	snapshotSig: string
	walSig: string
	sealedSig: string
}

export class ChatIndexWal {
	public readonly rootDir: string
	public readonly snapshotPath: string
	public readonly snapshotBackupPath: string
	public readonly walPath: string
	public readonly sealedWalPath: string
	public readonly lockPath: string

	private readonly compactionThreshold: number
	private readonly minFreeDiskBytes: number
	private readonly lockTimeoutMs: number
	private readonly onExternalSync?: () => void

	private history: HistoryItem[] = []
	private indexById = new Map<string, HistoryItem>()
	private durableSeq = 0
	private walRecordsSinceCompaction = 0
	private compactions = 0
	private compactionSkippedLowDisk = 0
	private replayedRecords = 0
	private externalSyncs = 0
	private truncatedTornTailBytes = 0
	private corruptWalRecords = 0
	private quarantinedFiles = 0
	private lastFingerprint: DiskFingerprint = { snapshotSig: "missing", walSig: "missing", sealedSig: "missing" }
	private writeChain: Promise<void> = Promise.resolve()

	constructor(rootDir: string, options: ChatIndexWalOptions = {}) {
		this.rootDir = rootDir
		this.snapshotPath = path.join(rootDir, "index.snapshot.json")
		this.snapshotBackupPath = path.join(rootDir, "index.snapshot.json.bak")
		this.walPath = path.join(rootDir, "index.wal.jsonl")
		this.sealedWalPath = path.join(rootDir, "index.wal.sealed.jsonl")
		this.lockPath = path.join(rootDir, ".index.lock")
		this.compactionThreshold = Math.max(1, Math.floor(options.compactionThreshold ?? 64))
		this.minFreeDiskBytes = Math.max(0, Math.floor(options.minFreeDiskBytes ?? DEFAULT_MIN_FREE_DISK_BYTES))
		this.lockTimeoutMs = Math.max(100, Math.floor(options.lockTimeoutMs ?? 10_000))
		this.onExternalSync = options.onExternalSync
	}

	get items(): readonly HistoryItem[] {
		return this.history
	}

	getById(id: string): HistoryItem | undefined {
		return this.indexById.get(id)
	}

	getStats(): ChatIndexWalStats {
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
		}
	}

	/**
	 * Loads snapshot (with `.bak` fallback) and replays sealed + active WAL via streaming chunks.
	 * Only truncates torn WAL tails when `allowTruncate` is true (defaults to checking that no
	 * live process holds `.index.lock`, so we never truncate another window's in-flight write).
	 */
	recoverSync(allowTruncate?: boolean): void {
		const canTruncate = allowTruncate ?? !isLockHeldByLiveProcessSync(this.lockPath)
		this.history = []
		this.indexById.clear()
		this.durableSeq = 0
		this.walRecordsSinceCompaction = 0
		this.loadSnapshotWithFallbackSync()
		this.rebuildIdIndex()
		this.replayWalFileStreamingSync(this.sealedWalPath, false, canTruncate)
		this.replayWalFileStreamingSync(this.walPath, true, canTruncate)
		this.lastFingerprint = this.captureFingerprintSync()
	}

	/**
	 * Cheap O(1) `statSync` check that reloads index state ONLY if another process/window
	 * modified the snapshot or WAL files on disk. Passes `holdsLock` so lock-free readers
	 * NEVER truncate another live window's in-flight WAL append.
	 */
	syncFromDiskIfChangedSync(holdsLock = false): boolean {
		const current = this.captureFingerprintSync()
		if (
			current.snapshotSig === this.lastFingerprint.snapshotSig &&
			current.walSig === this.lastFingerprint.walSig &&
			current.sealedSig === this.lastFingerprint.sealedSig
		) {
			return false
		}
		this.recoverSync(holdsLock)
		this.externalSyncs += 1
		this.onExternalSync?.()
		return true
	}

	/**
	 * Executes a serialized, cross-process-locked ACID mutation:
	 * 1. Syncs any external changes from other VS Code windows before mutating.
	 * 2. Runs `plan(currentItems)` to compute the WAL record payload and return value.
	 * 3. Allocates the exact monotonic `seq = durableSeq + 1` and durably appends + `datasync`s
	 *    the CRC32-framed WAL record BEFORE mutating in-memory state (ACID rollback on I/O failure!).
	 * 4. Triggers sealed-WAL compaction automatically once `walRecordsSinceCompaction >= threshold`.
	 */
	async commitMutation<T>(
		plan: (items: readonly HistoryItem[]) => {
			record?: ChatIndexWalRecordPayload
			result: T
			forceCompact?: boolean
		},
		snapshotItemsProvider: () => HistoryItem[],
	): Promise<T> {
		let output!: T
		const op = this.writeChain
			.catch(() => {})
			.then(async () => {
				await withCrossProcessLock(
					this.lockPath,
					async () => {
						this.syncFromDiskIfChangedSync(true)
						const planned = plan(this.history)
						output = planned.result
						if (!planned.record) {
							return
						}

						const seq = this.durableSeq + 1
						const fullRecord: ChatIndexWalRecord = {
							...planned.record,
							seq,
							ts: Date.now(),
						}
						const line = encodeWalLine(fullRecord)

						await fs.promises.mkdir(this.rootDir, { recursive: true })
						let handle: fs.promises.FileHandle | undefined
						try {
							handle = await fs.promises.open(this.walPath, "a", 0o644)
							await handle.writeFile(line, "utf8")
							await handle.datasync()
						} finally {
							if (handle) {
								await handle.close().catch(() => {})
							}
						}

						// Commit to memory ONLY after WAL record is durably synced to disk
						this.applyRecordInMemory(fullRecord)
						this.durableSeq = seq
						this.walRecordsSinceCompaction += 1

						if (planned.forceCompact || this.walRecordsSinceCompaction >= this.compactionThreshold) {
							await this.compactLocked(snapshotItemsProvider)
						}

						this.lastFingerprint = this.captureFingerprintSync()
					},
					{ timeoutMs: this.lockTimeoutMs },
				)
			})

		this.writeChain = op.catch(() => {})
		await op
		return output
	}

	/** Performs crash-safe sealed-WAL atomic snapshot compaction + O(1) hard-link `.bak` rotation. */
	async compact(snapshotItemsProvider: () => HistoryItem[], options: { force?: boolean } = {}): Promise<boolean> {
		let compacted = false
		const op = this.writeChain
			.catch(() => {})
			.then(async () => {
				await withCrossProcessLock(
					this.lockPath,
					async () => {
						this.syncFromDiskIfChangedSync(true)
						compacted = await this.compactLocked(snapshotItemsProvider, options.force)
						this.lastFingerprint = this.captureFingerprintSync()
					},
					{ timeoutMs: this.lockTimeoutMs },
				)
			})
		this.writeChain = op.catch(() => {})
		await op
		return compacted
	}

	async flush(): Promise<void> {
		await this.writeChain.catch(() => {})
	}

	private captureFingerprintSync(): DiskFingerprint {
		return {
			snapshotSig: statSignatureSync(this.snapshotPath),
			walSig: statSignatureSync(this.walPath),
			sealedSig: statSignatureSync(this.sealedWalPath),
		}
	}

	private rebuildIdIndex(): void {
		this.indexById.clear()
		for (const item of this.history) {
			if (item && typeof item.id === "string") {
				this.indexById.set(item.id, item)
			}
		}
	}

	private async compactLocked(snapshotItemsProvider: () => HistoryItem[], bypassDiskPreflight = false): Promise<boolean> {
		await fs.promises.mkdir(this.rootDir, { recursive: true })

		// Disk-space preflight circuit breaker (ADR-0003 / PM-001)
		if (!bypassDiskPreflight && this.minFreeDiskBytes > 0) {
			const free = await diskFreeBytes(this.rootDir)
			if (free !== undefined && free < this.minFreeDiskBytes) {
				this.compactionSkippedLowDisk += 1
				Logger.warn(
					`[ChatIndexWal] Skipping snapshot compaction due to low disk space (${free} B free < ${this.minFreeDiskBytes} B floor)`,
				)
				return false
			}
		}

		// 1. Seal active WAL before snapshot write so crashes mid-compaction preserve all committed ops
		if (fs.existsSync(this.walPath)) {
			if (fs.existsSync(this.sealedWalPath)) {
				const activeBytes = await fs.promises.readFile(this.walPath)
				if (activeBytes.length > 0) {
					await fs.promises.appendFile(this.sealedWalPath, activeBytes)
				}
				await fs.promises.unlink(this.walPath).catch(() => {})
			} else {
				await fs.promises.rename(this.walPath, this.sealedWalPath)
			}
			await fsyncDir(this.rootDir)
		}

		// 2. O(1) hard-link backup rotation of existing primary snapshot
		if (fs.existsSync(this.snapshotPath)) {
			await atomicBackupExisting(this.snapshotPath, this.snapshotBackupPath)
		}

		// 3. Serialize & atomically write HCS1 SHA-256 verified snapshot with exact durableSeq
		const payload: IndexSnapshotPayload = {
			version: SNAPSHOT_VERSION,
			seq: this.durableSeq,
			updatedAt: Date.now(),
			items: snapshotItemsProvider(),
		}
		const raw = Buffer.from(JSON.stringify(payload), "utf8")
		const encoded = encodeShardEnvelopeSync(raw)
		await atomicWriteFile(this.snapshotPath, encoded.data)

		// 4. Remove sealed WAL after snapshot is durable on disk
		if (fs.existsSync(this.sealedWalPath)) {
			await fs.promises.unlink(this.sealedWalPath).catch(() => {})
			await fsyncDir(this.rootDir)
		}

		this.walRecordsSinceCompaction = 0
		this.compactions += 1
		return true
	}

	private loadSnapshotWithFallbackSync(): void {
		const tryLoad = (filePath: string): IndexSnapshotPayload | undefined => {
			if (!fs.existsSync(filePath)) {
				return undefined
			}
			const rawBytes = fs.readFileSync(filePath)
			const decoded = decodeShardEnvelopeSync(rawBytes)
			const parsed = JSON.parse(decoded.raw.toString("utf8")) as Partial<IndexSnapshotPayload>
			if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
				throw new Error("Invalid snapshot structure")
			}
			return {
				version: typeof parsed.version === "number" ? parsed.version : SNAPSHOT_VERSION,
				seq: typeof parsed.seq === "number" && Number.isFinite(parsed.seq) ? parsed.seq : 0,
				updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
				items: parsed.items as HistoryItem[],
			}
		}

		if (fs.existsSync(this.snapshotPath)) {
			try {
				const primary = tryLoad(this.snapshotPath)
				if (primary) {
					this.history = primary.items
					this.durableSeq = primary.seq
					return
				}
			} catch (error) {
				Logger.warn("[ChatIndexWal] Primary index snapshot corrupt, quarantining and trying backup:", error)
				if (quarantineCorruptFileSync(this.snapshotPath)) {
					this.quarantinedFiles += 1
				}
			}
		}

		if (fs.existsSync(this.snapshotBackupPath)) {
			try {
				const backup = tryLoad(this.snapshotBackupPath)
				if (backup) {
					this.history = backup.items
					this.durableSeq = backup.seq
				}
			} catch (error) {
				Logger.warn("[ChatIndexWal] Backup index snapshot corrupt, quarantining:", error)
				if (quarantineCorruptFileSync(this.snapshotBackupPath)) {
					this.quarantinedFiles += 1
				}
			}
		}
	}

	private replayWalFileStreamingSync(filePath: string, countTowardActiveWal: boolean, allowTruncate: boolean): void {
		streamReplayWalFileSync(filePath, countTowardActiveWal, allowTruncate, {
			getDurableSeq: () => this.durableSeq,
			onRecord: (record) => {
				this.applyRecordInMemory(record)
				this.durableSeq = record.seq
				this.replayedRecords += 1
			},
			onActiveWalRecord: () => {
				this.walRecordsSinceCompaction += 1
			},
			onCorruptRecord: () => {
				this.corruptWalRecords += 1
			},
			onTruncatedTail: (lostBytes) => {
				this.truncatedTornTailBytes += lostBytes
			},
		})
	}

	private applyRecordInMemory(record: ChatIndexWalRecord): void {
		switch (record.op) {
			case "upsert": {
				const drop = new Set(record.evictedIds ?? [])
				drop.add(record.item.id)
				const filtered = this.history.filter((h) => !drop.has(h.id))
				filtered.unshift(record.item)
				this.history = filtered
				for (const evictedId of drop) {
					this.indexById.delete(evictedId)
				}
				this.indexById.set(record.item.id, record.item)
				break
			}
			case "favorite": {
				const target = this.indexById.get(record.id)
				if (target) {
					target.isFavorited = record.isFavorited
				}
				break
			}
			case "size": {
				const target = this.indexById.get(record.id)
				if (target) {
					target.size = record.size
				}
				break
			}
			case "delete": {
				const drop = new Set(record.ids)
				this.history = this.history.filter((h) => !drop.has(h.id))
				for (const id of drop) {
					this.indexById.delete(id)
				}
				break
			}
			case "clear": {
				this.history = []
				this.indexById.clear()
				break
			}
		}
	}
}
