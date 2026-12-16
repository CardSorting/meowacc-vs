/** [LAYER: CORE] */
import { makeControllerStreamHandler } from "@core/controller/rpcHelpers"
import type { IController } from "@core/controller/types"
import { Empty, type EmptyRequest } from "@shared/proto/dietcode/common"
import type { OpenRouterCompatibleModelInfo, UpdateApiConfigurationPartialRequest } from "@shared/proto/dietcode/models"

export async function refreshOpenRouterModelsRpc(
	controller: IController,
	_request: EmptyRequest,
): Promise<OpenRouterCompatibleModelInfo> {
	return controller.refreshOpenRouterModels()
}

export const subscribeToOpenRouterModels = makeControllerStreamHandler<OpenRouterCompatibleModelInfo>(
	(controller) => controller.openRouterModelsSubscriptions,
	(controller) => () => controller.getOpenRouterModels(),
)

export async function updateApiConfigurationPartial(
	controller: IController,
	request: UpdateApiConfigurationPartialRequest,
): Promise<Empty> {
	const config = (request.apiConfiguration ?? {}) as unknown as Record<string, unknown>
	const maskPaths = request.updateMask ?? []
	await controller.updateApiConfiguration(config, maskPaths)
	return Empty.create({})
}
