/** [LAYER: CORE] */
import type { IHeav3nsRuntimeClient } from "@domain/runtime-types"
import { createUserTaskMessage } from "@core/runtime/eventTranslator"
import type { DietCodeMessage, HistoryItem } from "@domain/messages-dietcode"
import type { IStorageContext } from "@domain/interfaces/index"

const GLOBAL_HISTORY_STATE_KEY = "taskHistory"
const GLOBAL_MESSAGES_KEY_PREFIX = "taskMessages:"
const inFlightMigrations = new WeakMap<IStorageContext, Promise<void>>()

function buildGlobalMessagesKey(taskId: string): string {
	return `${GLOBAL_MESSAGES_KEY_PREFIX}${taskId}`
}

/**
 * Returns the merged list of recent chat metadata from the sharded `ChatHistoryStore`,
 * seamlessly including any not-yet-migrated legacy `globalState.taskHistory` entries.
 */
export function listTaskHistoryFromStorage(storage: IStorageContext): HistoryItem[] {
	const primary = storage.chatHistory.listHistory()
	const legacy = storage.globalState.get<HistoryItem[]>(GLOBAL_HISTORY_STATE_KEY)
	if (!Array.isArray(legacy) || legacy.length === 0) {
		return primary
	}

	const seen = new Set(primary.map((item) => item.id))
	const merged = [...primary]
	for (const item of legacy) {
		if (item && typeof item.id === "string" && !seen.has(item.id)) {
			seen.add(item.id)
			merged.push({ ...item })
		}
	}
	return merged
}

/**
 * Lazily migrates legacy `globalState.taskHistory` and `workspaceState.taskMessages:*`
 * entries into the sharded, compressed, WAL-backed `ChatHistoryStore`, then clears the
 * bloated legacy keys so `globalState.json` and `workspaceState.json` stay lean.
 * Serialized per `IStorageContext` via single-flight deduplication so concurrent calls never race.
 */
async function migrateLegacyHistoryIfNeeded(storage: IStorageContext): Promise<void> {
	const existingFlight = inFlightMigrations.get(storage)
	if (existingFlight) {
		await existingFlight
		return
	}

	const legacy = storage.globalState.get<HistoryItem[]>(GLOBAL_HISTORY_STATE_KEY)
	if (!Array.isArray(legacy) || legacy.length === 0) {
		return
	}

	const migration = (async () => {
		const latestLegacy = storage.globalState.get<HistoryItem[]>(GLOBAL_HISTORY_STATE_KEY)
		if (!Array.isArray(latestLegacy) || latestLegacy.length === 0) {
			return
		}

		// Insert oldest -> newest so newest ends up at index 0
		const orderedOldestFirst = [...latestLegacy].reverse()
		const existingIds = new Set(storage.chatHistory.listHistory().map((item) => item.id))

		for (const item of orderedOldestFirst) {
			if (!item || typeof item.id !== "string" || !item.id.trim()) {
				continue
			}
			const legacyKey = buildGlobalMessagesKey(item.id)
			const legacyMsgs = storage.workspaceState.get<DietCodeMessage[]>(legacyKey)
			if (Array.isArray(legacyMsgs) && !storage.chatHistory.hasMessages(item.id)) {
				try {
					await storage.chatHistory.putMessages(item.id, legacyMsgs)
					await storage.workspaceState.update(legacyKey, undefined)
				} catch {
					// Ignore malformed legacy IDs
				}
			}
			if (!existingIds.has(item.id)) {
				try {
					await storage.chatHistory.upsertHistoryItem(item)
					existingIds.add(item.id)
				} catch {
					// Ignore malformed legacy items
				}
			}
		}

		await storage.globalState.update(GLOBAL_HISTORY_STATE_KEY, undefined)
	})().finally(() => {
		if (inFlightMigrations.get(storage) === migration) {
			inFlightMigrations.delete(storage)
		}
	})

	inFlightMigrations.set(storage, migration)
	await migration
}

