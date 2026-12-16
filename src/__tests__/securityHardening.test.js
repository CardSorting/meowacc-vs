// [LAYER: UI]
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { composeTaskSubmitText } from "@core/controller/promptComposer";
import { resolveHeav3nsBinary } from "@infrastructure/runtime/binaryResolver";
import { BrowserServiceClient, McpServiceClient, RuntimeServiceClient, WebServiceClient } from "@generated/client/rpc-client";
import { StringRequest } from "@shared/proto/dietcode/common";
import { AddRemoteMcpServerRequest } from "@shared/proto/dietcode/mcp";
import { RawRpcRequest } from "@shared/proto/dietcode/runtime";
import { assertPublicHttpUrl, assertSafeBrowserCdpUrl, assertSafeGitPath, assertSafeGitRef, isPrivateOrReservedIp, readBoundedText, resolveSafeWorkspacePath, } from "@infrastructure/security";
import { createTestRpcHarness } from "@testing/harness";
import { afterEach, describe, expect, it } from "vitest";
describe("Security Hardening & Prompt Composition", () => {
    const tempDirs = [];
    let harness;
    afterEach(async () => {
        await harness?.dispose();
        harness = undefined;
        while (tempDirs.length > 0) {
            fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
        }
    });
    it("identifies private, loopback, metadata, and IPv4-mapped IPv6 addresses", () => {
        for (const ip of [
            "127.0.0.1",
            "10.0.0.1",
            "172.16.5.4",
            "192.168.1.10",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "::1",
            "::",
            "fc00::1",
            "fd12:3456::1",
            "fe80::1",
            "::ffff:127.0.0.1",
            "::ffff:7f00:1",
        ]) {
            expect(isPrivateOrReservedIp(ip), `Expected ${ip} to be blocked`).toBe(true);
        }
        expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
        expect(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
    });
    it("blocks SSRF targets, credentials in URLs, and DNS rebinding", async () => {
        await expect(assertPublicHttpUrl("file:///etc/passwd")).rejects.toThrow(/Unsupported/);
        await expect(assertPublicHttpUrl("https://user:pass@example.com/")).rejects.toThrow(/credentials/);
        await expect(assertPublicHttpUrl("http://localhost:3000/admin")).rejects.toThrow(/internal/);
        await expect(assertPublicHttpUrl("http://metadata.internal/latest")).rejects.toThrow(/internal/);
        await expect(assertPublicHttpUrl("http://169.254.169.254/latest/meta-data/")).rejects.toThrow(/private/);
        await expect(assertPublicHttpUrl("http://[::1]:8080/")).rejects.toThrow(/private/);
        // DNS rebinding to private IP
        await expect(assertPublicHttpUrl("https://rebind.example.com/x", async () => [{ address: "127.0.0.1" }])).rejects.toThrow(/DNS resolved/);
        const ok = await assertPublicHttpUrl("https://example.com/page", async () => [{ address: "93.184.216.34" }]);
        expect(ok.hostname).toBe("example.com");
    });
    it("caps streaming response reads with readBoundedText", async () => {
        const stream = new ReadableStream({
            start(controller) {
                controller.enqueue(new TextEncoder().encode("A".repeat(100)));
                controller.enqueue(new TextEncoder().encode("B".repeat(100)));
                controller.close();
            },
        });
        const res = new Response(stream);
        const text = await readBoundedText(res, 120);
        expect(text.length).toBe(120);
        expect(text.startsWith("A".repeat(100))).toBe(true);
        expect(text.endsWith("B".repeat(20))).toBe(true);
    });
    it("rejects git flag injection and unsafe ref names", () => {
        for (const badRef of ["--orphan", "-c", "feat..main", "a@{0}", "bad ref", "refs/", "a.lock", "x\x00y"]) {
            expect(() => assertSafeGitRef(badRef)).toThrow();
        }
        expect(assertSafeGitRef("worktree/meowacc-abc12")).toBe("worktree/meowacc-abc12");
        expect(() => assertSafeGitPath("--force")).toThrow();
        expect(() => assertSafeGitPath("path\x00evil")).toThrow();
        expect(assertSafeGitPath("/tmp/wt-1")).toBe("/tmp/wt-1");
    });
    it("blocks lexical traversal and symlink escapes in resolveSafeWorkspacePath", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "meowacc-ws-"));
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), "meowacc-out-"));
        tempDirs.push(root, outside);
        fs.writeFileSync(path.join(root, "inside.txt"), "ok");
        fs.writeFileSync(path.join(outside, "secret.txt"), "secret");
        fs.symlinkSync(outside, path.join(root, "escape-link"));
        expect(await resolveSafeWorkspacePath(root, "inside.txt")).toBe(path.join(root, "inside.txt"));
        expect(await resolveSafeWorkspacePath(root, "../outside/secret.txt")).toBeNull();
        expect(await resolveSafeWorkspacePath(root, "escape-link/secret.txt")).toBeNull();
    });
    it("composes attached files and image metadata within 16,000 chars", () => {
        const hugeImage = `data:image/png;base64,${"A".repeat(50_000)}`;
        const composed = composeTaskSubmitText("Inspect this", ["src/index.ts", "README.md"], [hugeImage]);
        expect(composed).toContain("Inspect this");
        expect(composed).toContain("<attached_files>");
        expect(composed).toContain("- src/index.ts");
        expect(composed).toContain("<attached_images>");
        expect(composed).toContain("image/png");
        expect(composed).not.toContain("A".repeat(100));
        expect(composed.length).toBeLessThanOrEqual(16_000);
        const longPrompt = composeTaskSubmitText("X".repeat(20_000), ["a.ts"], []);
        expect(longPrompt.length).toBe(16_000);
    });
    it("blocks SSRF in WebService.checkIsImageUrl", async () => {
        harness = createTestRpcHarness();
        const res = await WebServiceClient.checkIsImageUrl(StringRequest.create({ value: "http://127.0.0.1/secret.png" }));
        expect(res.isImage).toBe(false);
    });
    it("allows loopback CDP URLs while blocking private/metadata CDP targets", async () => {
        expect((await assertSafeBrowserCdpUrl("http://127.0.0.1:9222")).port).toBe("9222");
        expect((await assertSafeBrowserCdpUrl("http://localhost:9222")).hostname).toBe("localhost");
        expect((await assertSafeBrowserCdpUrl("http://[::1]:9222")).hostname).toBe("[::1]");
        await expect(assertSafeBrowserCdpUrl("http://169.254.169.254:9222")).rejects.toThrow(/private/);
        await expect(assertSafeBrowserCdpUrl("http://10.0.0.5:9222")).rejects.toThrow(/private/);
        await expect(assertSafeBrowserCdpUrl("http://user:pass@127.0.0.1:9222")).rejects.toThrow(/credentials/);
        await expect(assertSafeBrowserCdpUrl("file:///etc/passwd")).rejects.toThrow(/Unsupported/);
        harness = createTestRpcHarness();
        const conn = await BrowserServiceClient.testBrowserConnection(StringRequest.create({ value: "http://169.254.169.254:9222" }));
        expect(conn.success).toBe(false);
    });
    it("validates MCP URLs, syncs mcp_settings.json to disk, and reloads edits on restartMcpServer", async () => {
        harness = createTestRpcHarness();
        await expect(McpServiceClient.addRemoteMcpServer(AddRemoteMcpServerRequest.create({
            serverName: "bad-mcp",
            serverUrl: "javascript:alert(1)",
        }))).rejects.toThrow(/Unsupported MCP server URL protocol/);
        await McpServiceClient.addRemoteMcpServer(AddRemoteMcpServerRequest.create({
            serverName: "disk-mcp",
            serverUrl: "http://127.0.0.1:8080/mcp",
        }));
        const settingsFile = path.join(harness.storage.dataDir, "mcp_settings.json");
        expect(fs.existsSync(settingsFile)).toBe(true);
        const onDisk = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
        expect(onDisk.mcpServers["disk-mcp"]).toBeDefined();
        onDisk.mcpServers["manual-mcp"] = { url: "https://mcp.example.com/sse", type: "sse" };
        fs.writeFileSync(settingsFile, JSON.stringify(onDisk, null, 2));
        const reloaded = await McpServiceClient.restartMcpServer(StringRequest.create({ value: "manual-mcp" }));
        expect(reloaded.mcpServers.some((s) => s.name === "manual-mcp")).toBe(true);
    });
    it("ignores workspace-local binaries unless allowWorkspaceBinary is true and blocks privileged raw RPCs + bad JSON", async () => {
        const ws = fs.mkdtempSync(path.join(os.tmpdir(), "meowacc-untrusted-ws-"));
        tempDirs.push(ws);
        const binDir = path.join(ws, "bin");
        fs.mkdirSync(binDir, { recursive: true });
        const binPath = path.join(binDir, process.platform === "win32" ? "heav3ns-micro.exe" : "heav3ns-micro");
        fs.writeFileSync(binPath, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
        const origPath = process.env.PATH;
        const origEnvBin = process.env.MEOWACC_RUNTIME_BIN;
        process.env.PATH = "";
        delete process.env.MEOWACC_RUNTIME_BIN;
        try {
            expect(resolveHeav3nsBinary({ workspacePath: ws })).toBeNull();
            expect(resolveHeav3nsBinary({ workspacePath: ws, allowWorkspaceBinary: true })).toBe(binPath);
        }
        finally {
            process.env.PATH = origPath;
            if (origEnvBin !== undefined)
                process.env.MEOWACC_RUNTIME_BIN = origEnvBin;
        }
        harness = createTestRpcHarness();
        for (const blocked of ["task.submit", "approval.resolve", "shutdown"]) {
            await expect(RuntimeServiceClient.invokeRawRpc(RawRpcRequest.create({ method: blocked, paramsJson: "{}" }))).rejects.toThrow(/Disallowed/);
        }
        await expect(RuntimeServiceClient.runJoyCommand({ command: "joy.doctor", paramsJson: "{bad json" })).rejects.toThrow(/Invalid JSON payload/);
    });
});
//# sourceMappingURL=securityHardening.test.js.map