// [LAYER: UI]
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Controller } from "@core/controller/index";
import { resolveHeav3nsBinary } from "@infrastructure/runtime/binaryResolver";
import { Heav3nsRuntimeClient } from "@infrastructure/runtime/Heav3nsRuntimeClient";
import { normalizeMeowAccSummary } from "@core/runtime/meowaccSession";
import { HostProvider } from "@infrastructure/hosts/host-provider";
import { createStorageContext } from "@infrastructure/storage/storage-context";
import { createMockHostBridge } from "@testing/harness";
import { afterEach, describe, expect, it } from "vitest";
describe("HEAV3NS-MICRO real stdio runtime integration", () => {
    let tempDir;
    let controller;
    afterEach(async () => {
        if (controller) {
            await controller.dispose();
            controller = undefined;
        }
        HostProvider.reset();
        if (tempDir) {
            fs.rmSync(tempDir, { recursive: true, force: true });
            tempDir = undefined;
        }
    });
    it("exercises full parity RPCs against bin/heav3ns-micro --stdio and shuts down gracefully", async () => {
        const repoRoot = path.resolve(__dirname, "../..");
        const binaryPath = resolveHeav3nsBinary({ extensionFsPath: repoRoot });
        expect(binaryPath).toBeTruthy();
        expect(fs.existsSync(binaryPath)).toBe(true);
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "meowacc-rt-test-"));
        execFileSync("git", ["init", "-b", "main"], { cwd: tempDir, stdio: "ignore" });
        execFileSync("git", ["config", "user.email", "test@meowacc.dev"], { cwd: tempDir, stdio: "ignore" });
        execFileSync("git", ["config", "user.name", "MEOWACC Test"], { cwd: tempDir, stdio: "ignore" });
        fs.writeFileSync(path.join(tempDir, "hello.txt"), "world\n", "utf8");
        HostProvider.reset();
        HostProvider.initialize({
            createWebviewProvider: () => {
                throw new Error("not needed");
            },
            hostBridge: createMockHostBridge({
                workspaceClient: {
                    getWorkspacePaths: async () => ({ paths: [tempDir] }),
                },
            }),
            logToChannel: () => { },
            extensionFsPath: repoRoot,
            globalStorageFsPath: tempDir,
        });
        const storage = createStorageContext({ baseDir: tempDir, workspacePath: tempDir });
        const runtime = new Heav3nsRuntimeClient({
            binaryPath: binaryPath,
            workspacePath: tempDir,
            readyTimeoutMs: 10_000,
        });
        controller = new Controller({ storage, runtime });
        const hello = await runtime.start();
        expect(hello.runtime).toBe("heav3ns-micro");
        expect(runtime.isRunning()).toBe(true);
        const snapshot = await runtime.request("snapshot", {});
        expect(snapshot.runtime).toBe("heav3ns-micro");
        // Models catalog string-slug parsing parity
        const models = await controller.refreshOpenRouterModels();
        const modelKeys = Object.keys(models.models);
        expect(modelKeys.length).toBeGreaterThan(3);
        expect(modelKeys.some((k) => k.includes("undefined"))).toBe(false);
        // Posture parity (solo/signed-out clamps auto_review -> ask)
        const postureSet = await controller.setActivePosture("plan");
        expect(postureSet).toBe("plan");
        const postureStepped = await controller.stepActivePosture();
        expect(["ask", "auto_review"]).toContain(postureStepped);
        // Sovereign inspection, hygiene, checkpoints, memory, project, meowacc, and health RPCs
        const [profiles, receipts, ctxInspect, ctxHistory, promptInspect, reqPreview, hygiene, soul, checkpoints, spider, swarmClassify, swarmHistory, swarmReconcile, projectDiscover, projectStatus, projectTasks, projectHealing, projectCleared, skillsDag, skillsLint, gitBranches, codexAccounts, meowacc, health,] = await Promise.all([
            runtime.request("profile.list", {}),
            runtime.request("receipts.list", {}),
            runtime.request("context.inspect", {}),
            runtime.request("context.history", {}),
            runtime.request("prompt.inspect", {}),
            runtime.request("request.preview", {}),
            runtime.request("hygiene.status", {}),
            runtime.request("soul.status", {}),
            runtime.request("checkpoint.list", {}),
            runtime.request("spider.check", { paths: ["hello.txt"] }),
            runtime.request("agentSwarm.classify", { objective: "Audit security", task: "Audit security" }),
            runtime.request("agentSwarm.formHistory", {}),
            runtime.request("agentSwarm.formReconcile", { formationId: "form_e2e_1" }),
            runtime.request("project.discover", {}),
            runtime.request("project.status", {}),
            runtime.request("project.tasks.list", {}),
            runtime.request("project.healing", { enabled: true }),
            runtime.request("project.clearOutput", {}),
            runtime.request("skills.dag", {}),
            runtime.request("skills.lint", {}),
            runtime.request("git.branchList", {}),
            runtime.request("accounts", {}),
            runtime.request("meowaccStatus", { sync: false }),
            runtime.request("health", {}),
        ]);
        expect(profiles).toBeDefined();
        expect(receipts).toBeDefined();
        expect(ctxInspect).toBeDefined();
        expect(ctxHistory).toBeDefined();
        expect(promptInspect).toBeDefined();
        expect(reqPreview).toBeDefined();
        expect(hygiene).toBeDefined();
        expect(soul).toBeDefined();
        expect(checkpoints).toBeDefined();
        expect(spider).toBeDefined();
        expect(swarmClassify).toBeDefined();
        expect(swarmHistory).toBeDefined();
        expect(swarmReconcile.id).toBe("form_e2e_1");
        expect(projectDiscover).toBeDefined();
        expect(projectStatus).toBeDefined();
        expect(projectTasks).toBeDefined();
        expect(projectHealing).toBeDefined();
        expect(projectCleared).toBeDefined();
        expect(skillsDag).toBeDefined();
        expect(skillsLint).toBeDefined();
        expect(gitBranches).toBeDefined();
        expect(codexAccounts).toBeDefined();
        expect(meowacc).toBeDefined();
        expect(health.status).toBe("ok");
        // Real conversation CRUD roundtrip
        const convCreated = await runtime.request("conversation.create", {
            id: "conv_e2e_1",
            title: "E2E Session",
        });
        expect(convCreated.id).toBe("conv_e2e_1");
        const convList = await runtime.request("conversation.list", {});
        expect(convList.conversations?.some((c) => c.id === "conv_e2e_1")).toBe(true);
        await runtime.request("conversation.delete", { id: "conv_e2e_1" });
        // Real memory CRUD roundtrip
        await runtime.request("memory.write", { key: "e2e_key", value: "sovereign_value" });
        const memRead = await runtime.request("memory.read", {
            id: "e2e_key",
        });
        expect(memRead.found).toBe(true);
        expect(memRead.entry?.value).toBe("sovereign_value");
        const memList = await runtime.request("memory.list", {});
        expect(JSON.stringify(memList)).toContain("e2e_key");
        await runtime.request("memory.remove", { id: "e2e_key" });
        // Real Git lifecycle roundtrip against bin/heav3ns-micro --stdio
        const changesList = await runtime.request("changes.list", {});
        expect(changesList.isGitRepo).toBe(true);
        expect(changesList.entries?.some((e) => e.path === "hello.txt")).toBe(true);
        const stageRes = await runtime.request("git.stage", { all: true });
        expect(stageRes.ok).toBe(true);
        const genMsgRes = await runtime.request("git.generateCommitMessage", {});
        expect(genMsgRes.message?.trim().length).toBeGreaterThan(0);
        const commitRes = await runtime.request("git.commit", { message: "chore: e2e test commit" });
        expect(commitRes.ok).toBe(true);
        const branchRes = await runtime.request("git.branchList", {});
        expect(branchRes.current).toBe("main");
        const checkoutRes = await runtime.request("git.checkout", {
            target: "feat/e2e-verify",
            create: true,
        });
        expect(checkoutRes.ok).toBe(true);
        // Full pillar parity: Computer Use, Browser DOM, Spatial Engine, Skill Forge, State Integrity, Swarm Stream, Task Deferral, GitHub Status & Git Log
        const [cuaCapture, cuaHealth, cuaObserve, cuaInterpret, cuaPatterns, browserSnap, spatialHealth, spatialGround, stateInspect, swarmStream, deferStatus, ghStatus, gitLog,] = await Promise.all([
            runtime.request("computer.capture", {}),
            runtime.request("computer.health", {}),
            runtime.request("computer.observe", {}),
            runtime.request("computer.interpret", {}),
            runtime.request("computer.patterns", {}),
            runtime.request("browser.snapshot", {}),
            runtime.request("spatial.health", {}),
            runtime.request("spatial.ground", { targetSelector: "#submit" }),
            runtime.request("state.inspect", {}),
            runtime.request("agentSwarm.formStream", {
                formationId: "formation-1",
                specialistId: "spec-1",
            }),
            runtime.request("task.deferStatus", {}),
            runtime.request("git.githubStatus", {}),
            runtime.request("git.log", {}),
        ]);
        const forgedSkill = await runtime.request("skills.forge", { prompt: "e2e-parity-verifier" });
        expect(cuaCapture).toBeDefined();
        expect(cuaHealth).toBeDefined();
        expect(cuaObserve).toBeDefined();
        expect(cuaInterpret).toBeDefined();
        expect(cuaPatterns).toBeDefined();
        expect(browserSnap).toBeDefined();
        expect(spatialHealth).toBeDefined();
        expect(spatialGround).toBeDefined();
        expect(forgedSkill).toBeDefined();
        expect(stateInspect.version).toBe(1);
        expect(swarmStream.formationId).toBe("formation-1");
        expect(deferStatus.enabled).toBe(true);
        expect(ghStatus.ok).toBe(true);
        expect(Array.isArray(gitLog.commits)).toBe(true);
        expect(gitLog.commits.length).toBeGreaterThan(0);
        // Real onboarding / MEOWACC telemetry status roundtrip
        const meowStatus = await runtime.request("meowaccStatus", {
            sync: false,
        });
        expect(typeof meowStatus.authenticated).toBe("boolean");
        const normalizedMeow = normalizeMeowAccSummary(meowStatus);
        expect(normalizedMeow.effectivePermissions.tier.length).toBeGreaterThan(0);
        const telemetrySnap = controller.getExecutionTelemetrySnapshot();
        expect(telemetrySnap.connected).toBe(true);
        expect(telemetrySnap.lifecyclePhase).toBe("created");
        await controller.dispose();
        controller = undefined;
        expect(runtime.isRunning()).toBe(false);
        expect(runtime.getHealth().crashCount).toBe(0);
    }, 20_000);
});
//# sourceMappingURL=runtimeIntegration.test.js.map