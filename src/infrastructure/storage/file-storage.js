/** [LAYER: INFRASTRUCTURE] */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { cloneValueSafe as cloneForRead, subscribeSetListener } from "@plumbing/clone";
import { Logger } from "@infrastructure/logger";
const TRANSIENT_FS_ERRORS = new Set(["EBUSY", "EPERM", "EAGAIN", "ENFILE", "EMFILE"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
function createNullProtoMap() {
    return Object.create(null);
}
function assertSafeKey(key) {
    if (!key || FORBIDDEN_KEYS.has(key)) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Invalid storage key: "${key}"`);
    }
}
/**
 * Validates JSON serializability and returns a deep-cloned value, ensuring unserializable
 * values (e.g. BigInt, circular structures) fail BEFORE mutating internal storage cache.
 */
function sanitizeAndClone(key, value) {
    let serialized;
    try {
        serialized = JSON.stringify(value);
    }
    catch (error) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Value for storage key "${key}" is not JSON-serializable: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (serialized === undefined) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Value for storage key "${key}" cannot be serialized to JSON`);
    }
    return JSON.parse(serialized);
}
/**
 * Crash-durable, write-serialized JSON key-value store with write coalescing,
 * prototype-pollution immunity, pre-mutation JSON validation, deep-clone cache isolation,
 * transient rename retry, and corruption quarantine.
 */
