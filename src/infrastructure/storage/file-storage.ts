/** [LAYER: INFRASTRUCTURE] */
import * as crypto from "node:crypto"
import * as fs from "node:fs"
import * as path from "node:path"
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import { Logger } from "@infrastructure/logger"

interface KeyValueChangeEvent {
	key: string
}

export interface KeyValueStore<TValue = unknown> {
	get<T = TValue>(key: string): T | undefined
	get<T = TValue>(key: string, defaultValue: T): T
	update(key: string, value: TValue | undefined): Promise<void>
	updateBatch(entries: Record<string, TValue | undefined>): Promise<void>
	clear(): Promise<void>
	flush(): Promise<void>
	keys(): readonly string[]
	getAll(): Record<string, TValue>
	onDidChange(listener: (event: KeyValueChangeEvent) => void): () => void
}

interface FileStorageOptions {
	/** POSIX file mode applied when persisting (e.g. 0o600 for secrets). */
	fileMode?: number
	/** Number of retries for transient filesystem rename locks (EBUSY/EPERM/EAGAIN). Defaults to 3. */
	renameRetries?: number
}

const TRANSIENT_FS_ERRORS = new Set(["EBUSY", "EPERM", "EAGAIN", "ENFILE", "EMFILE"])
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"])

function createNullProtoMap<T>(): Record<string, T> {
	return Object.create(null) as Record<string, T>
}

function assertSafeKey(key: string): void {
	if (!key || FORBIDDEN_KEYS.has(key)) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Invalid storage key: "${key}"`)
	}
}

/**
 * Validates JSON serializability and returns a deep-cloned value, ensuring unserializable
 * values (e.g. BigInt, circular structures) fail BEFORE mutating internal storage cache.
 */
function sanitizeAndClone<T>(key: string, value: T): T {
	let serialized: string | undefined
	try {
		serialized = JSON.stringify(value)
	} catch (error) {
		throw new RpcError(
			RpcErrorCode.INVALID_ARGUMENT,
			`Value for storage key "${key}" is not JSON-serializable: ${error instanceof Error ? error.message : String(error)}`,
		)
	}
	if (serialized === undefined) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Value for storage key "${key}" cannot be serialized to JSON`)
	}
	return JSON.parse(serialized) as T
}

function cloneForRead<T>(value: T): T {
	if (value === null || typeof value !== "object") {
		return value
	}
	return structuredClone(value)
}

/**
 * Crash-durable, write-serialized JSON key-value store with write coalescing,
 * prototype-pollution immunity, pre-mutation JSON validation, deep-clone cache isolation,
 * transient rename retry, and corruption quarantine.
 */
export class FileStorage<TValue = unknown> implements KeyValueStore<TValue> {
	private cache: Record<string, TValue> = createNullProtoMap<TValue>()
	private lastPersistedCache: Record<string, TValue> = createNullProtoMap<TValue>()
	private listeners = new Set<(event: KeyValueChangeEvent) => void>()

	private targetVersion = 0
	private persistedVersion = 0
	private tempCounter = 0
	private activeFlush: Promise<void> | null = null
	private readonly renameRetries: number

	constructor(
		public readonly filePath: string,
		private readonly options: FileStorageOptions = {},
	) {
		this.renameRetries = Math.max(0, options.renameRetries ?? 3)
		this.loadFromDiskSync()
	}

	get<T = TValue>(key: string): T | undefined
	get<T = TValue>(key: string, defaultValue: T): T
	get<T = TValue>(key: string, defaultValue?: T): T | undefined {
		if (!Object.hasOwn(this.cache, key)) {
			return defaultValue
		}
		const value = this.cache[key]
		return value !== undefined ? cloneForRead(value as unknown as T) : defaultValue
	}

	async update(key: string, value: TValue | undefined): Promise<void> {
		return this.updateBatch({ [key]: value })
	}

	async updateBatch(entries: Record<string, TValue | undefined>): Promise<void> {
		// Validate & clone ALL entries before mutating `this.cache` (all-or-nothing atomicity).
		const prepared: Array<[string, TValue | undefined]> = []
		for (const [key, value] of Object.entries(entries)) {
			assertSafeKey(key)
			if (value === undefined) {
				prepared.push([key, undefined])
			} else {
				prepared.push([key, sanitizeAndClone(key, value)])
			}
		}

		const changedKeys: string[] = []
		for (const [key, value] of prepared) {
			if (value === undefined) {
				if (Object.hasOwn(this.cache, key)) {
					delete this.cache[key]
					changedKeys.push(key)
				}
			} else {
				this.cache[key] = value
				changedKeys.push(key)
			}
		}

		if (changedKeys.length === 0) {
			return this.flush()
		}

		const requiredVersion = ++this.targetVersion
		await this.scheduleFlush(requiredVersion)
		this.notifyListeners(changedKeys)
	}

	async clear(): Promise<void> {
		const existingKeys = Object.keys(this.cache)
		if (existingKeys.length === 0) {
			return this.flush()
		}

		this.cache = createNullProtoMap<TValue>()
		const requiredVersion = ++this.targetVersion
		await this.scheduleFlush(requiredVersion)
		this.notifyListeners(existingKeys)
	}

	async flush(): Promise<void> {
		if (this.activeFlush) {
			await this.activeFlush
		}
		if (this.persistedVersion < this.targetVersion) {
			await this.scheduleFlush(this.targetVersion)
		}
	}

