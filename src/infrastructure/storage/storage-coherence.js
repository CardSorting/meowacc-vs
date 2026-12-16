/** [LAYER: INFRASTRUCTURE] */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";
import * as zlib from "node:zlib";
import { RpcError, RpcErrorCode } from "@plumbing/errors";
export { isLockHeldByLiveProcessSync, withCrossProcessLock, } from "./cross-process-lock";
/**
 * Storage coherence, crash-safe atomic file persistence, parent-directory fsync,
 * O(1) hard-link backup rotation, filesystem free-space preflight, orphan temp-file
 * sweeping, IEEE CRC32, and HCS1 SHA-256 integrity-verified winner-take-all compression.
 *
 * Adapted from and extending dreambees-alpha's `r2_coherence.rs` and `compression.rs`.
 */
const gzipAsync = promisify(zlib.gzip);
const gunzipAsync = promisify(zlib.gunzip);
const TRANSIENT_FS_ERRORS = new Set(["EBUSY", "EPERM", "EAGAIN", "ENFILE", "EMFILE"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype", ".", ".."]);
const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;
// HCS1 binary integrity envelope:
// [0..4]   Magic ASCII "HCS1"
// [4]      Flags / Encoding (0 = raw UTF-8, 1 = gzip)
// [5..9]   uint32BE exact uncompressed raw byte length
// [9..41]  32-byte SHA-256 digest of uncompressed raw bytes
// [41..N]  Payload bytes (exact raw or gzip stream)
const HCS1_MAGIC = Buffer.from("HCS1", "ascii");
const HCS1_HEADER_BYTES = 41;
const ENCODING_RAW = 0;
const ENCODING_GZIP = 1;
const DEFAULT_COMPRESS_MIN_BYTES = 256;
const ASYNC_ZLIB_THRESHOLD_BYTES = 32 * 1024; // Offload > 32 KiB to libuv threadpool
const DEFAULT_MAX_DECOMPRESSED_BYTES = 64 * 1024 * 1024; // 64 MiB anti-bomb cap
let tempCounter = 0;
// Precomputed IEEE 802.3 CRC32 lookup table (zero external dependencies)
const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[i] = c >>> 0;
    }
    return table;
})();
/** Computes unsigned IEEE 802.3 CRC32 as an 8-char lowercase hex string. */
export function crc32Hex(input) {
    const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}
/** Computes SHA-256 digest of a Buffer. */
export function sha256Digest(buf) {
    return crypto.createHash("sha256").update(buf).digest();
}
/** Returns a cheap `ino:size:mtimeMs` signature for `filePath`, or `"missing"`. */
export function statSignatureSync(filePath) {
    try {
        const s = fs.statSync(filePath);
        return `${s.ino}:${s.size}:${Math.trunc(s.mtimeMs)}`;
    }
    catch {
        return "missing";
    }
}
/**
 * Validates a chat/object key against path traversal, slashes, control characters,
 * NUL bytes, and prototype-polluting identifiers.
 */
export function validateObjectKey(key) {
    const trimmed = key.trim();
    if (!trimmed || trimmed !== key || FORBIDDEN_KEYS.has(trimmed)) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Invalid storage object key: "${key}"`);
    }
    if (trimmed.length > 200) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Storage object key exceeds 200 characters: "${key.slice(0, 32)}..."`);
    }
    if (trimmed.startsWith("/") ||
        trimmed.startsWith(".") ||
        trimmed.includes("/") ||
        trimmed.includes("\\") ||
        trimmed.includes("..")) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Storage object key contains unsafe path characters: "${key}"`);
    }
    for (let i = 0; i < trimmed.length; i++) {
        const code = trimmed.charCodeAt(i);
        if (code < 0x20 || code === 0x7f) {
            throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Storage object key contains control characters`);
        }
    }
    return trimmed;
}
/**
 * Returns available free bytes for unprivileged users on the filesystem containing `targetPath`,
 * or `undefined` if `statfs` is unavailable on the current platform/runtime.
 */
