/** [LAYER: CORE] */
import { getDomainLogger } from "@domain/interfaces/index";
import { cancelMeowAccDeviceLinkFlow, startMeowAccDeviceLinkFlow } from "@core/controller/account/index";
import { normalizeProviderId, normalizeWebviewProviderId, resolveExecutionPosture, SECRET_KEY_TO_RUNTIME_PROVIDER } from "@core/controller/providerMapping";
import { listTaskHistoryFromStorage } from "@core/controller/taskHistory";
import { normalizeMeowAccSummary } from "@core/runtime/meowaccSession";
import { ZERO_KEY_LOCAL_PROVIDERS } from "@domain/runtime-types";
import { RuntimeEventMessage, RuntimeJsonResponse, } from "@shared/proto/dietcode/runtime";
const RUNTIME_PROVIDER_TO_SECRET_KEY = {
    anthropic: "apiKey",
    openai: "openAiNativeApiKey",
    openrouter: "openRouterApiKey",
    gemini: "geminiApiKey",
    deepseek: "deepSeekApiKey",
    xai: "xaiApiKey",
    mistral: "mistralApiKey",
    groq: "groqApiKey",
    ollama: "ollamaApiKey",
    dietcode: "dietcodeApiKey",
};
function hasStoredKeyForProvider(controller, runtimeProvider) {
    if (!runtimeProvider) {
        for (const key of Object.keys(SECRET_KEY_TO_RUNTIME_PROVIDER)) {
            if (controller.storage.secrets.get(key))
                return true;
        }
        return false;
    }
    for (const [secretKey, prov] of Object.entries(SECRET_KEY_TO_RUNTIME_PROVIDER)) {
        if (prov === runtimeProvider && controller.storage.secrets.get(secretKey)) {
            return true;
        }
    }
    return false;
}
function isZeroKeyLocalProvider(provider) {
    if (!provider)
        return false;
    return ZERO_KEY_LOCAL_PROVIDERS.includes(provider.toLowerCase());
}
function getRetiredProviderNotice(provider) {
    const p = (provider ?? "").trim().toLowerCase();
    if (p === "bard" || p === "palm") {
        return `Provider '${p}' is retired. Switch to 'gemini' with a Google Gemini API key.`;
    }
    if (p === "codex-cli") {
        return "Provider 'codex-cli' is retired. Use 'openai-codex' (ChatGPT OAuth) or 'openai' instead.";
    }
    return null;
}
export async function getOnboardingStatus(controller, _request, context) {
    if (controller.runtime && !controller.runtime.isRunning()) {
        await controller.ensureRuntime().catch(() => null);
    }
    const globalAll = controller.storage.globalState.getAll();
    const apiConfig = globalAll.apiConfiguration ?? {};
    const mode = globalAll.mode === "plan" ? "plan" : "act";
    const rawProvider = (mode === "plan" ? apiConfig.planModeApiProvider : apiConfig.actModeApiProvider) ?? apiConfig.actModeApiProvider;
    const runtimeProvider = normalizeProviderId(rawProvider);
    const activeModel = (mode === "plan" ? apiConfig.planModeApiModelId : apiConfig.actModeApiModelId) ?? apiConfig.actModeApiModelId;
    const health = controller.runtime?.getHealth() ?? {
        running: false,
        binaryPath: "",
        workspacePath: "",
        uptimeMs: 0,
        crashCount: 0,
        restartEpoch: 0,
        stderrTail: [],
        capabilities: [],
    };
    let meowacc;
    let availableProviders = [];
    if (controller.runtime?.isRunning()) {
        const [meowRes, provRes] = await Promise.allSettled([
            controller.runtime.request("meowaccStatus", { sync: false }, { signal: context?.signal }),
            controller.runtime.request("providers.list", {}, { signal: context?.signal }),
        ]);
        if (meowRes.status === "fulfilled") {
            meowacc = meowRes.value;
            await controller.applyMeowAccSummary(meowacc);
        }
        if (provRes.status === "fulfilled" && Array.isArray(provRes.value?.providers)) {
            availableProviders = provRes.value.providers;
        }
    }
    const normalizedMeow = meowacc ? normalizeMeowAccSummary(meowacc) : controller.meowaccSession.getStatus();
    const hasApiKey = hasStoredKeyForProvider(controller, runtimeProvider);
    const localZeroKey = isZeroKeyLocalProvider(runtimeProvider);
    const codexAuthenticated = Boolean(globalAll.openAiCodexIsAuthenticated);
    const meowAuthenticated = Boolean(normalizedMeow.authenticated || globalAll.meowaccAuthenticated);
    const telemetryOptIn = Boolean(meowacc?.telemetryOptIn ?? globalAll.telemetryOptIn ?? false);
    const legalAccepted = Boolean(meowacc?.legalAccepted ?? globalAll.legalAccepted ?? false);
    const rawProviderStr = typeof rawProvider === "string" ? rawProvider : "";
    const retiredProviderNotice = getRetiredProviderNotice(rawProviderStr || runtimeProvider);
    return RuntimeJsonResponse.create({
        ok: true,
        json: JSON.stringify({
            welcomeViewCompleted: Boolean(globalAll.welcomeViewCompleted ?? false),
            isNewUser: Boolean(globalAll.isNewUser ?? false),
            telemetryOptIn,
            legalAccepted,
            activePosture: controller.getActivePosture(),
            retiredProviderNotice,
            runtimeHealth: {
                running: health.running,
                version: health.version,
                workspacePath: health.workspacePath,
                binaryPath: health.binaryPath,
            },
            providerReadiness: {
                provider: runtimeProvider ?? rawProviderStr,
                model: typeof activeModel === "string" ? activeModel : "",
                hasApiKey,
                localZeroKey,
                codexAuthenticated,
                meowAuthenticated,
                ready: hasApiKey || localZeroKey || codexAuthenticated || meowAuthenticated,
            },
            meowacc: normalizedMeow,
            deviceFlow: controller.meowaccSession.getDeviceFlow(),
            availableProviders,
        }),
    });
}
export async function completeOnboarding(controller, request, _context) {
    if (request.apiKey) {
        getDomainLogger().registerSecret(request.apiKey);
    }
    if (!request.skipped && request.provider) {
        const runtimeProvider = normalizeProviderId(request.provider) ?? request.provider.trim().toLowerCase();
        const webviewProvider = normalizeWebviewProviderId(request.provider) ?? runtimeProvider;
        const configPatch = {
            actModeApiProvider: webviewProvider,
            planModeApiProvider: webviewProvider,
        };
        if (request.model?.trim()) {
            configPatch.actModeApiModelId = request.model.trim();
            configPatch.planModeApiModelId = request.model.trim();
        }
        if (request.baseUrl?.trim()) {
            if (runtimeProvider === "ollama") {
                configPatch.ollamaBaseUrl = request.baseUrl.trim();
            }
            else if (runtimeProvider === "lmstudio") {
                configPatch.lmStudioBaseUrl = request.baseUrl.trim();
            }
            else {
                configPatch.openAiBaseUrl = request.baseUrl.trim();
            }
        }
        const secretKey = RUNTIME_PROVIDER_TO_SECRET_KEY[runtimeProvider];
        if (request.apiKey?.trim() && secretKey) {
            configPatch[secretKey] = request.apiKey.trim();
        }
        await controller.updateApiConfiguration(configPatch);
        if (request.apiKey?.trim() && !secretKey && controller.runtime?.isRunning()) {
            await controller.runtime
                .request("provider.saveKey", { provider: runtimeProvider, apiKey: request.apiKey.trim(), persist: true })
                .catch(() => undefined);
        }
    }
    if (!request.skipped && request.posture) {
        const posture = resolveExecutionPosture("act", false, false, request.posture);
        await controller.setActivePosture(posture);
    }
    const legalAccepted = Boolean(request.acceptTerms && request.acceptPrivacy);
    await controller.updatePersistedSettings({
        welcomeViewCompleted: true,
        isNewUser: false,
        telemetryOptIn: Boolean(request.acceptTelemetry),
        ...(legalAccepted ? { legalAccepted: true, legalAcceptedAt: Date.now() } : {}),
    });
    await controller.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
        eventType: "onboarding.completed",
        payloadJson: JSON.stringify({
            skipped: Boolean(request.skipped),
            telemetryOptIn: Boolean(request.acceptTelemetry),
            legalAccepted,
        }),
        seq: 0,
    }));
    await controller.emitTelemetryUpdated();
    return RuntimeJsonResponse.create({
        ok: true,
        json: JSON.stringify({
            welcomeViewCompleted: true,
            telemetryOptIn: Boolean(request.acceptTelemetry),
            legalAccepted,
        }),
    });
}
export async function signInMeowAcc(controller, request, context) {
    if (request.password) {
        getDomainLogger().registerSecret(request.password);
    }
    const rt = await controller.ensureRuntime();
    if (!rt) {
        return RuntimeJsonResponse.create({
            ok: false,
            json: "{}",
            error: "heav3ns-micro runtime is not running",
        });
    }
    try {
        const rawMode = (request.mode || "login").trim().toLowerCase();
        const normalizedMode = rawMode === "register" ? "signup" : rawMode;
        const summary = await rt.request("meowaccSignIn", {
            mode: normalizedMode,
            ...(request.email ? { email: request.email } : {}),
            ...(request.password ? { password: request.password } : {}),
            ...(request.displayName ? { displayName: request.displayName } : {}),
            ...(request.workspaceName ? { workspaceName: request.workspaceName } : {}),
            ...(request.tier ? { tier: request.tier } : {}),
            ...(request.endpoint ? { endpoint: request.endpoint } : {}),
            acceptTerms: Boolean(request.acceptTerms),
            acceptPrivacy: Boolean(request.acceptPrivacy),
            acceptTelemetry: Boolean(request.acceptTelemetry),
        }, { signal: context?.signal });
        const normalized = await controller.applyMeowAccSummary(summary);
        return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) });
    }
    catch (error) {
        return RuntimeJsonResponse.create({
            ok: false,
            json: "{}",
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
export async function getExecutionTelemetry(controller, _request, context) {
    const globalAll = controller.storage.globalState.getAll();
    const snapshot = controller.getExecutionTelemetrySnapshot();
    const taskHistory = listTaskHistoryFromStorage(controller.storage);
    let tokensIn = 0;
    let tokensOut = 0;
    let cacheReads = 0;
    let cacheWrites = 0;
    let totalCostUsd = 0;
    for (const item of taskHistory) {
        tokensIn += item.tokensIn ?? 0;
        tokensOut += item.tokensOut ?? 0;
        cacheReads += item.cacheReads ?? 0;
        cacheWrites += item.cacheWrites ?? 0;
        totalCostUsd += item.totalCost ?? 0;
    }
    const apiConfig = globalAll.apiConfiguration ?? {};
    const mode = globalAll.mode === "plan" ? "plan" : "act";
    const activeProvider = normalizeProviderId((mode === "plan" ? apiConfig.planModeApiProvider : apiConfig.actModeApiProvider) ?? apiConfig.actModeApiProvider);
    const activeModel = (mode === "plan" ? apiConfig.planModeApiModelId : apiConfig.actModeApiModelId) ?? apiConfig.actModeApiModelId;
    let meowacc = null;
    let creditWatch = null;
    let harnessTrends = null;
    if (controller.runtime?.isRunning()) {
        meowacc = await controller.runtime
            .request("meowaccStatus", { sync: false }, { signal: context?.signal })
            .catch(() => null);
    }
    const telemetryOptIn = Boolean(meowacc?.telemetryOptIn ?? globalAll.telemetryOptIn ?? false);
    const legalAccepted = Boolean(meowacc?.legalAccepted ?? globalAll.legalAccepted ?? false);
    if (controller.runtime?.isRunning() && meowacc?.authenticated) {
        const [creditRes, trendsRes] = await Promise.allSettled([
            controller.runtime.request("meowaccCreditWatch", {}, { signal: context?.signal }),
            telemetryOptIn
                ? controller.runtime.request("meowaccHarnessTrends", {}, { signal: context?.signal })
                : Promise.resolve(null),
        ]);
        if (creditRes.status === "fulfilled")
            creditWatch = creditRes.value;
        if (trendsRes.status === "fulfilled")
            harnessTrends = trendsRes.value;
    }
    return RuntimeJsonResponse.create({
        ok: true,
        json: JSON.stringify({
            snapshot,
            telemetryOptIn,
            legalAccepted,
            sessionMetrics: {
                turns: taskHistory.length,
                tokensIn,
                tokensOut,
                cacheReads,
                cacheWrites,
                totalCostUsd,
                provider: activeProvider ?? "",
                model: typeof activeModel === "string" ? activeModel : "",
            },
            meowacc: meowacc ? normalizeMeowAccSummary(meowacc) : controller.meowaccSession.getStatus(),
            chatStorage: controller.storage.chatHistory.getStats(),
            creditWatch,
            harnessTrends,
        }),
    });
}
export async function setTelemetryOptIn(controller, request, _context) {
    const telemetryOptIn = Boolean(request.value);
    await controller.updatePersistedSettings({ telemetryOptIn });
    await controller.emitTelemetryUpdated();
    return RuntimeJsonResponse.create({
        ok: true,
        json: JSON.stringify({
            telemetryOptIn,
            syncedWithMeowAcc: Boolean(controller.storage.globalState.get("meowaccAuthenticated")),
        }),
    });
}
export async function startMeowAccDeviceFlow(controller, request) {
    try {
        const res = await startMeowAccDeviceLinkFlow(controller, {
            endpoint: request.endpoint,
            provider: request.provider,
        });
        return RuntimeJsonResponse.create({ ok: Boolean(res.deviceCode || res.verificationUri), json: JSON.stringify(res) });
    }
    catch (error) {
        return RuntimeJsonResponse.create({
            ok: false,
            json: "{}",
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
export async function cancelMeowAccDeviceFlow(controller, _request) {
    cancelMeowAccDeviceLinkFlow(controller);
    await controller.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
        eventType: "meowacc.device",
        payloadJson: JSON.stringify({ status: "cancelled" }),
        seq: 0,
    }));
    return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify({ cancelled: true }) });
}
export async function syncMeowAccEntitlement(controller, _request, context) {
    const rt = await controller.ensureRuntime();
    if (!rt) {
        return RuntimeJsonResponse.create({ ok: false, json: "{}", error: "heav3ns-micro runtime is not running" });
    }
    try {
        const summary = await rt.request("meowaccStatus", { sync: true }, { signal: context?.signal });
        const normalized = await controller.applyMeowAccSummary(summary);
        return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) });
    }
    catch (error) {
        return RuntimeJsonResponse.create({
            ok: false,
            json: JSON.stringify(controller.meowaccSession.getStatus()),
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
export async function switchMeowAccWorkspace(controller, request, context) {
    const rt = await controller.ensureRuntime();
    if (!rt) {
        return RuntimeJsonResponse.create({ ok: false, json: "{}", error: "heav3ns-micro runtime is not running" });
    }
    try {
        const summary = await rt.request("meowaccSwitchOrg", { orgId: request.value }, { signal: context?.signal });
        const normalized = await controller.applyMeowAccSummary(summary);
        return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) });
    }
    catch (error) {
        return RuntimeJsonResponse.create({
            ok: false,
            json: "{}",
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
export async function signOutMeowAcc(controller, _request, context) {
    cancelMeowAccDeviceLinkFlow(controller);
    if (controller.runtime?.isRunning()) {
        await controller.runtime.request("meowaccSignOut", {}, { signal: context?.signal }).catch(() => undefined);
    }
    const normalized = await controller.applyMeowAccSummary(null);
    return RuntimeJsonResponse.create({ ok: true, json: JSON.stringify(normalized) });
}
//# sourceMappingURL=onboardingAndTelemetry.js.map