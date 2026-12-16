/** [LAYER: INFRASTRUCTURE] */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { RpcError, RpcErrorCode } from "@plumbing/errors";
let lockNonceCounter = 0;
function isProcessAlive(pid) {
    if (!Number.isInteger(pid) || pid <= 0) {
        return false;
    }
    try {
        process.kill(pid, 0);
        return true;
    }
    catch (error) {
        const code = error?.code;
        // EPERM means process exists under another user; ESRCH means dead
        return code === "EPERM";
    }
}
/**
 * Synchronously checks whether `lockPath` exists and is currently held by a live process
 * (or a remote host). Used during synchronous startup recovery so we never truncate a WAL
 * that another active VS Code window is mid-append on.
 */
export function isLockHeldByLiveProcessSync(lockPath) {
    if (!fs.existsSync(lockPath)) {
        return false;
    }
    try {
        const raw = fs.readFileSync(lockPath, "utf8").trim();
        if (!raw) {
            const stat = fs.statSync(lockPath);
            return Date.now() - stat.mtimeMs < 2000;
        }
        const holder = JSON.parse(raw);
        if (holder.host && holder.host !== os.hostname()) {
            return true;
        }
        if (typeof holder.pid === "number") {
            return isProcessAlive(holder.pid);
        }
        return true;
    }
    catch {
        return false;
    }
}
async function tryAcquireLockFileAtomically(lockPath, payload) {
    const dir = path.dirname(lockPath);
    const nonce = `${process.pid}.${++lockNonceCounter}.${crypto.randomUUID().slice(0, 8)}`;
    const tempLock = path.join(dir, `.${path.basename(lockPath)}.tmp.${nonce}`);
    // Phase 1: Prefer zero-byte-impossible atomic hard-link creation (metadata is durable BEFORE lockPath appears)
    let handle;
    try {
        handle = await fs.promises.open(tempLock, "wx", 0o600);
        await handle.writeFile(payload, "utf8");
        await handle.datasync();
        await handle.close();
        handle = undefined;
        try {
            await fs.promises.link(tempLock, lockPath);
            await fs.promises.unlink(tempLock).catch(() => { });
            return true;
        }
        catch (linkErr) {
            await fs.promises.unlink(tempLock).catch(() => { });
            const code = linkErr?.code;
            if (code === "EEXIST") {
                return false;
            }
            // Fall through to O_EXCL fallback only if filesystem disallows hard links
        }
    }
    finally {
        if (handle) {
            await handle.close().catch(() => { });
        }
        await fs.promises.unlink(tempLock).catch(() => { });
    }
    // Phase 2: Fallback O_EXCL creation for filesystems without hard-link support
    let fallbackHandle;
    try {
        fallbackHandle = await fs.promises.open(lockPath, "wx", 0o600);
        await fallbackHandle.writeFile(payload, "utf8");
        await fallbackHandle.datasync();
        await fallbackHandle.close();
        fallbackHandle = undefined;
        return true;
    }
    catch (error) {
        if (fallbackHandle) {
            await fallbackHandle.close().catch(() => { });
        }
        if (error?.code === "EEXIST") {
            return false;
        }
        throw error;
    }
}
/**
 * TOCTOU-free dead-PID lock reaper: acquires an exclusive `.reclaim` guard mutex before
 * re-verifying the lock holder's dead PID and unlinking `lockPath`.
 */
async function tryReclaimDeadLockSafely(lockPath, host, deadOwnerGraceMs) {
    const reclaimGuard = `${lockPath}.reclaim`;
    let guardHandle;
    try {
        guardHandle = await fs.promises.open(reclaimGuard, "wx", 0o600);
        await guardHandle.writeFile(`${process.pid}\n`, "utf8");
        await guardHandle.close();
        guardHandle = undefined;
    }
    catch (error) {
        if (guardHandle) {
            await guardHandle.close().catch(() => { });
        }
        if (error?.code === "EEXIST") {
            try {
                const stat = await fs.promises.stat(reclaimGuard);
                const ownerPid = Number((await fs.promises.readFile(reclaimGuard, "utf8")).trim());
                if (Date.now() - stat.mtimeMs > 1000 && (!Number.isInteger(ownerPid) || !isProcessAlive(ownerPid))) {
                    await fs.promises.unlink(reclaimGuard).catch(() => { });
                }
            }
            catch {
                // Ignore
            }
            return false;
        }
        return false;
    }
    try {
        const raw = await fs.promises.readFile(lockPath, "utf8");
        const stat = await fs.promises.stat(lockPath);
        const ageMs = Date.now() - stat.mtimeMs;
        if (raw.trim()) {
            let holder;
            let parseCorrupt = false;
            try {
                holder = JSON.parse(raw);
            }
            catch {
                parseCorrupt = true;
            }
            if (parseCorrupt) {
                if (ageMs >= Math.max(deadOwnerGraceMs, 1500)) {
                    await fs.promises.unlink(lockPath).catch(() => { });
                    return true;
                }
                return false;
            }
            if (holder?.host === host &&
                typeof holder.pid === "number" &&
                holder.pid !== process.pid &&
                !isProcessAlive(holder.pid) &&
                ageMs >= deadOwnerGraceMs) {
                await fs.promises.unlink(lockPath).catch(() => { });
                return true;
            }
        }
        else if (ageMs >= Math.max(deadOwnerGraceMs, 1500)) {
            await fs.promises.unlink(lockPath).catch(() => { });
            return true;
        }
        return false;
    }
    catch {
        return false;
    }
    finally {
        await fs.promises.unlink(reclaimGuard).catch(() => { });
    }
}
/**
 * Runs `fn()` while holding an exclusive cross-process lock at `lockPath`.
 */
export async function withCrossProcessLock(lockPath, fn, options = {}) {
    const dir = path.dirname(lockPath);
    await fs.promises.mkdir(dir, { recursive: true });
    const timeoutMs = Math.max(100, options.timeoutMs ?? 10_000);
    const deadOwnerGraceMs = Math.max(0, options.deadOwnerGraceMs ?? 250);
    const deadline = Date.now() + timeoutMs;
    const token = crypto.randomUUID();
    const host = os.hostname();
    const meta = { pid: process.pid, host, token, acquiredAt: Date.now() };
    const payload = `${JSON.stringify(meta)}\n`;
    let backoffMs = 5;
    while (!(await tryAcquireLockFileAtomically(lockPath, payload))) {
        if (await tryReclaimDeadLockSafely(lockPath, host, deadOwnerGraceMs)) {
            continue;
        }
        if (Date.now() >= deadline) {
            throw new RpcError(RpcErrorCode.UNAVAILABLE, `Timed out acquiring storage lock at ${lockPath}`);
        }
        const jitter = Math.floor(Math.random() * 6);
        await new Promise((resolve) => setTimeout(resolve, backoffMs + jitter));
        backoffMs = Math.min(50, backoffMs * 2);
    }
    try {
        return await fn();
    }
    finally {
        try {
            const current = await fs.promises.readFile(lockPath, "utf8");
            if (current.includes(token)) {
                await fs.promises.unlink(lockPath).catch(() => { });
            }
        }
        catch {
            // Already gone
        }
    }
}
//# sourceMappingURL=cross-process-lock.js.map