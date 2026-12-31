/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs"
import * as path from "node:path"
import type { DietCodeMessage, HistoryItem } from "@domain/messages-dietcode"
import {
	atomicWriteFile,
	cleanupStaleTempFilesSync,
	decodeShardEnvelope,
	diskFreeBytes,
	fsyncDir,
	quarantineCorruptFile,
	validateObjectKey,
} from "./storage-coherence"

/**
 * Self-healing storage integrity auditor (`doctor`) for `ChatHistoryStore`.
 *
 * Adapted from and extending dreambees-alpha's `lookup-doctor` and `autoroll doctor --repair`:
 * - Audits every indexed `.chat` shard with `HCS1` SHA-256 verification
 * - Auto-heals corrupt primary shards from `.chat.bak` when `repair: true`
 * - Catastrophic-wipe disaster recovery: if the index is completely empty while valid
 *   verified `.chat` shards survive on disk (or when `adoptOrphans: true`), reconstructs
 *   and resurrects `HistoryItem` metadata from the shards instead of deleting user data!
 * - Detects and sweeps genuine stray orphan shards and stale `.tmp.*`/`.baklink.*` files
 */

const OBJECT_EXT = ".chat"
const OBJECT_BAK_EXT = ".chat.bak"
const MAX_SHARD_DISK_BYTES = 64 * 1024 * 1024

export interface ChatHistoryDoctorOptions {
	/** When true, repairs corrupt primaries from `.bak`, resurrects wiped indexes, and sweeps orphans/temps. */
	repair?: boolean
	/** When true, adopts valid unindexed `.chat` shards into the history index instead of deleting them. */
	adoptOrphans?: boolean
	/** Minimum age in ms for stale temp files during doctor sweep (defaults to 60_000). */
	staleTempMinAgeMs?: number
}

export interface ChatHistoryDoctorReport {
	healthy: boolean
	checkedShards: number
	corruptShards: string[]
	healedFromBackup: string[]
	resurrectedChats: string[]
	orphanShardFiles: string[]
	staleTempFilesCleaned: number
	reclaimedBytes: number
	freeDiskBytes?: number
	issues: string[]
	repaired: string[]
}

interface ChatHistoryDoctorContext {
	rootDir: string
	objectsDir: string
	listHistory(): HistoryItem[]
	reindexObjects(): void
	onShardHealed(taskId: string, newBytes: number): void
	onShardQuarantined(taskId: string): void
	onResurrectChat(item: HistoryItem): Promise<void>
}

async function decodeValidShard(
	filePath: string,
): Promise<{ messages: DietCodeMessage[]; diskBytes: number; rawBytes: Buffer } | undefined> {
	try {
		const st = await fs.promises.lstat(filePath)
		if (!st.isFile() || st.isSymbolicLink() || st.size > MAX_SHARD_DISK_BYTES) {
			return undefined
		}
		const bytes = await fs.promises.readFile(filePath)
		const decoded = await decodeShardEnvelope(bytes)
		const parsed = JSON.parse(decoded.raw.toString("utf8")) as unknown
		if (!Array.isArray(parsed)) {
			return undefined
		}
		return { messages: parsed as DietCodeMessage[], diskBytes: bytes.length, rawBytes: bytes }
	} catch {
		return undefined
	}
}

function buildResurrectedHistoryItem(
	taskId: string,
	messages: DietCodeMessage[],
	diskBytes: number,
	fallbackTs: number,
): HistoryItem {
	const taskMsg =
		messages.find((m) => m && m.say === "task" && typeof m.text === "string" && m.text.trim()) ??
		messages.find((m) => m && typeof m.text === "string" && m.text.trim())
	const earliestTs = messages.reduce((min, m) => {
		const ts = typeof m?.ts === "number" && Number.isFinite(m.ts) && m.ts > 0 ? m.ts : min
		return Math.min(min, ts)
	}, fallbackTs)

	return {
		id: taskId,
		ts: earliestTs,
		task: taskMsg?.text?.trim().slice(0, 240) || `Recovered chat (${taskId})`,
		tokensIn: 0,
		tokensOut: 0,
		totalCost: 0,
		size: diskBytes,
	}
}

