/** [LAYER: CORE] */
import { mapRuntimeCatalogToOpenRouterModels, normalizeProviderId, normalizeWebviewProviderId, PROTO_PROVIDER_TO_RUNTIME_ID, resolveExecutionPosture, resolveSelectedModelId, } from "@core/controller/index";
import { ApiProvider } from "@shared/proto/dietcode/models";
import { describe, expect, it } from "vitest";
describe("providerMapping parity", () => {
    it("maps all ApiProvider enum values to canonical HEAV3NS-MICRO provider IDs", () => {
        expect(normalizeProviderId(ApiProvider.ANTHROPIC)).toBe("anthropic");
        expect(normalizeProviderId(ApiProvider.OPENROUTER)).toBe("openrouter");
        expect(normalizeProviderId(ApiProvider.OPENAI)).toBe("openai");
        expect(normalizeProviderId(ApiProvider.OPENAI_NATIVE)).toBe("openai");
        expect(normalizeProviderId(ApiProvider.OPENAI_CODEX)).toBe("openai-codex");
        expect(normalizeProviderId(ApiProvider.GEMINI)).toBe("gemini");
        expect(normalizeProviderId(ApiProvider.DEEPSEEK)).toBe("deepseek");
        expect(normalizeProviderId(ApiProvider.NOUSRESEARCH)).toBe("nous-research");
        expect(normalizeProviderId(ApiProvider.CLINE_PASS)).toBe("cline-pass");
        expect(normalizeProviderId(ApiProvider.CLOUDFLARE)).toBe("cloudflare");
        expect(normalizeProviderId(ApiProvider.CLAUDE_SUBSCRIPTION_DIRECTSDK)).toBe("claude-subscription-directsdk-experimental");
        expect(Object.keys(PROTO_PROVIDER_TO_RUNTIME_ID).length).toBeGreaterThanOrEqual(45);
    });
    it("parses string-slug models.list catalogs without undefined keys", () => {
        const mapped = mapRuntimeCatalogToOpenRouterModels({
            provider: "openrouter",
            model: "anthropic/claude-sonnet-4",
            providers: [
                {
                    id: "openrouter",
                    models: ["anthropic/claude-sonnet-4", "openai/gpt-4.1"],
                },
                {
                    id: "deepseek",
                    models: ["deepseek-chat", "deepseek-reasoner"],
                },
            ],
        });
        expect(mapped["anthropic/claude-sonnet-4"]).toBeDefined();
        expect(mapped["openai/gpt-4.1"]).toBeDefined();
        expect(mapped["deepseek/deepseek-chat"]).toBeDefined();
        expect(mapped["deepseek/deepseek-reasoner"]).toBeDefined();
        expect(Object.keys(mapped).some((k) => k.includes("undefined"))).toBe(false);
    });
    it("maps 5-stop ExecutionPosture cleanly", () => {
        expect(resolveExecutionPosture("plan", false, false)).toBe("plan");
        expect(resolveExecutionPosture("act", true, false)).toBe("full_access");
        expect(resolveExecutionPosture("act", false, true)).toBe("accept_edits");
        expect(resolveExecutionPosture("act", false, false, "auto_review")).toBe("auto_review");
        expect(resolveExecutionPosture("act", false, false, "ask")).toBe("ask");
    });
    it("normalizes protobuf enums to webview provider strings and resolves provider-specific model IDs", () => {
        expect(normalizeWebviewProviderId(ApiProvider.NOUSRESEARCH)).toBe("nousResearch");
        expect(normalizeWebviewProviderId(ApiProvider.OPENAI_NATIVE)).toBe("openai-native");
        expect(normalizeWebviewProviderId(ApiProvider.OPENAI_CODEX)).toBe("openai-codex");
        expect(resolveSelectedModelId({ actModeOpenRouterModelId: "anthropic/claude-sonnet-4", actModeApiModelId: "fallback" }, "act", "openrouter")).toBe("anthropic/claude-sonnet-4");
        expect(resolveSelectedModelId({ planModeNousResearchModelId: "hermes-3" }, "plan", "nousResearch")).toBe("hermes-3");
    });
});
//# sourceMappingURL=providerMapping.test.js.map