export async function diskFreeBytes(targetPath) {
    const statfsFn = fs.promises.statfs;
    if (typeof statfsFn !== "function") {
        return undefined;
    }
    const probe = fs.existsSync(targetPath) ? targetPath : path.dirname(targetPath);
    try {
        const stats = await statfsFn(probe);
        const free = Number(stats.bavail) * Number(stats.bsize);
        return Number.isFinite(free) && free >= 0 ? free : undefined;
    }
    catch {
        return undefined;
    }
}
/**
 * Best-effort `fsync` on a parent directory so atomic renames and unlinks survive
 * sudden power loss or kernel panic on APFS / ext4 / XFS.
 */
export async function fsyncDir(dir) {
    if (process.platform === "win32") {
        return;
    }
    let handle;
    try {
        handle = await fs.promises.open(dir, "r");
        await handle.sync();
    }
    catch {
        // Directory fsync is best-effort on filesystems that reject O_RDONLY fsync
    }
    finally {
        if (handle) {
            await handle.close().catch(() => { });
        }
    }
}
function fsyncDirSync(dir) {
    if (process.platform === "win32") {
        return;
    }
    let fd;
    try {
        fd = fs.openSync(dir, "r");
        fs.fsyncSync(fd);
    }
    catch {
        // Best-effort
    }
    finally {
        if (fd !== undefined) {
            try {
                fs.closeSync(fd);
            }
            catch {
                // Ignore
            }
        }
    }
}
async function renameWithRetry(src, dst, maxRetries) {
    for (let attempt = 0;; attempt++) {
        try {
            await fs.promises.rename(src, dst);
            return;
        }
        catch (error) {
            const code = error?.code;
            if (attempt < maxRetries && code && TRANSIENT_FS_ERRORS.has(code)) {
                await new Promise((resolve) => setTimeout(resolve, 15 * (attempt + 1)));
                continue;
            }
            throw error;
        }
    }
}
/**
 * Crash-safe atomic file writer:
 * 1. Writes payload to a unique sibling `.tmp.<pid>.<counter>.<uuid>` file (`O_EXCL`).
 * 2. Calls `datasync()` and closes the file descriptor.
 * 3. Atomically renames over `filePath` (with transient error retries).
 * 4. Calls `fsyncDir(parentDir)`.
 * 5. Automatically unlinks the temp file on any error (RAII temp-file guard).
 */
export async function atomicWriteFile(filePath, data, options = {}) {
    const dir = path.dirname(filePath);
    await fs.promises.mkdir(dir, { recursive: true });
    const base = path.basename(filePath);
    const nonce = `${process.pid}.${++tempCounter}.${crypto.randomUUID().slice(0, 8)}`;
    const tempPath = path.join(dir, `.${base}.tmp.${nonce}`);
    const mode = options.fileMode ?? 0o644;
    const renameRetries = Math.max(0, options.renameRetries ?? 3);
    let handle;
    let committed = false;
    try {
        handle = await fs.promises.open(tempPath, "wx", mode);
        if (typeof data === "string") {
            await handle.writeFile(data, "utf8");
        }
        else {
            await handle.writeFile(data);
        }
        await handle.datasync();
        await handle.close();
        handle = undefined;
        if (options.fileMode !== undefined && process.platform !== "win32") {
            await fs.promises.chmod(tempPath, options.fileMode).catch(() => { });
        }
        await renameWithRetry(tempPath, filePath, renameRetries);
        committed = true;
        await fsyncDir(dir);
    }
    finally {
        if (handle) {
            await handle.close().catch(() => { });
        }
        if (!committed) {
            await fs.promises.unlink(tempPath).catch(() => { });
        }
    }
}
/**
 * Atomically rotates `src` to `dst` using an O(1) hard link + atomic rename when on the
 * same filesystem (zero extra copy I/O on APFS/ext4), falling back to an atomic copy
 * across filesystems or platforms that disallow hard links.
 */
