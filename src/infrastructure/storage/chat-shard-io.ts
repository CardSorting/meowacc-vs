/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs"
import * as path from "node:path"
import type { DietCodeMessage } from "@domain/messages-dietcode"
import { Logger } from "@infrastructure/logger"
import {
	atomicWriteFile,
	decodeShardEnvelope,
	quarantineCorruptFile,
	statSignatureSync,
} from "./storage-coherence"

/**
 * Low-level sharded `.chat` file reader (with `HCS1` SHA-256 verification, generation-guarded
 * ABA race protection, and automatic `.chat.bak` self-healing) and lazy `statSync`-only
 * directory metadata diff scanner.
 */

export const SHARD_EXT = ".chat"
export const SHARD_BAK_EXT = ".chat.bak"

interface DecodedShardFile {
	messages: DietCodeMessage[]
	diskBytes: Buffer
	rawBytes: number
	sha256Hex: string
}

interface ShardReadOutcome {
	messages?: DietCodeMessage[]
	diskBytesLength?: number
	rawBytes?: number
	sha256Hex?: string
	fingerprint?: string
	recoveredFromBackup: boolean
	quarantinedCount: number
	/** True when a concurrent write/delete superseded this read while disk I/O was in flight. */
	superseded: boolean
}

interface ShardDirectoryScanResult {
	sizes: Map<string, number>
	fingerprints: Map<string, string>
	totalBytes: number
	dirSig: string
	invalidatedIds: string[]
}

async function decodeShardFile(filePath: string): Promise<DecodedShardFile> {
	const diskBytes = await fs.promises.readFile(filePath)
	const decoded = await decodeShardEnvelope(diskBytes)
	const parsed = JSON.parse(decoded.raw.toString("utf8")) as unknown
	if (!Array.isArray(parsed)) {
		throw new Error("Chat transcript payload is not a JSON array")
	}
	return {
		messages: parsed as DietCodeMessage[],
		diskBytes,
		rawBytes: decoded.raw.length,
		sha256Hex: decoded.sha256Hex,
	}
}

/**
 * Reads and cryptographically verifies `objects/<safeId>.chat`, falling back to and
 * self-healing from `objects/<safeId>.chat.bak` if primary fails `HCS1` SHA-256 verification.
 *
 * Checks `isGenerationCurrent()` before any disk mutation or cache commit so an in-flight
 * cold read can NEVER quarantine, overwrite, or poison RAM state after a concurrent
 * `putMessages` or `deleteTasks` superseded it (ABA-safe).
 */
export async function readShardWithBackupFallback(params: {
	safeId: string
	primaryPath: string
	backupPath: string
	hasIndexedPrimary: boolean
	isGenerationCurrent: () => boolean
}): Promise<ShardReadOutcome> {
	const { safeId, primaryPath, backupPath, hasIndexedPrimary, isGenerationCurrent } = params
	let quarantinedCount = 0

	// 1. Attempt primary shard read & SHA-256 verification
	if (hasIndexedPrimary || fs.existsSync(primaryPath)) {
		try {
			const ok = await decodeShardFile(primaryPath)
			if (!isGenerationCurrent()) {
				return { recoveredFromBackup: false, quarantinedCount, superseded: true }
			}
			return {
				messages: ok.messages,
				diskBytesLength: ok.diskBytes.length,
				rawBytes: ok.rawBytes,
				sha256Hex: ok.sha256Hex,
				fingerprint: statSignatureSync(primaryPath),
				recoveredFromBackup: false,
				quarantinedCount,
				superseded: false,
			}
		} catch (error) {
			if (!isGenerationCurrent()) {
				return { recoveredFromBackup: false, quarantinedCount, superseded: true }
			}
			if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
				Logger.warn(`[ChatHistoryStore] Corrupt primary shard "${safeId}", quarantining and checking .bak:`, error)
				if (await quarantineCorruptFile(primaryPath)) {
					quarantinedCount += 1
				}
			}
		}
	}

	// 2. Automatic `.chat.bak` fallback & self-healing restoration
	if (isGenerationCurrent() && fs.existsSync(backupPath)) {
		try {
			const backup = await decodeShardFile(backupPath)
			if (!isGenerationCurrent()) {
				return { recoveredFromBackup: false, quarantinedCount, superseded: true }
			}
			await atomicWriteFile(primaryPath, backup.diskBytes)
			if (!isGenerationCurrent()) {
				return { recoveredFromBackup: false, quarantinedCount, superseded: true }
			}
			Logger.warn(`[ChatHistoryStore] Recovered chat shard "${safeId}" from verified .chat.bak`)
			return {
				messages: backup.messages,
				diskBytesLength: backup.diskBytes.length,
				rawBytes: backup.rawBytes,
				sha256Hex: backup.sha256Hex,
				fingerprint: statSignatureSync(primaryPath),
				recoveredFromBackup: true,
				quarantinedCount,
				superseded: false,
			}
		} catch (error) {
			if (!isGenerationCurrent()) {
				return { recoveredFromBackup: false, quarantinedCount, superseded: true }
			}
			Logger.warn(`[ChatHistoryStore] Backup shard "${safeId}.chat.bak" also corrupt, quarantining:`, error)
			if (await quarantineCorruptFile(backupPath)) {
				quarantinedCount += 1
			}
		}
	}

	return {
		recoveredFromBackup: false,
		quarantinedCount,
		superseded: !isGenerationCurrent(),
	}
}

/**
 * Lazy metadata-only scan of `objectsDir` (`statSync` only — zero payload reads!).
 * Computes the exact set of `taskId`s whose on-disk `ino:size:mtimeMs` signature changed
 * or disappeared since `prevFingerprints` so callers can selectively invalidate RAM cache.
 */
export function scanShardDirectoryMetadataSync(
	objectsDir: string,
	prevFingerprints: ReadonlyMap<string, string>,
	initial: boolean,
): ShardDirectoryScanResult {
	const sizes = new Map<string, number>()
	const fingerprints = new Map<string, string>()
	const invalidatedIds: string[] = []
	let totalBytes = 0

	let entries: fs.Dirent[]
	try {
		entries = fs.readdirSync(objectsDir, { withFileTypes: true })
	} catch {
		entries = []
	}

	for (const entry of entries) {
		if (!entry.isFile() || entry.name.startsWith(".") || !entry.name.endsWith(SHARD_EXT)) {
			continue
		}
		const taskId = entry.name.slice(0, -SHARD_EXT.length)
		if (!taskId) {
			continue
		}
		const fullPath = path.join(objectsDir, entry.name)
		try {
			const stat = fs.statSync(fullPath)
			const sig = `${stat.ino}:${stat.size}:${Math.trunc(stat.mtimeMs)}`
			sizes.set(taskId, stat.size)
			fingerprints.set(taskId, sig)
			totalBytes += stat.size

			if (!initial && prevFingerprints.get(taskId) !== sig) {
				invalidatedIds.push(taskId)
			}
		} catch {
			// Ignore disappeared file
		}
	}

	if (!initial) {
		for (const oldId of prevFingerprints.keys()) {
			if (!fingerprints.has(oldId)) {
				invalidatedIds.push(oldId)
			}
		}
	}

	return {
		sizes,
		fingerprints,
		totalBytes,
		dirSig: statSignatureSync(objectsDir),
		invalidatedIds,
	}
}
