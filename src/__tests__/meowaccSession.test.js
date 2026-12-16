// [LAYER: UI]
import { cancelMeowAccDeviceFlow, signInMeowAcc, signOutMeowAcc, startMeowAccDeviceFlow, switchMeowAccWorkspace, syncMeowAccEntitlement, } from "@core/controller/runtime/onboardingAndTelemetry";
import { allowsPosture, clampPosture, deriveMeowAccPermissions, nextAllowedPosture, normalizeMeowAccSummary, } from "@core/runtime/meowaccSession";
import { RuntimeServiceClient } from "@generated/client/rpc-client";
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common";
import { MeowAccDeviceStartRequest, MeowAccSignInRequest } from "@shared/proto/dietcode/runtime";
import { createTestRpcHarness } from "@testing/harness";
import { afterEach, describe, expect, it } from "vitest";
class MockMeowAccRuntime {
    calls = [];
    pollResponses = [];
    syncShouldFail = false;
    signedIn = false;
    activeTier = "solo";
    listeners = new Set();
    running = true;
    async start() {
        return { protocol: 1, runtime: "heav3ns-micro", workspace: "/tmp/ws", session: "s1", path: "/tmp/ws" };
    }
    isRunning() {
        return this.running;
    }
    async request(method, params = {}) {
        this.calls.push({ method, params });
        if (method === "meowaccDeviceStart") {
            return {
                endpointUrl: "https://meowacc.com",
                deviceCode: "dev_123",
                userCode: "MEOW-999",
                verificationUri: "https://meowacc.com/auth/device",
                expiresInSecs: 120,
                intervalSecs: 1,
                authProvider: params.provider ?? "meowacc",
            };
        }
        if (method === "meowaccDevicePoll") {
            const next = this.pollResponses.shift() ?? { status: "pending" };
            return next;
        }
        if (method === "meowaccSignIn") {
            this.signedIn = true;
            this.activeTier = String(params.tier ?? "solo");
            return {
                authenticated: true,
                legalAccepted: Boolean(params.acceptTerms && params.acceptPrivacy && params.acceptTelemetry),
                telemetryOptIn: Boolean(params.acceptTelemetry),
                accountId: "acc_1",
                displayName: params.displayName ?? "Pilot",
                orgId: "org_solo",
                orgName: params.workspaceName ?? "Solo Desk",
                planTier: this.activeTier,
                seatRole: "member",
                seatStatus: "active",
                workspaces: [{ orgId: "org_solo", name: "Solo Desk", tier: this.activeTier, active: true }],
            };
        }
        if (method === "meowaccStatus") {
            if (this.syncShouldFail && params.sync) {
                throw new Error("network timeout");
            }
            if (!this.signedIn) {
                return { authenticated: false };
            }
            return {
                authenticated: true,
                legalAccepted: true,
                telemetryOptIn: true,
                accountId: "acc_1",
                displayName: "Pilot",
                orgId: "org_studio",
                orgName: "Studio Prime",
                planTier: params.sync ? "studio" : this.activeTier,
                seatRole: "owner",
                seatStatus: "active",
                workspaces: [
                    { orgId: "org_studio", name: "Studio Prime", tier: "studio", active: true },
                    { orgId: "org_ent", name: "Enterprise Core", tier: "enterprise", active: false },
                ],
            };
        }
        if (method === "meowaccSwitchOrg") {
            return {
                authenticated: true,
                legalAccepted: true,
                telemetryOptIn: true,
                accountId: "acc_1",
                displayName: "Pilot",
                orgId: params.orgId,
                orgName: "Enterprise Core",
                planTier: "enterprise",
                seatRole: "owner",
                seatStatus: "active",
                workspaces: [
                    { orgId: "org_studio", name: "Studio Prime", tier: "studio", active: false },
                    { orgId: "org_ent", name: "Enterprise Core", tier: "enterprise", active: true },
                ],
            };
        }
        return { ok: true };
    }
    onEvent(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    getInfo() {
        return { binaryPath: "mock", workspacePath: "/tmp/ws", capabilities: ["native"] };
    }
    getHealth() {
        return {
            running: this.running,
            binaryPath: "mock",
            workspacePath: "/tmp/ws",
            version: "1.1.12",
            uptimeMs: 1000,
            crashCount: 0,
            restartEpoch: 1,
            stderrTail: [],
            capabilities: ["native"],
        };
    }
    async dispose() {
        this.running = false;
        this.listeners.clear();
    }
}
describe("MeowAccSession Permissions & Normalization", () => {
    it("derives canonical tier/role permission matrix with advisory-only capBreached", () => {
        const solo = deriveMeowAccPermissions("solo", "member", true);
        expect(solo.tier).toBe("solo");
        expect(solo.seatLimit).toBe(1);
        expect(solo.agentSwarmEnabled).toBe(false);
        expect(allowsPosture(solo, "full_access")).toBe(false);
        expect(clampPosture(solo, "full_access")).toBe("accept_edits");
        expect(nextAllowedPosture(solo, "plan")).toBe("ask");
        const studio = deriveMeowAccPermissions("studio", "lead", false);
        expect(studio.agentSwarmEnabled).toBe(true);
        expect(studio.criticalReviewEnabled).toBe(false);
        expect(allowsPosture(studio, "auto_review")).toBe(true);
        const ent = deriveMeowAccPermissions("enterprise", "owner", true);
        expect(ent.criticalReviewEnabled).toBe(true);
        expect(allowsPosture(ent, "full_access")).toBe(true);
        const finance = deriveMeowAccPermissions("enterprise", "finance", false);
        expect(finance.allowedPostures).toEqual(["plan", "ask"]);
        expect(finance.agentSwarmEnabled).toBe(false);
        expect(clampPosture(finance, "accept_edits")).toBe("ask");
    });
    it("normalizes Rust camelCase workspaces[].name and operational unlock state", () => {
        const active = normalizeMeowAccSummary({
            authenticated: true,
            legalAccepted: true,
            planTier: "studio",
            seatRole: "owner",
            seatStatus: "active",
            orgId: "org_1",
            workspaces: [{ orgId: "org_1", name: "Alpha Studio", tier: "studio", active: true }],
        });
        expect(active.isOperationalAccessUnlocked).toBe(true);
        expect(active.workspaces[0]?.name).toBe("Alpha Studio");
        expect(active.permissionsSummaryLine).toContain("Small Studio");
        const suspended = normalizeMeowAccSummary({
            authenticated: true,
            legalAccepted: true,
            seatStatus: "suspended",
        });
        expect(suspended.isOperationalAccessUnlocked).toBe(false);
    });
});
describe("MEOW/ACC Auth & Device-Code Flow Controller Integration", () => {
    let harness;
    afterEach(async () => {
        if (harness) {
            await harness.dispose();
            harness = undefined;
        }
    });
    it("handles device-code polling (pending -> approved), Google provider, and cancel cleanly", async () => {
        const rt = new MockMeowAccRuntime();
        rt.pollResponses = [
            { status: "pending" },
            {
                status: "approved",
                summary: {
                    authenticated: true,
                    legalAccepted: true,
                    telemetryOptIn: true,
                    accountId: "acc_dev",
                    displayName: "Device Pilot",
                    planTier: "studio",
                    seatRole: "owner",
                    seatStatus: "active",
                },
            },
        ];
        harness = createTestRpcHarness({ runtime: rt });
        const { controller } = harness;
        const events = [];
        const unsub = RuntimeServiceClient.subscribeToRuntimeEvents(EmptyRequest.create({}), {
            onResponse: (ev) => events.push({ eventType: ev.eventType, payloadJson: ev.payloadJson }),
        });
        const startRes = await startMeowAccDeviceFlow(controller, MeowAccDeviceStartRequest.create({ provider: "google" }));
        expect(startRes.ok).toBe(true);
        expect(JSON.parse(startRes.json).userCode).toBe("MEOW-999");
        expect(rt.calls.some((c) => c.method === "meowaccDeviceStart" && c.params.provider === "google")).toBe(true);
        const cancelRes = await cancelMeowAccDeviceFlow(controller, EmptyRequest.create({}));
        expect(cancelRes.ok).toBe(true);
        expect(events.some((e) => e.eventType === "meowacc.device")).toBe(true);
        unsub();
    });
    it("normalizes register->signup, enforces tier posture clamp, syncs entitlement, switches workspace, and signs out", async () => {
        const rt = new MockMeowAccRuntime();
        harness = createTestRpcHarness({ runtime: rt });
        const { controller } = harness;
        await controller.setActivePosture("full_access");
        const signInRes = await signInMeowAcc(controller, MeowAccSignInRequest.create({
            mode: "register",
            email: "solo@meowacc.dev",
            password: "pw",
            displayName: "Solo Dev",
            workspaceName: "Solo Desk",
            tier: "solo",
            acceptTerms: true,
            acceptPrivacy: true,
            acceptTelemetry: true,
        }));
        expect(signInRes.ok).toBe(true);
        const signInCall = rt.calls.find((c) => c.method === "meowaccSignIn");
        expect(signInCall?.params.mode).toBe("signup");
        expect(signInCall?.params.tier).toBe("solo");
        // Solo tier clamps full_access down to accept_edits
        expect(controller.getActivePosture()).toBe("accept_edits");
        // Transient entitlement sync failure preserves local session
        rt.syncShouldFail = true;
        const failSync = await syncMeowAccEntitlement(controller, EmptyRequest.create({}));
        expect(failSync.ok).toBe(false);
        expect(controller.meowaccSession.getStatus().authenticated).toBe(true);
        // Successful entitlement sync upgrades session to studio
        rt.syncShouldFail = false;
        const okSync = await syncMeowAccEntitlement(controller, EmptyRequest.create({}));
        expect(okSync.ok).toBe(true);
        expect(controller.meowaccSession.getStatus().planTier).toBe("studio");
        // Switch workspace to enterprise
        const swRes = await switchMeowAccWorkspace(controller, StringRequest.create({ value: "org_ent" }));
        expect(swRes.ok).toBe(true);
        expect(controller.meowaccSession.getStatus().planTier).toBe("enterprise");
        // Sign out clears session
        const outRes = await signOutMeowAcc(controller, EmptyRequest.create({}));
        expect(outRes.ok).toBe(true);
        expect(controller.meowaccSession.getStatus().authenticated).toBe(false);
    });
});
//# sourceMappingURL=meowaccSession.test.js.map