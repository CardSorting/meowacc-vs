/** [LAYER: CORE] */
import type { IController } from "@core/controller/types"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import { Empty, type EmptyRequest } from "@shared/proto/dietcode/common"
import type { OpenRouterCompatibleModelInfo, UpdateApiConfigurationPartialRequest } from "@shared/proto/dietcode/models"

export async function refreshOpenRouterModelsRpc(
	controller: IController,
	_request: EmptyRequest,
): Promise<OpenRouterCompatibleModelInfo> {
	return controller.refreshOpenRouterModels()
}

export async function subscribeToOpenRouterModels(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<OpenRouterCompatibleModelInfo>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.openRouterModelsSubscriptions.subscribe(
		responseStream,
		() => controller.getOpenRouterModels(),
		{
			registry: controller.requestRegistry,
			requestId,
			signal: context?.signal,
		},
	)
}

export async function updateApiConfigurationPartial(
	controller: IController,
	request: UpdateApiConfigurationPartialRequest,
): Promise<Empty> {
	const config = (request.apiConfiguration ?? {}) as unknown as Record<string, unknown>
	const maskPaths = request.updateMask ?? []
	await controller.updateApiConfiguration(config, maskPaths)
	return Empty.create({})
}
