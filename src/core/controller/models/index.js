import { Empty } from "@shared/proto/dietcode/common";
export async function refreshOpenRouterModelsRpc(controller, _request) {
    return controller.refreshOpenRouterModels();
}
export async function subscribeToOpenRouterModels(controller, _request, responseStream, requestId, context) {
    await controller.openRouterModelsSubscriptions.subscribe(responseStream, () => controller.getOpenRouterModels(), {
        registry: controller.requestRegistry,
        requestId,
        signal: context?.signal,
    });
}
export async function updateApiConfigurationPartial(controller, request) {
    const config = (request.apiConfiguration ?? {});
    const maskPaths = request.updateMask ?? [];
    await controller.updateApiConfiguration(config, maskPaths);
    return Empty.create({});
}
//# sourceMappingURL=index.js.map