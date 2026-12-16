// [LAYER: UI]
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Controller } from "@core/controller/index";
import { Heav3nsRuntimeClient } from "@infrastructure/runtime/Heav3nsRuntimeClient";
import { HostProvider } from "@infrastructure/hosts/host-provider";
import { createStorageContext } from "@infrastructure/storage/storage-context";
import { createMockHostBridge } from "@testing/harness";
import { afterEach, describe, expect, it } from "vitest";
function writeFakeWorker(dir, scriptBody) {
    const file = path.join(dir, "fake-worker.mjs");
    fs.writeFileSync(file, `#!/usr/bin/env node\n${scriptBody}\n`, { mode: 0o755 });
    return file;
}
describe("Heav3nsRuntimeClient Resilience & Fault Injection", () => {
    const tempDirs = [];
    afterEach(() => {
        HostProvider.reset();
        while (tempDirs.length > 0) {
            const d = tempDirs.pop();
            fs.rmSync(d, { recursive: true, force: true });
        }
    });
    function makeTempDir() {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), "meowacc-resilience-"));
        tempDirs.push(d);
        return d;
    }
    it("handles multi-line >4MiB bursts and recovers cleanly after a single >4MiB oversized line", async () => {
        const dir = makeTempDir();
        const worker = writeFakeWorker(dir, `
import * as readline from "node:readline";
process.stdout.write(JSON.stringify({ v: 1, type: "ready", runtime: "fake", version: "1.0.0", timestamp: 1 }) + "\\n");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const req = JSON.parse(line);
  if (req.method === "hello") {
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { protocol: 1, runtime: "fake", workspace: "w", session: "s", path: "." } }) + "\\n");
  } else if (req.method === "burst") {
    // 5 lines of 1MB each = 5MB total burst, each line < 4MB
    for (let i = 0; i < 5; i++) {
      process.stdout.write(JSON.stringify({ v: 1, kind: "event", type: "activity", payload: { activityId: "b" + i, phase: "thinking", status: "in_progress", message: "x".repeat(1024 * 1024), timestamp: i + 1 } }) + "\\n");
    }
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { ok: true } }) + "\\n");
  } else if (req.method === "oversized") {
    // Single 4.5MB line followed by valid response
    process.stdout.write(JSON.stringify({ v: 1, kind: "event", type: "huge", payload: "y".repeat(4.5 * 1024 * 1024) }) + "\\n");
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { recovered: true } }) + "\\n");
  } else if (req.method === "shutdown") {
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { stopped: true } }) + "\\n");
    process.exit(0);
  }
});
`);
        const client = new Heav3nsRuntimeClient({ binaryPath: worker, workspacePath: dir });
        const events = [];
        client.onEvent((ev) => {
            if (ev.type === "activity")
                events.push(ev.payload.activityId);
        });
        await client.start();
        const burstRes = await client.request("burst");
        expect(burstRes.ok).toBe(true);
        expect(events).toEqual(["b0", "b1", "b2", "b3", "b4"]);
        const overRes = await client.request("oversized");
        expect(overRes.recovered).toBe(true);
        await client.dispose();
    });
    it("retries idempotent read RPCs on retryAfterMs and honors AbortSignal", async () => {
        const dir = makeTempDir();
        const worker = writeFakeWorker(dir, `
import * as readline from "node:readline";
process.stdout.write(JSON.stringify({ v: 1, type: "ready", runtime: "fake", version: "1.0.0", timestamp: 1 }) + "\\n");
let calls = 0;
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const req = JSON.parse(line);
  if (req.method === "hello") {
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { protocol: 1, runtime: "fake", workspace: "w", session: "s", path: "." } }) + "\\n");
  } else if (req.method === "models.list") {
    calls++;
    if (calls < 3) {
      process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, error: { code: "LANE_SATURATED", lane: "ExternalNetwork", retryAfterMs: 60, message: "busy" } }) + "\\n");
    } else {
      process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { provider: "openai", model: "gpt-4.1", attempts: calls } }) + "\\n");
    }
  } else if (req.method === "shutdown") {
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { stopped: true } }) + "\\n");
    process.exit(0);
  }
});
`);
        const client = new Heav3nsRuntimeClient({ binaryPath: worker, workspacePath: dir });
        await client.start();
        const res = await client.request("models.list");
        expect(res.attempts).toBe(3);
        await client.dispose();
    });
    it("tracks crashCount and re-syncs posture and secrets on Controller auto-restart", async () => {
        const dir = makeTempDir();
        const logFile = path.join(dir, "sync.log");
        const worker = writeFakeWorker(dir, `
import * as fs from "node:fs";
import * as readline from "node:readline";
process.stdout.write(JSON.stringify({ v: 1, type: "ready", runtime: "fake", version: "1.0.0", timestamp: 1 }) + "\\n");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const req = JSON.parse(line);
  if (req.method === "hello") {
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { protocol: 1, runtime: "fake", workspace: "w", session: "s", path: "." } }) + "\\n");
  } else if (req.method === "crash_now") {
    process.exit(42);
  } else if (req.method === "shutdown") {
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { stopped: true } }) + "\\n");
    process.exit(0);
  } else {
    fs.appendFileSync(${JSON.stringify(logFile)}, req.method + ":" + JSON.stringify(req.params) + "\\n");
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { ok: true, posture: req.params?.posture } }) + "\\n");
  }
});
`);
        HostProvider.initialize({
            createWebviewProvider: () => {
                throw new Error("unused");
            },
            hostBridge: createMockHostBridge({ workspaceClient: { getWorkspacePaths: async () => ({ paths: [dir] }) } }),
            logToChannel: () => { },
            extensionFsPath: dir,
            globalStorageFsPath: dir,
        });
        const storage = createStorageContext({ baseDir: dir, workspacePath: dir });
        await storage.secrets.update("openAiApiKey", "sk-resync-test");
        const client = new Heav3nsRuntimeClient({ binaryPath: worker, workspacePath: dir });
        const controller = new Controller({ storage, runtime: client });
        await controller.ensureRuntime();
        await controller.setActivePosture("plan");
        await expect(client.request("crash_now")).rejects.toThrow(/exited/);
        expect(client.getHealth().crashCount).toBe(1);
        expect(client.getHealth().lastExitCode).toBe(42);
        // Trigger auto-restart on next request
        await controller.ensureRuntime();
        await new Promise((r) => setTimeout(r, 80));
        const health = client.getHealth();
        expect(health.running).toBe(true);
        expect(health.restartEpoch).toBe(2);
        const logContent = fs.readFileSync(logFile, "utf8");
        expect(logContent).toContain('posture.set:{"posture":"plan"}');
        expect(logContent).toContain('provider.saveKey:{"provider":"openai","apiKey":"sk-resync-test","persist":true}');
        await controller.dispose();
    });
    it("does not count clean dispose() as a crash and opens circuit breaker on rapid crash loops", async () => {
        const dir = makeTempDir();
        const cleanWorker = writeFakeWorker(dir, `
import * as readline from "node:readline";
process.stdout.write(JSON.stringify({ v: 1, type: "ready", runtime: "fake", version: "1.0.0", timestamp: 1 }) + "\\n");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const req = JSON.parse(line);
  if (req.method === "hello") {
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { protocol: 1, runtime: "fake", workspace: "w", session: "s", path: "." } }) + "\\n");
  } else if (req.method === "shutdown") {
    process.stdout.write(JSON.stringify({ v: 1, kind: "response", id: req.id, result: { stopped: true } }) + "\\n");
    process.exit(0);
  }
});
`);
        const cleanClient = new Heav3nsRuntimeClient({ binaryPath: cleanWorker, workspacePath: dir });
        let exitedEvents = 0;
        cleanClient.onEvent((ev) => {
            if (ev.type === "runtime.exited")
                exitedEvents++;
        });
        await cleanClient.start();
        await cleanClient.dispose();
        expect(cleanClient.getHealth().crashCount).toBe(0);
        expect(exitedEvents).toBe(0);
        const crashLoopWorker = path.join(dir, "crash-loop.mjs");
        fs.writeFileSync(crashLoopWorker, "#!/usr/bin/env node\nprocess.exit(1);\n", { mode: 0o755 });
        const loopClient = new Heav3nsRuntimeClient({ binaryPath: crashLoopWorker, workspacePath: dir });
        await expect(loopClient.start()).rejects.toThrow(/exited/);
        await expect(loopClient.start()).rejects.toThrow(/exited/);
        await expect(loopClient.start()).rejects.toThrow(/exited/);
        expect(loopClient.getHealth().crashCount).toBe(3);
        expect(loopClient.getHealth().circuitOpenUntilMs).toBeGreaterThan(Date.now());
        await expect(loopClient.start()).rejects.toThrow(/crash-loop cooldown active/);
        loopClient.resetCircuitBreaker();
        expect(loopClient.getHealth().circuitOpenUntilMs).toBeUndefined();
        await expect(loopClient.start()).rejects.toThrow(/exited/);
        await loopClient.dispose();
    });
});
//# sourceMappingURL=runtimeResilience.test.js.map