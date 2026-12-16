/** [LAYER: INFRASTRUCTURE] */
import { spawn } from "node:child_process";
import { subscribeSetListener } from "@plumbing/clone";
import { Logger } from "@infrastructure/logger";
const MAX_LINE_BYTES = 4 * 1024 * 1024;
const DEFAULT_READY_TIMEOUT_MS = 10_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;
const MAX_STDERR_LINES = 50;
const MAX_LANE_RETRIES = 3;
const RAPID_CRASH_WINDOW_MS = 5_000;
const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_BASE_MS = 500;
const CIRCUIT_BREAKER_MAX_MS = 15_000;
const IDEMPOTENT_READ_METHODS = new Set([
    "hello",
    "snapshot",
    "ping",
    "health",
    "models.list",
    "models.discover",
    "providers.list",
    "profile.list",
    "profile.get",
    "posture.get",
    "receipts.list",
    "context.inspect",
    "prompt.inspect",
    "hygiene.status",
    "checkpoint.list",
    "memory.list",
    "memory.read",
    "files.list",
    "files.search",
    "changes.list",
    "changes.read",
    "project.discover",
    "project.status",
    "meowaccStatus",
    "status",
    "accounts",
    "state.inspect",
    "context.history",
    "request.preview",
    "computer.capture",
    "computer.health",
    "computer.observe",
    "computer.interpret",
    "computer.patterns",
    "browser.snapshot",
    "spatial.health",
    "spatial.ground",
    "spatial.query",
    "skills.dag",
    "soul.status",
    "agentSwarm.formStatus",
    "agentSwarm.formHistory",
    "agentSwarm.formStream",
    "task.deferStatus",
    "git.branchList",
    "git.githubStatus",
    "git.log",
    "git.show",
]);
class RuntimeRpcError extends Error {
    code;
    lane;
    retryAfterMs;
    constructor(message, code = "RUNTIME_ERROR", lane, retryAfterMs) {
        super(message);
        this.name = "RuntimeRpcError";
        this.code = code;
        this.lane = lane;
        this.retryAfterMs = retryAfterMs;
    }
}
function sleepWithAbort(ms, signal) {
    if (signal?.aborted) {
        return Promise.reject(new Error("Request aborted during backoff"));
    }
    return new Promise((resolve, reject) => {
        const onAbort = () => {
            clearTimeout(timer);
            reject(new Error("Request aborted during backoff"));
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        timer.unref?.();
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}
export class Heav3nsRuntimeClient {
    binaryPath;
    workspacePath;
    extraArgs;
    readyTimeoutMs;
    proc = null;
    startPromise = null;
    stdoutBuffer = "";
    discardingOversizedLine = false;
    nextRequestSeq = 1;
    disposed = false;
    shuttingDown = false;
    startedAtMs;
    crashCount = 0;
    consecutiveRapidCrashes = 0;
    circuitOpenUntilMs = 0;
    restartEpoch = 0;
    lastExitCode;
    lastExitSignal;
    lastError;
    stderrRing = [];
    pending = new Map();
    listeners = new Set();
    info;
    readyResolve;
    readyReject;
    constructor(options) {
        this.binaryPath = options.binaryPath;
        this.workspacePath = options.workspacePath;
        this.extraArgs = options.extraArgs ?? [];
        this.readyTimeoutMs = options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
        this.info = {
            binaryPath: this.binaryPath,
            workspacePath: this.workspacePath,
            capabilities: [],
        };
    }
    isRunning() {
        return this.proc !== null && !this.proc.killed && this.proc.exitCode === null && !this.disposed;
    }
    getInfo() {
        return { ...this.info, capabilities: [...this.info.capabilities] };
    }
    getHealth() {
        const running = this.isRunning();
        const uptimeMs = running && this.startedAtMs ? Math.max(0, Date.now() - this.startedAtMs) : 0;
        return {
            running,
            binaryPath: this.binaryPath,
            workspacePath: this.workspacePath,
            version: this.info.version,
            startedAtMs: this.startedAtMs,
            uptimeMs,
            crashCount: this.crashCount,
            restartEpoch: this.restartEpoch,
            lastExitCode: this.lastExitCode,
            lastExitSignal: this.lastExitSignal,
            lastError: this.lastError,
            circuitOpenUntilMs: this.circuitOpenUntilMs > Date.now() ? this.circuitOpenUntilMs : undefined,
            stderrTail: [...this.stderrRing],
            capabilities: [...this.info.capabilities],
        };
    }
    resetCircuitBreaker() {
        this.consecutiveRapidCrashes = 0;
        this.circuitOpenUntilMs = 0;
    }
    onEvent(listener) {
        return subscribeSetListener(this.listeners, listener);
    }
    emitEvent(event) {
        for (const listener of Array.from(this.listeners)) {
            try {
                listener(event);
            }
            catch (error) {
                Logger.warn("[Runtime] Event listener error:", error);
            }
        }
    }
    async start() {
        if (this.disposed) {
            throw new Error("Heav3nsRuntimeClient has been disposed");
        }
        if (this.startPromise) {
            return this.startPromise;
        }
        const now = Date.now();
        if (this.circuitOpenUntilMs > now) {
            throw new RuntimeRpcError("heav3ns-micro crash-loop cooldown active", "RUNTIME_CIRCUIT_OPEN", "lifecycle", this.circuitOpenUntilMs - now);
        }
        this.startPromise = this.spawnAndHandshake().catch((error) => {
            this.startPromise = null;
            this.lastError = error instanceof Error ? error.message : String(error);
            throw error;
        });
        return this.startPromise;
    }
    async spawnAndHandshake() {
        const args = ["--stdio", "--cwd", this.workspacePath, ...this.extraArgs];
        Logger.info(`[Runtime] Spawning ${this.binaryPath} ${args.join(" ")}`);
        this.stdoutBuffer = "";
        this.discardingOversizedLine = false;
        const readyPromise = new Promise((resolve, reject) => {
            this.readyResolve = resolve;
            this.readyReject = reject;
        });
        const child = spawn(this.binaryPath, args, {
            cwd: this.workspacePath,
            stdio: ["pipe", "pipe", "pipe"],
            env: process.env,
        });
        this.proc = child;
        child.stdin.on("error", (err) => {
            Logger.debug(`[Runtime stdin error] ${err.message}`);
        });
        if (this.disposed) {
            await this.killProcess();
            throw new Error("Heav3nsRuntimeClient disposed during spawn");
        }
        const readyTimer = setTimeout(() => {
            this.readyReject?.(new Error(`Timed out waiting for heav3ns-micro ready banner (${this.readyTimeoutMs}ms)`));
            this.readyResolve = undefined;
            this.readyReject = undefined;
        }, this.readyTimeoutMs);
        readyTimer.unref?.();
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk) => {
            this.handleStdoutChunk(chunk);
        });
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk) => {
            for (const line of chunk.split(/\r?\n/)) {
                const trimmed = line.trim();
                if (trimmed) {
                    this.stderrRing.push(trimmed);
                    if (this.stderrRing.length > MAX_STDERR_LINES) {
                        this.stderrRing.shift();
                    }
                    Logger.debug(`[Runtime stderr] ${trimmed}`);
                }
            }
        });
        child.on("error", (error) => {
            clearTimeout(readyTimer);
            this.lastError = error.message;
            this.readyReject?.(error);
            this.readyResolve = undefined;
            this.readyReject = undefined;
            this.rejectAllPending(new Error(`Runtime process error: ${error.message}`));
        });
        child.on("exit", (code, signal) => {
            clearTimeout(readyTimer);
            const reason = `heav3ns-micro exited (code=${code ?? "null"}, signal=${signal ?? "null"})`;
            this.lastExitCode = code;
            this.lastExitSignal = signal;
            this.readyReject?.(new Error(reason));
            this.readyResolve = undefined;
            this.readyReject = undefined;
            if (this.proc === child) {
                this.proc = null;
            }
            this.startPromise = null;
            this.rejectAllPending(new Error(reason));
            if (!this.disposed && !this.shuttingDown) {
                this.crashCount++;
                if (this.startedAtMs && Date.now() - this.startedAtMs >= RAPID_CRASH_WINDOW_MS) {
                    this.consecutiveRapidCrashes = 1;
                }
                else {
                    this.consecutiveRapidCrashes++;
                }
                if (this.consecutiveRapidCrashes >= CIRCUIT_BREAKER_THRESHOLD) {
                    const cooldown = Math.min(CIRCUIT_BREAKER_MAX_MS, CIRCUIT_BREAKER_BASE_MS * 2 ** (this.consecutiveRapidCrashes - CIRCUIT_BREAKER_THRESHOLD));
                    this.circuitOpenUntilMs = Date.now() + cooldown;
                }
                this.lastError = reason;
                this.emitEvent({
                    v: 1,
                    kind: "event",
                    type: "runtime.exited",
                    payload: { code, signal, crashCount: this.crashCount },
                });
            }
        });
        try {
            const ready = await readyPromise;
            clearTimeout(readyTimer);
            this.info.version = ready.version;
        }
        catch (error) {
            clearTimeout(readyTimer);
            await this.killProcess();
            throw error;
        }
        if (this.disposed) {
            await this.killProcess();
            throw new Error("Heav3nsRuntimeClient disposed after ready banner");
        }
        const hello = await this.sendSingleRequest("hello", {});
        if (this.disposed) {
            await this.killProcess();
            throw new Error("Heav3nsRuntimeClient disposed after hello");
        }
        this.startedAtMs = Date.now();
        this.circuitOpenUntilMs = 0;
        this.restartEpoch++;
        this.info.workspaceId = hello.workspace;
        this.info.sessionId = hello.session;
        this.info.capabilities = hello.capabilities ?? [];
        Logger.info(`[Runtime] Connected (version=${this.info.version ?? "unknown"}, workspace=${hello.workspace})`);
        if (this.restartEpoch > 1) {
            this.emitEvent({
                v: 1,
                kind: "event",
                type: "runtime.reconnected",
                payload: { restartEpoch: this.restartEpoch, crashCount: this.crashCount },
            });
        }
        return hello;
    }
    async request(method, params = {}, options = {}) {
        let attempt = 0;
        while (true) {
            try {
                return await this.sendSingleRequest(method, params, options);
            }
            catch (error) {
                if (error instanceof RuntimeRpcError &&
                    error.retryAfterMs !== undefined &&
                    IDEMPOTENT_READ_METHODS.has(method) &&
                    attempt < MAX_LANE_RETRIES &&
                    !this.disposed) {
                    attempt++;
                    const baseDelay = Math.min(3000, Math.max(50, error.retryAfterMs));
                    const jitter = Math.floor(Math.random() * 50);
                    await sleepWithAbort(baseDelay + jitter, options.signal);
                    continue;
                }
                throw error;
            }
        }
    }
    async sendSingleRequest(method, params = {}, options = {}) {
        if (this.disposed) {
            throw new Error("Heav3nsRuntimeClient is disposed");
        }
        if (!this.proc || !this.proc.stdin.writable) {
            if (!this.startPromise) {
                await this.start();
            }
            else {
                await this.startPromise;
            }
        }
        const child = this.proc;
        if (!child || !child.stdin.writable) {
            throw new Error("heav3ns-micro stdio stream is not writable");
        }
        if (options.signal?.aborted) {
            throw new Error(`Request ${method} aborted before dispatch`);
        }
        const id = `req_${this.nextRequestSeq++}`;
        const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
        return new Promise((resolve, reject) => {
            let settled = false;
            const entry = {
                resolve: (value) => {
                    if (settled)
                        return;
                    settled = true;
                    if (entry.timer)
                        clearTimeout(entry.timer);
                    entry.cleanupAbort?.();
                    this.pending.delete(id);
                    resolve(value);
                },
                reject: (error) => {
                    if (settled)
                        return;
                    settled = true;
                    if (entry.timer)
                        clearTimeout(entry.timer);
                    entry.cleanupAbort?.();
                    this.pending.delete(id);
                    reject(error);
                },
            };
            if (timeoutMs > 0) {
                entry.timer = setTimeout(() => {
                    entry.reject(new Error(`Runtime RPC ${method} timed out after ${timeoutMs}ms`));
                }, timeoutMs);
                entry.timer.unref?.();
            }
            if (options.signal) {
                const onAbort = () => {
                    entry.reject(new Error(`Runtime RPC ${method} cancelled`));
                };
                options.signal.addEventListener("abort", onAbort, { once: true });
                entry.cleanupAbort = () => options.signal?.removeEventListener("abort", onAbort);
            }
            this.pending.set(id, entry);
            const envelope = {
                v: 1,
                kind: "request",
                id,
                ...(this.info.workspaceId ? { workspace: this.info.workspaceId } : {}),
                ...(this.info.sessionId ? { session: this.info.sessionId } : {}),
                method,
                params,
            };
            try {
                child.stdin.write(`${JSON.stringify(envelope)}\n`, "utf8", (err) => {
                    if (err) {
                        entry.reject(new Error(`Failed to write RPC ${method}: ${err.message}`));
                    }
                });
            }
            catch (error) {
                entry.reject(error instanceof Error ? error : new Error(String(error)));
            }
        });
    }
    handleStdoutChunk(chunk) {
        this.stdoutBuffer += chunk;
        let newlineIdx = this.stdoutBuffer.indexOf("\n");
        while (newlineIdx !== -1) {
            const rawLine = this.stdoutBuffer.slice(0, newlineIdx);
            this.stdoutBuffer = this.stdoutBuffer.slice(newlineIdx + 1);
            if (this.discardingOversizedLine) {
                this.discardingOversizedLine = false;
            }
            else if (Buffer.byteLength(rawLine, "utf8") > MAX_LINE_BYTES) {
                Logger.warn("[Runtime] Discarded single JSONL line exceeding 4 MiB cap");
            }
            else {
                const trimmed = rawLine.trim();
                if (trimmed.length > 0) {
                    this.handleStdoutLine(trimmed);
                }
            }
            newlineIdx = this.stdoutBuffer.indexOf("\n");
        }
        if (Buffer.byteLength(this.stdoutBuffer, "utf8") > MAX_LINE_BYTES) {
            Logger.warn("[Runtime] Incomplete JSONL tail exceeded 4 MiB cap; discarding until next newline");
            this.stdoutBuffer = "";
            this.discardingOversizedLine = true;
        }
    }
    handleStdoutLine(rawLine) {
        let parsed;
        try {
            parsed = JSON.parse(rawLine);
        }
        catch (error) {
            Logger.warn("[Runtime] Ignored malformed JSONL line:", error);
            return;
        }
        if (parsed.type === "ready") {
            const ready = parsed;
            this.readyResolve?.(ready);
            this.readyResolve = undefined;
            this.readyReject = undefined;
            return;
        }
        if ((parsed.kind === "response" || parsed.type === "result" || parsed.type === "shutdown") && typeof parsed.id === "string") {
            const resp = parsed;
            const pending = this.pending.get(resp.id);
            if (!pending) {
                return;
            }
            if (resp.error) {
                pending.reject(new RuntimeRpcError(resp.error.message || `Runtime error (${resp.error.code})`, resp.error.code, resp.error.lane, resp.error.retryAfterMs));
            }
            else if (resp.result !== undefined) {
                pending.resolve(resp.result);
            }
            else {
                pending.resolve(parsed);
            }
            return;
        }
        if (parsed.kind === "event" || typeof parsed.event === "string") {
            this.emitEvent(parsed);
        }
    }
    rejectAllPending(error) {
        for (const entry of Array.from(this.pending.values())) {
            entry.reject(error);
        }
        this.pending.clear();
    }
    async killProcess() {
        const child = this.proc;
        if (!child) {
            return;
        }
        this.proc = null;
        try {
            child.stdin.end();
        }
        catch {
            // ignore
        }
        if (child.exitCode !== null || child.killed) {
            return;
        }
        await new Promise((resolve) => {
            let done = false;
            const finish = () => {
                if (done)
                    return;
                done = true;
                clearTimeout(killTimer);
                resolve();
            };
            child.once("exit", finish);
            try {
                child.kill("SIGTERM");
            }
            catch {
                finish();
                return;
            }
            const killTimer = setTimeout(() => {
                try {
                    child.kill("SIGKILL");
                }
                catch {
                    // ignore
                }
                finish();
            }, 1500);
            killTimer.unref?.();
        });
    }
    async dispose() {
        this.shuttingDown = true;
        if (this.isRunning() && this.proc?.stdin.writable) {
            try {
                await this.sendSingleRequest("shutdown", {}, { timeoutMs: 1500 });
            }
            catch {
                // Best-effort graceful shutdown before SIGTERM
            }
        }
        this.disposed = true;
        this.listeners.clear();
        this.rejectAllPending(new Error("Runtime client disposed"));
        await this.killProcess();
    }
}
//# sourceMappingURL=Heav3nsRuntimeClient.js.map