	keys(): readonly string[] {
		return Object.keys(this.cache)
	}

	getAll(): Record<string, TValue> {
		const copy: Record<string, TValue> = {}
		for (const [key, value] of Object.entries(this.cache)) {
			copy[key] = cloneForRead(value)
		}
		return copy
	}

	onDidChange(listener: (event: KeyValueChangeEvent) => void): () => void {
		this.listeners.add(listener)
		return () => {
			this.listeners.delete(listener)
		}
	}

	private notifyListeners(keys: string[]): void {
		for (const key of keys) {
			for (const listener of this.listeners) {
				try {
					listener({ key })
				} catch {
					// Never allow subscriber errors to break storage updates.
				}
			}
		}
	}

	private async scheduleFlush(requiredVersion: number): Promise<void> {
		while (this.persistedVersion < requiredVersion) {
			if (!this.activeFlush) {
				this.activeFlush = this.runFlushLoop().finally(() => {
					this.activeFlush = null
				})
			}
			await this.activeFlush
		}
	}

	private async runFlushLoop(): Promise<void> {
		while (this.persistedVersion < this.targetVersion) {
			const snapshotVersion = this.targetVersion
			const snapshotCopy = this.cloneNullProtoCache(this.cache)
			const payload = `${JSON.stringify(snapshotCopy, null, 2)}\n`
			try {
				await this.writeAtomically(payload)
				this.lastPersistedCache = snapshotCopy
				this.persistedVersion = snapshotVersion
			} catch (error) {
				// ACID rollback: restore in-memory cache to the last durably persisted snapshot
				// so failed disk writes never leave ghost unpersisted state in memory.
				this.cache = this.cloneNullProtoCache(this.lastPersistedCache)
				this.targetVersion = this.persistedVersion
				throw error
			}
		}
	}

	private cloneNullProtoCache(source: Record<string, TValue>): Record<string, TValue> {
		const copy = createNullProtoMap<TValue>()
		for (const [key, value] of Object.entries(source)) {
			copy[key] = cloneForRead(value)
		}
		return copy
	}

	private async writeAtomically(payload: string): Promise<void> {
		const dir = path.dirname(this.filePath)
		await fs.promises.mkdir(dir, { recursive: true })

		const uniqueSuffix = `${process.pid}.${++this.tempCounter}.${crypto.randomBytes(4).toString("hex")}`
		const tempPath = `${this.filePath}.${uniqueSuffix}.tmp`

		try {
			const handle = await fs.promises.open(tempPath, "w", this.options.fileMode ?? 0o666)
			try {
				await handle.writeFile(payload, "utf8")
				await handle.datasync()
			} finally {
				await handle.close()
			}

			if (this.options.fileMode !== undefined && process.platform !== "win32") {
				await fs.promises.chmod(tempPath, this.options.fileMode)
			}

			await this.renameWithRetry(tempPath, this.filePath)
		} catch (error) {
			await fs.promises.rm(tempPath, { force: true }).catch(() => {})
			throw error
		}
	}

	private async renameWithRetry(fromPath: string, toPath: string): Promise<void> {
		let attempt = 0
		while (true) {
			try {
				await fs.promises.rename(fromPath, toPath)
				return
			} catch (error) {
				const code = (error as NodeJS.ErrnoException)?.code
				if (code && TRANSIENT_FS_ERRORS.has(code) && attempt < this.renameRetries) {
					attempt++
					await new Promise((resolve) => setTimeout(resolve, 10 * 2 ** (attempt - 1)))
					continue
				}
				throw error
			}
		}
	}

	private loadFromDiskSync(): void {
		if (!fs.existsSync(this.filePath)) {
			return
		}
		if (this.options.fileMode !== undefined && process.platform !== "win32") {
			try {
				fs.chmodSync(this.filePath, this.options.fileMode)
			} catch {
				// Best-effort permission tightening on pre-existing files.
			}
		}
		try {
			const raw = fs.readFileSync(this.filePath, "utf8")
			if (raw.trim().length === 0) {
				this.cache = createNullProtoMap<TValue>()
				this.lastPersistedCache = createNullProtoMap<TValue>()
				return
			}
			const parsed = JSON.parse(raw)
			if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
				const clean = createNullProtoMap<TValue>()
				for (const [key, value] of Object.entries(parsed as Record<string, TValue>)) {
					if (!FORBIDDEN_KEYS.has(key)) {
						clean[key] = value
					}
				}
				this.cache = clean
				this.lastPersistedCache = this.cloneNullProtoCache(clean)
				return
			}
			this.quarantineCorruptFile("root JSON value was not an object")
		} catch (error) {
			this.quarantineCorruptFile(error instanceof Error ? error.message : String(error))
		}
	}

	private quarantineCorruptFile(reason: string): void {
		this.cache = createNullProtoMap<TValue>()
		this.lastPersistedCache = createNullProtoMap<TValue>()
		const backupPath = `${this.filePath}.corrupt.${Date.now()}`
		try {
			fs.renameSync(this.filePath, backupPath)
			Logger.warn(`[FileStorage] Quarantined corrupt storage file to ${backupPath} (${reason})`)
		} catch {
			Logger.warn(`[FileStorage] Failed to load or quarantine corrupt storage file ${this.filePath} (${reason})`)
		}
	}
}