/**
 * Persists a chat's transcript messages into its sharded, winner-take-all compressed
 * file in `ChatHistoryStore`, returning the stored on-disk byte size.
 * Also removes any leftover bloated legacy `workspaceState` key for `taskId`.
 */
export async function saveTaskMessagesInStorage(
	storage: IStorageContext,
	taskId: string,
	messages: DietCodeMessage[],
	options?: { skipWalSizeSync?: boolean },
): Promise<number> {
	const { storedBytes } = await storage.chatHistory.putMessages(taskId, messages, options)
	const legacyKey = buildGlobalMessagesKey(taskId)
	if (storage.workspaceState.get(legacyKey) !== undefined) {
		await storage.workspaceState.update(legacyKey, undefined)
	}
	return storedBytes
}

/**
 * Loads a chat's transcript messages via the O(1) bounded LRU cache / lazy shard reader.
 * Transparently migrates legacy `workspaceState.taskMessages:<id>` transcripts on first read.
 */
async function loadTaskMessagesFromStorage(
	storage: IStorageContext,
	taskId: string,
): Promise<DietCodeMessage[] | undefined> {
	const existing = await storage.chatHistory.getMessages(taskId)
	if (existing !== undefined) {
		return existing
	}

	const legacyKey = buildGlobalMessagesKey(taskId)
	const legacyMessages = storage.workspaceState.get<DietCodeMessage[]>(legacyKey)
	if (Array.isArray(legacyMessages)) {
		await storage.chatHistory.putMessages(taskId, legacyMessages)
		await storage.workspaceState.update(legacyKey, undefined)
		return legacyMessages
	}

	return undefined
}

export async function persistTaskHistoryItemInStorage(storage: IStorageContext, item: HistoryItem): Promise<void> {
	await migrateLegacyHistoryIfNeeded(storage)
	const evictedIds = await storage.chatHistory.upsertHistoryItem(item)
	for (const evictedId of evictedIds) {
		const legacyKey = buildGlobalMessagesKey(evictedId)
		if (storage.workspaceState.get(legacyKey) !== undefined) {
			await storage.workspaceState.update(legacyKey, undefined)
		}
	}
}

export async function selectTaskFromStorage(
	storage: IStorageContext,
	runtime: IHeav3nsRuntimeClient | null,
	taskId: string,
): Promise<{ item: HistoryItem; messages: DietCodeMessage[] } | undefined> {
	await migrateLegacyHistoryIfNeeded(storage)
	const found = storage.chatHistory.getHistoryItem(taskId)
	if (!found) {
		return undefined
	}
	const savedMessages = await loadTaskMessagesFromStorage(storage, taskId)
	const messages = savedMessages ?? [createUserTaskMessage(found.task, [], [], found.ts)]
	if (runtime?.isRunning()) {
		await runtime.request("conversation.select", { id: taskId }).catch(() => undefined)
	}
	const refreshedItem = storage.chatHistory.getHistoryItem(taskId) ?? found
	return { item: refreshedItem, messages }
}

export async function deleteTasksFromStorage(
	storage: IStorageContext,
	runtime: IHeav3nsRuntimeClient | null,
	taskIds: string[],
): Promise<void> {
	await migrateLegacyHistoryIfNeeded(storage)
	await storage.chatHistory.deleteTasks(taskIds)
	for (const id of taskIds) {
		const legacyKey = buildGlobalMessagesKey(id)
		if (storage.workspaceState.get(legacyKey) !== undefined) {
			await storage.workspaceState.update(legacyKey, undefined)
		}
	}
	if (runtime?.isRunning()) {
		for (const id of taskIds) {
			await runtime.request("conversation.delete", { id }).catch(() => undefined)
		}
	}
}

export async function toggleTaskFavoriteInStorage(
	storage: IStorageContext,
	taskId: string,
	isFavorited: boolean,
): Promise<void> {
	await migrateLegacyHistoryIfNeeded(storage)
	await storage.chatHistory.toggleFavorite(taskId, isFavorited)
}
