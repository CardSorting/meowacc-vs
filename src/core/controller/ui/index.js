/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index";
import { Empty } from "@shared/proto/dietcode/common";
export async function initializeWebview(controller, _request) {
    await controller.broadcastState();
    void controller.ensureRuntime();
    return Empty.create({});
}
export async function openUrl(_controller, request) {
    await getHostProvider().hostBridge.envClient.openExternal(request);
    return Empty.create({});
}
export async function subscribeToAddToInput(controller, _request, responseStream, requestId, context) {
    await controller.addToInputSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToMcpButtonClicked(controller, _request, responseStream, requestId, context) {
    await controller.mcpButtonClickedSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToHistoryButtonClicked(controller, _request, responseStream, requestId, context) {
    await controller.historyButtonClickedSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToChatButtonClicked(controller, _request, responseStream, requestId, context) {
    await controller.chatButtonClickedSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToAccountButtonClicked(controller, _request, responseStream, requestId, context) {
    await controller.accountButtonClickedSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToSettingsButtonClicked(controller, _request, responseStream, requestId, context) {
    await controller.settingsButtonClickedSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToWorktreesButtonClicked(controller, _request, responseStream, requestId, context) {
    await controller.worktreesButtonClickedSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToPartialMessage(controller, _request, responseStream, requestId, context) {
    await controller.partialMessageSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToRelinquishControl(controller, _request, responseStream, requestId, context) {
    await controller.relinquishControlSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function subscribeToShowWebview(controller, _request, responseStream, requestId, context) {
    await controller.showWebviewSubscriptions.subscribe(responseStream, undefined, {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
//# sourceMappingURL=index.js.map