export async function runChatHistoryDoctor(
	ctx: ChatHistoryDoctorContext,
	options: ChatHistoryDoctorOptions = {},
): Promise<ChatHistoryDoctorReport> {
	const repair = Boolean(options.repair)
	const staleTempMinAgeMs = options.staleTempMinAgeMs ?? 60_000

	const issues: string[] = []
	const repaired: string[] = []
	const corruptShards: string[] = []
	const healedFromBackup: string[] = []
	const resurrectedChats: string[] = []
	const orphanShardFiles: string[] = []
	let reclaimedBytes = 0
	let staleTempFilesCleaned = 0

	const freeBytes = await diskFreeBytes(ctx.rootDir)
	const history = ctx.listHistory()
	const indexedIds = new Set(history.map((item) => item.id))
	const disasterRecoveryMode = Boolean(options.adoptOrphans) || history.length === 0

	if (repair) {
		staleTempFilesCleaned =
			cleanupStaleTempFilesSync(ctx.rootDir, staleTempMinAgeMs) +
			cleanupStaleTempFilesSync(ctx.objectsDir, staleTempMinAgeMs)
		if (staleTempFilesCleaned > 0) {
			repaired.push(`Swept ${staleTempFilesCleaned} stale temporary file(s)`)
		}
	}

	let entries: fs.Dirent[] = []
	try {
		entries = fs.readdirSync(ctx.objectsDir, { withFileTypes: true })
	} catch {
		entries = []
	}

	// 1. Inspect unindexed `.chat` and `.chat.bak` files:
	//    - In disaster recovery mode (empty index) or `adoptOrphans: true`, resurrect valid chats!
	//    - Otherwise, detect and (when repairing) sweep genuine stray orphans.
	const unindexedPrimaryFiles: Array<{ ownerId: string; name: string; fullPath: string }> = []
	const unindexedBackupFiles: Array<{ ownerId: string; name: string; fullPath: string }> = []

	for (const entry of entries) {
		if (!entry.isFile() || entry.name.startsWith(".")) {
			continue
		}
		if (entry.name.endsWith(OBJECT_BAK_EXT)) {
			const ownerId = entry.name.slice(0, -OBJECT_BAK_EXT.length)
			if (ownerId && !indexedIds.has(ownerId)) {
				unindexedBackupFiles.push({ ownerId, name: entry.name, fullPath: path.join(ctx.objectsDir, entry.name) })
			}
		} else if (entry.name.endsWith(OBJECT_EXT)) {
			const ownerId = entry.name.slice(0, -OBJECT_EXT.length)
			if (ownerId && !indexedIds.has(ownerId)) {
				unindexedPrimaryFiles.push({ ownerId, name: entry.name, fullPath: path.join(ctx.objectsDir, entry.name) })
			}
		}
	}

	let unlinkedOrphans = false
	const resurrectedSet = new Set<string>()

	if (disasterRecoveryMode && unindexedPrimaryFiles.length > 0) {
		const candidates: Array<{ item: HistoryItem; ownerId: string; name: string; fullPath: string }> = []
		for (const file of unindexedPrimaryFiles) {
			let safeId: string
			try {
				safeId = validateObjectKey(file.ownerId)
			} catch {
				orphanShardFiles.push(file.name)
				issues.push(`Invalid orphan shard filename: ${file.name}`)
				continue
			}

			const decoded = await decodeValidShard(file.fullPath)
			if (decoded) {
				issues.push(`Unindexed valid chat shard "${safeId}" can be resurrected into index`)
				if (repair) {
					const stat = await fs.promises.stat(file.fullPath).catch(() => undefined)
					const item = buildResurrectedHistoryItem(
						safeId,
						decoded.messages,
						decoded.diskBytes,
						Math.trunc(stat?.mtimeMs ?? Date.now()),
					)
					candidates.push({ item, ownerId: safeId, name: file.name, fullPath: file.fullPath })
				} else {
					orphanShardFiles.push(file.name)
				}
			} else {
				orphanShardFiles.push(file.name)
				issues.push(`Corrupt unindexed shard file: ${file.name}`)
				if (repair) {
					await quarantineCorruptFile(file.fullPath)
					repaired.push(`Quarantined corrupt unindexed shard ${file.name}`)
				}
			}
		}

		// Resurrect oldest -> newest so newest appears first in history
		candidates.sort((a, b) => a.item.ts - b.item.ts)
		for (const candidate of candidates) {
			await ctx.onResurrectChat(candidate.item)
			indexedIds.add(candidate.ownerId)
			resurrectedSet.add(candidate.ownerId)
			resurrectedChats.push(candidate.ownerId)
			repaired.push(`Resurrected chat "${candidate.ownerId}" from verified shard (${candidate.item.size ?? 0} B)`)
		}
	} else {
		for (const file of unindexedPrimaryFiles) {
			orphanShardFiles.push(file.name)
			issues.push(`Orphan shard file not referenced by history index: ${file.name}`)
			if (repair) {
				try {
					const stat = await fs.promises.stat(file.fullPath)
					await fs.promises.unlink(file.fullPath)
					reclaimedBytes += stat.size
					unlinkedOrphans = true
					repaired.push(`Removed orphan shard ${file.name} (${stat.size} B)`)
				} catch {
					// Ignore disappeared orphan
				}
			}
		}
	}

	for (const bak of unindexedBackupFiles) {
		if (resurrectedSet.has(bak.ownerId)) {
			continue
		}
		orphanShardFiles.push(bak.name)
		issues.push(`Orphan backup shard file not referenced by history index: ${bak.name}`)
		if (repair) {
			try {
				const stat = await fs.promises.stat(bak.fullPath)
				await fs.promises.unlink(bak.fullPath)
				reclaimedBytes += stat.size
				unlinkedOrphans = true
				repaired.push(`Removed orphan backup shard ${bak.name} (${stat.size} B)`)
			} catch {
				// Ignore disappeared orphan
			}
		}
	}

	if (unlinkedOrphans) {
		await fsyncDir(ctx.objectsDir)
	}

	// 2. Cryptographically verify every indexed shard (and auto-heal from `.chat.bak` when repairing)
	let checkedShards = 0
	for (const item of ctx.listHistory()) {
		const primaryPath = path.join(ctx.objectsDir, `${item.id}${OBJECT_EXT}`)
		const backupPath = path.join(ctx.objectsDir, `${item.id}${OBJECT_BAK_EXT}`)
		const primaryExists = fs.existsSync(primaryPath)
		const backupExists = fs.existsSync(backupPath)

		if (!primaryExists && !backupExists) {
			continue
		}
		checkedShards += 1

		const primaryValid = primaryExists ? Boolean(await decodeValidShard(primaryPath)) : false
		if (primaryValid) {
			continue
		}

		corruptShards.push(item.id)
		issues.push(`Chat shard "${item.id}" failed HCS1 SHA-256 integrity verification`)

		if (!repair) {
			continue
		}

		if (primaryExists) {
			await quarantineCorruptFile(primaryPath)
			ctx.onShardQuarantined(item.id)
		}

		const validBackup = backupExists ? await decodeValidShard(backupPath) : undefined
		if (validBackup) {
			const backupBytes = validBackup.rawBytes
			await atomicWriteFile(primaryPath, backupBytes)
			ctx.onShardHealed(item.id, backupBytes.length)
			healedFromBackup.push(item.id)
			repaired.push(`Healed shard "${item.id}" from verified .chat.bak (${backupBytes.length} B)`)
		} else if (backupExists) {
			await quarantineCorruptFile(backupPath)
			repaired.push(`Quarantined unrecoverable primary and backup shards for "${item.id}"`)
		} else {
			repaired.push(`Quarantined corrupt shard "${item.id}" (no .chat.bak available)`)
		}
	}

	if (repair) {
		ctx.reindexObjects()
	}

	const unresolvedCorruption = repair
		? corruptShards.filter((id) => !healedFromBackup.includes(id)).length
		: corruptShards.length
	const unresolvedOrphans = repair ? 0 : orphanShardFiles.length
	const healthy = unresolvedCorruption === 0 && unresolvedOrphans === 0

	return {
		healthy,
		checkedShards,
		corruptShards,
		healedFromBackup,
		resurrectedChats,
		orphanShardFiles,
		staleTempFilesCleaned,
		reclaimedBytes,
		freeDiskBytes: freeBytes,
		issues,
		repaired,
	}
}
