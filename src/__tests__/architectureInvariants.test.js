// [LAYER: UI]
import * as fs from "node:fs";
import * as path from "node:path";
import { serviceHandlers } from "@generated/protobus/services";
import { describe, expect, it } from "vitest";
function walkTsFiles(dir) {
    if (!fs.existsSync(dir))
        return [];
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === "generated" || entry.name === "node_modules" || full.endsWith(path.join("shared", "proto")))
                continue;
            out.push(...walkTsFiles(full));
        }
        else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
            out.push(full);
        }
    }
    return out;
}
describe("MEOWACC-VS 5-Zone Joyzoning Architecture Invariants", () => {
    const srcRoot = path.resolve(__dirname, "..");
    it("keeps src/plumbing, src/domain, and src/core free of direct vscode imports", () => {
        const guarded = [
            ...walkTsFiles(path.join(srcRoot, "plumbing")),
            ...walkTsFiles(path.join(srcRoot, "domain")),
            ...walkTsFiles(path.join(srcRoot, "core")),
        ];
        for (const file of guarded) {
            const content = fs.readFileSync(file, "utf8");
            expect(content, `${file} must not import vscode directly`).not.toMatch(/from\s+["']vscode["']/);
        }
    });
    it("enforces geographic [LAYER: <ZONE>] header alignment across all 5 Joyzoning zones", () => {
        const zoneDirs = [
            ["plumbing", "PLUMBING"],
            ["domain", "DOMAIN"],
            ["infrastructure", "INFRASTRUCTURE"],
            ["core", "CORE"],
            ["ui", "UI"],
        ];
        for (const [folder, zone] of zoneDirs) {
            const files = walkTsFiles(path.join(srcRoot, folder));
            expect(files.length, `Expected files in src/${folder}`).toBeGreaterThan(0);
            for (const file of files) {
                const header = fs.readFileSync(file, "utf8").slice(0, 512);
                expect(header, `${file} must declare [LAYER: ${zone}]`).toContain(`[LAYER: ${zone}]`);
            }
        }
    });
    it("has zero leftover @shared/proto/app/ imports across src", () => {
        for (const file of walkTsFiles(srcRoot)) {
            const content = fs.readFileSync(file, "utf8");
            expect(content, `${file} has stale @shared/proto/app/ import`).not.toContain("@shared/proto/app/");
        }
    });
    it("keeps every non-generated source file under Tier 1 Optimal 800-line cap", () => {
        for (const file of walkTsFiles(srcRoot)) {
            const lines = fs.readFileSync(file, "utf8").split("\n").length;
            expect(lines, `${file} has ${lines} lines (cap 800)`).toBeLessThan(800);
        }
    });
    it("registers all 13 dietcode.* ProtoBus services in serviceHandlers", () => {
        const expectedServices = [
            "dietcode.AccountService",
            "dietcode.BrowserService",
            "dietcode.CheckpointsService",
            "dietcode.FileService",
            "dietcode.McpService",
            "dietcode.ModelsService",
            "dietcode.RuntimeService",
            "dietcode.SlashService",
            "dietcode.StateService",
            "dietcode.TaskService",
            "dietcode.UiService",
            "dietcode.WebService",
            "dietcode.WorktreeService",
        ];
        for (const svc of expectedServices) {
            expect(serviceHandlers[svc], `Missing serviceHandler ${svc}`).toBeDefined();
        }
    });
    it("ships a valid .vscodeignore for lean VSIX packaging", () => {
        const vsixIgnorePath = path.resolve(srcRoot, "..", ".vscodeignore");
        expect(fs.existsSync(vsixIgnorePath)).toBe(true);
        const content = fs.readFileSync(vsixIgnorePath, "utf8");
        expect(content).toContain("**");
        expect(content).toContain("!dist/extension.js");
        expect(content).toContain("!webview-ui/build/**");
    });
});
//# sourceMappingURL=architectureInvariants.test.js.map