export async function atomicBackupExisting(src, dst) {
    if (!fs.existsSync(src)) {
        return;
    }
    const dir = path.dirname(dst);
    await fs.promises.mkdir(dir, { recursive: true });
    const base = path.basename(dst);
    const nonce = `${process.pid}.${++tempCounter}.${crypto.randomUUID().slice(0, 8)}`;
    const linkTmp = path.join(dir, `.${base}.baklink.${nonce}`);
    let disarmed = false;
    try {
        try {
            await fs.promises.link(src, linkTmp);
            await renameWithRetry(linkTmp, dst, 3);
            await fs.promises.unlink(linkTmp).catch(() => { });
            disarmed = true;
            await fsyncDir(dir);
            return;
        }
        catch {
            await fs.promises.unlink(linkTmp).catch(() => { });
        }
        const raw = await fs.promises.readFile(src);
        await atomicWriteFile(dst, raw);
        disarmed = true;
    }
    finally {
        if (!disarmed) {
            await fs.promises.unlink(linkTmp).catch(() => { });
        }
    }
}
/** Cleans up orphaned `.tmp.*` and `.baklink.*` files older than `minAgeMs` in `dir`. */
export function cleanupStaleTempFilesSync(dir, minAgeMs = 60_000) {
    let entries;
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    }
    catch {
        return 0;
    }
    const now = Date.now();
    let removed = 0;
    for (const entry of entries) {
        if (!entry.isFile()) {
            continue;
        }
        const name = entry.name;
        if (!name.startsWith(".") || (!name.includes(".tmp.") && !name.includes(".baklink."))) {
            continue;
        }
        const fullPath = path.join(dir, name);
        try {
            const stat = fs.statSync(fullPath);
            if (now - stat.mtimeMs >= minAgeMs) {
                fs.unlinkSync(fullPath);
                removed += 1;
            }
        }
        catch {
            // Ignore race with another cleanup
        }
    }
    if (removed > 0) {
        fsyncDirSync(dir);
    }
    return removed;
}
/** Moves a corrupted file to `<filePath>.corrupt.<timestamp>` to preserve forensic evidence. */
export function quarantineCorruptFileSync(filePath) {
    if (!fs.existsSync(filePath)) {
        return undefined;
    }
    const backupPath = `${filePath}.corrupt.${Date.now()}.${++tempCounter}`;
    try {
        fs.renameSync(filePath, backupPath);
        fsyncDirSync(path.dirname(filePath));
        return backupPath;
    }
    catch {
        return undefined;
    }
}
export async function quarantineCorruptFile(filePath) {
    if (!fs.existsSync(filePath)) {
        return undefined;
    }
    const backupPath = `${filePath}.corrupt.${Date.now()}.${++tempCounter}`;
    try {
        await fs.promises.rename(filePath, backupPath);
        await fsyncDir(path.dirname(filePath));
        return backupPath;
    }
    catch {
        return undefined;
    }
}
function isGzipBuffer(buf) {
    return buf.length >= 2 && buf[0] === GZIP_MAGIC_0 && buf[1] === GZIP_MAGIC_1;
}
export function isHcs1Envelope(buf) {
    return (buf.length >= HCS1_HEADER_BYTES &&
        buf[0] === HCS1_MAGIC[0] &&
        buf[1] === HCS1_MAGIC[1] &&
        buf[2] === HCS1_MAGIC[2] &&
        buf[3] === HCS1_MAGIC[3]);
}
function compressWinnerTakeAll(raw, minBytes = DEFAULT_COMPRESS_MIN_BYTES) {
    if (raw.length <= minBytes) {
        return { data: raw, compressed: false, rawBytes: raw.length, storedBytes: raw.length };
    }
    const compressed = zlib.gzipSync(raw, { level: zlib.constants.Z_BEST_SPEED });
    if (compressed.length < raw.length) {
        return { data: compressed, compressed: true, rawBytes: raw.length, storedBytes: compressed.length };
    }
    return { data: raw, compressed: false, rawBytes: raw.length, storedBytes: raw.length };
}
async function compressWinnerTakeAllAsync(raw, minBytes = DEFAULT_COMPRESS_MIN_BYTES) {
    if (raw.length <= minBytes) {
        return { data: raw, compressed: false, rawBytes: raw.length, storedBytes: raw.length };
    }
    const compressed = raw.length >= ASYNC_ZLIB_THRESHOLD_BYTES
        ? await gzipAsync(raw, { level: zlib.constants.Z_BEST_SPEED })
        : zlib.gzipSync(raw, { level: zlib.constants.Z_BEST_SPEED });
    if (compressed.length < raw.length) {
        return { data: compressed, compressed: true, rawBytes: raw.length, storedBytes: compressed.length };
    }
    return { data: raw, compressed: false, rawBytes: raw.length, storedBytes: raw.length };
}
function decompressTransparent(data, maxOutputBytes = DEFAULT_MAX_DECOMPRESSED_BYTES) {
    if (isGzipBuffer(data)) {
        return zlib.gunzipSync(data, { maxOutputLength: maxOutputBytes });
    }
    if (data.length > maxOutputBytes) {
        throw new Error(`Payload size ${data.length} exceeds maximum allowed ${maxOutputBytes} bytes`);
    }
    return data;
}
async function decompressTransparentAsync(data, maxOutputBytes = DEFAULT_MAX_DECOMPRESSED_BYTES) {
    if (isGzipBuffer(data)) {
        return data.length >= ASYNC_ZLIB_THRESHOLD_BYTES
            ? await gunzipAsync(data, { maxOutputLength: maxOutputBytes })
            : zlib.gunzipSync(data, { maxOutputLength: maxOutputBytes });
    }
    if (data.length > maxOutputBytes) {
        throw new Error(`Payload size ${data.length} exceeds maximum allowed ${maxOutputBytes} bytes`);
    }
    return data;
}
function buildHcs1Buffer(raw, encoded) {
    const digest = sha256Digest(raw);
    const header = Buffer.allocUnsafe(HCS1_HEADER_BYTES);
    HCS1_MAGIC.copy(header, 0);
    header[4] = encoded.compressed ? ENCODING_GZIP : ENCODING_RAW;
    header.writeUInt32BE(raw.length >>> 0, 5);
    digest.copy(header, 9);
    const data = Buffer.concat([header, encoded.data]);
    return {
        data,
        compressed: encoded.compressed,
        rawBytes: raw.length,
        storedBytes: data.length,
        sha256Hex: digest.toString("hex"),
    };
}
function parseHcs1Header(diskBytes, maxOutputBytes) {
    const encoding = diskBytes[4];
    const expectedRawLen = diskBytes.readUInt32BE(5);
    if (expectedRawLen > maxOutputBytes) {
        throw new Error(`HCS1_LENGTH_EXCEEDED: declared raw length ${expectedRawLen} > cap ${maxOutputBytes}`);
    }
    return {
        encoding,
        expectedRawLen,
        expectedDigest: diskBytes.subarray(9, 41),
        payload: diskBytes.subarray(HCS1_HEADER_BYTES),
    };
}
function verifyHcs1Digest(raw, expectedRawLen, expectedDigest, format) {
    if (raw.length !== expectedRawLen) {
        throw new Error(`HCS1_LENGTH_MISMATCH: decoded ${raw.length} != expected ${expectedRawLen}`);
    }
    const actualDigest = sha256Digest(raw);
    if (!crypto.timingSafeEqual(actualDigest, expectedDigest)) {
        throw new Error("HCS1_CHECKSUM_MISMATCH: payload failed SHA-256 integrity verification");
    }
    return { raw, sha256Hex: actualDigest.toString("hex"), format };
}
/** Synchronous `HCS1` SHA-256 envelope encoder (used by snapshot compaction). */
export function encodeShardEnvelopeSync(raw, minCompressBytes = DEFAULT_COMPRESS_MIN_BYTES) {
    return buildHcs1Buffer(raw, compressWinnerTakeAll(raw, minCompressBytes));
}
/** Synchronous `HCS1` SHA-256 envelope decoder with legacy plain/gzip fallback. */
export function decodeShardEnvelopeSync(diskBytes, maxOutputBytes = DEFAULT_MAX_DECOMPRESSED_BYTES) {
    if (isHcs1Envelope(diskBytes)) {
        const { encoding, expectedRawLen, expectedDigest, payload } = parseHcs1Header(diskBytes, maxOutputBytes);
        if (encoding === ENCODING_RAW) {
            return verifyHcs1Digest(payload, expectedRawLen, expectedDigest, "hcs1-raw");
        }
        if (encoding === ENCODING_GZIP) {
            if (!isGzipBuffer(payload)) {
                throw new Error("HCS1_GZIP_MAGIC_INVALID: payload missing gzip magic bytes");
            }
            const raw = zlib.gunzipSync(payload, { maxOutputLength: Math.min(maxOutputBytes, expectedRawLen) });
            return verifyHcs1Digest(raw, expectedRawLen, expectedDigest, "hcs1-gzip");
        }
        throw new Error(`HCS1_UNSUPPORTED_ENCODING: ${encoding}`);
    }
    const wasGzip = isGzipBuffer(diskBytes);
    const raw = decompressTransparent(diskBytes, maxOutputBytes);
    return { raw, sha256Hex: sha256Digest(raw).toString("hex"), format: wasGzip ? "legacy-gzip" : "legacy-raw" };
}
/** Async `HCS1` SHA-256 envelope encoder offloading > 32 KiB gzip to libuv threadpool. */
export async function encodeShardEnvelope(raw, minCompressBytes = DEFAULT_COMPRESS_MIN_BYTES) {
    return buildHcs1Buffer(raw, await compressWinnerTakeAllAsync(raw, minCompressBytes));
}
/** Async `HCS1` SHA-256 envelope decoder offloading > 32 KiB gunzip to libuv threadpool. */
export async function decodeShardEnvelope(diskBytes, maxOutputBytes = DEFAULT_MAX_DECOMPRESSED_BYTES) {
    if (isHcs1Envelope(diskBytes)) {
        const { encoding, expectedRawLen, expectedDigest, payload } = parseHcs1Header(diskBytes, maxOutputBytes);
        if (encoding === ENCODING_RAW) {
            return verifyHcs1Digest(payload, expectedRawLen, expectedDigest, "hcs1-raw");
        }
        if (encoding === ENCODING_GZIP) {
            if (!isGzipBuffer(payload)) {
                throw new Error("HCS1_GZIP_MAGIC_INVALID: payload missing gzip magic bytes");
            }
            const raw = payload.length >= ASYNC_ZLIB_THRESHOLD_BYTES
                ? await gunzipAsync(payload, { maxOutputLength: Math.min(maxOutputBytes, expectedRawLen) })
                : zlib.gunzipSync(payload, { maxOutputLength: Math.min(maxOutputBytes, expectedRawLen) });
            return verifyHcs1Digest(raw, expectedRawLen, expectedDigest, "hcs1-gzip");
        }
        throw new Error(`HCS1_UNSUPPORTED_ENCODING: ${encoding}`);
    }
    const wasGzip = isGzipBuffer(diskBytes);
    const raw = await decompressTransparentAsync(diskBytes, maxOutputBytes);
    return { raw, sha256Hex: sha256Digest(raw).toString("hex"), format: wasGzip ? "legacy-gzip" : "legacy-raw" };
}
//# sourceMappingURL=storage-coherence.js.map