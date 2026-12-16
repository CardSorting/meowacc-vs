/** [LAYER: CORE] */
import { resolveExecutionPosture } from "@core/controller/providerMapping";
import { Empty } from "@shared/proto/dietcode/common";
import { PlanActMode, TerminalProfile, TerminalProfiles, UpdateTerminalConnectionTimeoutResponse, } from "@shared/proto/dietcode/state";
export async function subscribeToState(controller, _request, responseStream, requestId, context) {
    await controller.stateSubscriptions.subscribe(responseStream, () => controller.getStateProto(), {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function updateSettings(controller, request) {
    const patch = {};
    if (request.mode !== undefined) {
        patch.mode = request.mode === PlanActMode.PLAN ? "plan" : "act";
    }
    if (request.preferredLanguage !== undefined)
        patch.preferredLanguage = request.preferredLanguage;
    if (request.planActSeparateModelsSetting !== undefined)
        patch.planActSeparateModelsSetting = request.planActSeparateModelsSetting;
    if (request.enableCheckpointsSetting !== undefined)
        patch.enableCheckpointsSetting = request.enableCheckpointsSetting;
    if (request.shellIntegrationTimeout !== undefined)
        patch.shellIntegrationTimeout = request.shellIntegrationTimeout;
    if (request.terminalReuseEnabled !== undefined)
        patch.terminalReuseEnabled = request.terminalReuseEnabled;
    if (request.mcpResponsesCollapsed !== undefined)
        patch.mcpResponsesCollapsed = request.mcpResponsesCollapsed;
    if (request.terminalOutputLineLimit !== undefined)
        patch.terminalOutputLineLimit = request.terminalOutputLineLimit;
    if (request.strictPlanModeEnabled !== undefined)
        patch.strictPlanModeEnabled = request.strictPlanModeEnabled;
    if (request.useAutoCondense !== undefined)
        patch.useAutoCondense = request.useAutoCondense;
    if (request.customPrompt !== undefined)
        patch.customPrompt = request.customPrompt;
    if (request.defaultTerminalProfile !== undefined)
        patch.defaultTerminalProfile = request.defaultTerminalProfile;
    if (request.yoloModeToggled !== undefined)
        patch.yoloModeToggled = request.yoloModeToggled;
    if (request.vscodeTerminalExecutionMode !== undefined)
        patch.vscodeTerminalExecutionMode = request.vscodeTerminalExecutionMode;
    if (request.maxConsecutiveMistakes !== undefined)
        patch.maxConsecutiveMistakes = request.maxConsecutiveMistakes;
    if (request.nativeToolCallEnabled !== undefined)
        patch.nativeToolCallSetting = request.nativeToolCallEnabled;
    if (request.enableParallelToolCalling !== undefined)
        patch.enableParallelToolCalling = request.enableParallelToolCalling;
    if (request.backgroundEditEnabled !== undefined)
        patch.backgroundEditEnabled = request.backgroundEditEnabled;
    if (request.optOutOfRemoteConfig !== undefined)
        patch.optOutOfRemoteConfig = request.optOutOfRemoteConfig;
    if (request.doubleCheckCompletionEnabled !== undefined)
        patch.doubleCheckCompletionEnabled = request.doubleCheckCompletionEnabled;
    if (request.focusChainSettings !== undefined)
        patch.focusChainSettings = request.focusChainSettings;
    if (request.browserSettings !== undefined) {
        const existing = controller.storage.globalState.get("browserSettings") ?? {};
        const existingViewport = existing.viewport ?? {};
        const merged = {
            ...existing,
            viewport: {
                width: existingViewport.width ?? 900,
                height: existingViewport.height ?? 600,
            },
        };
        for (const [key, value] of Object.entries(request.browserSettings)) {
            if (value !== undefined) {
                merged[key] = value;
            }
        }
        patch.browserSettings = merged;
    }
    if (request.agentSwarmEnabled !== undefined)
        patch.agentSwarmEnabled = request.agentSwarmEnabled;
    if (request.apiConfiguration) {
        await controller.updateApiConfiguration(request.apiConfiguration);
    }
    if (Object.keys(patch).length > 0) {
        await controller.updatePersistedSettings(patch);
    }
    if (request.mode !== undefined || request.yoloModeToggled !== undefined) {
        const state = await controller.getExtensionState();
        const posture = resolveExecutionPosture(state.mode, state.yoloModeToggled, state.autoApprovalSettings.actions.editFiles);
        await controller.setActivePosture(posture);
    }
    return Empty.create({});
}
export async function updateAutoApprovalSettings(controller, request) {
    await controller.updatePersistedSettings({
        autoApprovalSettings: {
            version: request.version,
            actions: request.actions ?? {},
            enableNotifications: request.enableNotifications,
        },
    });
    return Empty.create({});
}
export async function toggleFavoriteModel(controller, request) {
    const current = controller.storage.globalState.get("favoritedModelIds") ?? [];
    const exists = current.includes(request.value);
    const next = exists ? current.filter((id) => id !== request.value) : [...current, request.value];
    await controller.updatePersistedSettings({ favoritedModelIds: next });
    return Empty.create({});
}
export async function resetState(controller, request) {
    await controller.resetState(Boolean(request.global));
    return Empty.create({});
}
export async function updateTerminalConnectionTimeout(controller, request) {
    const timeoutMs = request.timeoutMs ?? 4000;
    await controller.updatePersistedSettings({ shellIntegrationTimeout: timeoutMs });
    return UpdateTerminalConnectionTimeoutResponse.create({ timeoutMs });
}
export async function getAvailableTerminalProfiles(_controller, _request) {
    const profiles = [
        TerminalProfile.create({
            id: "default",
            name: "Default",
            description: "System default shell",
        }),
    ];
    if (process.platform === "win32") {
        profiles.push(TerminalProfile.create({ id: "powershell", name: "PowerShell" }));
    }
    else {
        profiles.push(TerminalProfile.create({ id: "zsh", name: "zsh", path: "/bin/zsh" }));
        profiles.push(TerminalProfile.create({ id: "bash", name: "bash", path: "/bin/bash" }));
    }
    return TerminalProfiles.create({ profiles });
}
//# sourceMappingURL=index.js.map