export class FileStorage {
    filePath;
    options;
    cache = createNullProtoMap();
    lastPersistedCache = createNullProtoMap();
    listeners = new Set();
    targetVersion = 0;
    persistedVersion = 0;
    tempCounter = 0;
    activeFlush = null;
    renameRetries;
    constructor(filePath, options = {}) {
        this.filePath = filePath;
        this.options = options;
        this.renameRetries = Math.max(0, options.renameRetries ?? 3);
        this.loadFromDiskSync();
    }
    get(key, defaultValue) {
        if (!Object.hasOwn(this.cache, key)) {
            return defaultValue;
        }
        const value = this.cache[key];
        return value !== undefined ? cloneForRead(value) : defaultValue;
    }
    async update(key, value) {
        return this.updateBatch({ [key]: value });
    }
    async updateBatch(entries) {
        // Validate & clone ALL entries before mutating `this.cache` (all-or-nothing atomicity).
        const prepared = [];
        for (const [key, value] of Object.entries(entries)) {
            assertSafeKey(key);
            if (value === undefined) {
                prepared.push([key, undefined]);
            }
            else {
                prepared.push([key, sanitizeAndClone(key, value)]);
            }
        }
        const changedKeys = [];
        for (const [key, value] of prepared) {
            if (value === undefined) {
                if (Object.hasOwn(this.cache, key)) {
                    delete this.cache[key];
                    changedKeys.push(key);
                }
            }
            else {
                this.cache[key] = value;
                changedKeys.push(key);
            }
        }
        if (changedKeys.length === 0) {
            return this.flush();
        }
        const requiredVersion = ++this.targetVersion;
        await this.scheduleFlush(requiredVersion);
        this.notifyListeners(changedKeys);
    }
    async clear() {
        const existingKeys = Object.keys(this.cache);
        if (existingKeys.length === 0) {
            return this.flush();
        }
        this.cache = createNullProtoMap();
        const requiredVersion = ++this.targetVersion;
        await this.scheduleFlush(requiredVersion);
        this.notifyListeners(existingKeys);
    }
    async flush() {
        if (this.activeFlush) {
            await this.activeFlush;
        }
        if (this.persistedVersion < this.targetVersion) {
            await this.scheduleFlush(this.targetVersion);
        }
    }
    keys() {
        return Object.keys(this.cache);
    }
    getAll() {
        const copy = {};
        for (const [key, value] of Object.entries(this.cache)) {
            copy[key] = cloneForRead(value);
        }
        return copy;
    }
    onDidChange(listener) {
        return subscribeSetListener(this.listeners, listener);
    }
    notifyListeners(keys) {
        for (const key of keys) {
            for (const listener of this.listeners) {
                try {
                    listener({ key });
                }
                catch {
                    // Never allow subscriber errors to break storage updates.
                }
            }
        }
    }
    async scheduleFlush(requiredVersion) {
        while (this.persistedVersion < requiredVersion) {
            if (!this.activeFlush) {
                this.activeFlush = this.runFlushLoop().finally(() => {
                    this.activeFlush = null;
                });
            }
            await this.activeFlush;
        }
    }
    async runFlushLoop() {
        while (this.persistedVersion < this.targetVersion) {
            const snapshotVersion = this.targetVersion;
            const snapshotCopy = this.cloneNullProtoCache(this.cache);
            const payload = `${JSON.stringify(snapshotCopy, null, 2)}\n`;
            try {
                await this.writeAtomically(payload);
                this.lastPersistedCache = snapshotCopy;
                this.persistedVersion = snapshotVersion;
            }
            catch (error) {
                // ACID rollback: restore in-memory cache to the last durably persisted snapshot
                // so failed disk writes never leave ghost unpersisted state in memory.
                this.cache = this.cloneNullProtoCache(this.lastPersistedCache);
                this.targetVersion = this.persistedVersion;
                throw error;
            }
        }
    }
    cloneNullProtoCache(source) {
        const copy = createNullProtoMap();
        for (const [key, value] of Object.entries(source)) {
            copy[key] = cloneForRead(value);
        }
        return copy;
    }
    async writeAtomically(payload) {
        const dir = path.dirname(this.filePath);
        await fs.promises.mkdir(dir, { recursive: true });
        const uniqueSuffix = `${process.pid}.${++this.tempCounter}.${crypto.randomBytes(4).toString("hex")}`;
        const tempPath = `${this.filePath}.${uniqueSuffix}.tmp`;
        try {
            const handle = await fs.promises.open(tempPath, "w", this.options.fileMode ?? 0o666);
            try {
                await handle.writeFile(payload, "utf8");
                await handle.datasync();
            }
            finally {
                await handle.close();
            }
            if (this.options.fileMode !== undefined && process.platform !== "win32") {
                await fs.promises.chmod(tempPath, this.options.fileMode);
            }
            await this.renameWithRetry(tempPath, this.filePath);
        }
        catch (error) {
            await fs.promises.rm(tempPath, { force: true }).catch(() => { });
            throw error;
        }
    }
    async renameWithRetry(fromPath, toPath) {
        let attempt = 0;
        while (true) {
            try {
                await fs.promises.rename(fromPath, toPath);
                return;
            }
            catch (error) {
                const code = error?.code;
                if (code && TRANSIENT_FS_ERRORS.has(code) && attempt < this.renameRetries) {
                    attempt++;
                    await new Promise((resolve) => setTimeout(resolve, 10 * 2 ** (attempt - 1)));
                    continue;
                }
                throw error;
            }
        }
    }
    loadFromDiskSync() {
        if (!fs.existsSync(this.filePath)) {
            return;
        }
        if (this.options.fileMode !== undefined && process.platform !== "win32") {
            try {
                fs.chmodSync(this.filePath, this.options.fileMode);
            }
            catch {
                // Best-effort permission tightening on pre-existing files.
            }
        }
        try {
            const raw = fs.readFileSync(this.filePath, "utf8");
            if (raw.trim().length === 0) {
                this.cache = createNullProtoMap();
                this.lastPersistedCache = createNullProtoMap();
                return;
            }
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                const clean = createNullProtoMap();
                for (const [key, value] of Object.entries(parsed)) {
                    if (!FORBIDDEN_KEYS.has(key)) {
                        clean[key] = value;
                    }
                }
                this.cache = clean;
                this.lastPersistedCache = this.cloneNullProtoCache(clean);
                return;
            }
            this.quarantineCorruptFile("root JSON value was not an object");
        }
        catch (error) {
            this.quarantineCorruptFile(error instanceof Error ? error.message : String(error));
        }
    }
    quarantineCorruptFile(reason) {
        this.cache = createNullProtoMap();
        this.lastPersistedCache = createNullProtoMap();
        const backupPath = `${this.filePath}.corrupt.${Date.now()}`;
        try {
            fs.renameSync(this.filePath, backupPath);
            Logger.warn(`[FileStorage] Quarantined corrupt storage file to ${backupPath} (${reason})`);
        }
        catch {
            Logger.warn(`[FileStorage] Failed to load or quarantine corrupt storage file ${this.filePath} (${reason})`);
        }
    }
}
//# sourceMappingURL=file-storage.js.map