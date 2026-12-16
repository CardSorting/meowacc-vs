// [LAYER: CORE]
import { getHostProvider } from "@domain/interfaces/index"
import type { IController } from "@core/controller/types"
import type { SubscriptionManager } from "@core/rpc/index"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import { Empty, type EmptyRequest, type StringRequest } from "@shared/proto/dietcode/common"

/**
 * Subscribe a ProtoBus response stream to a controller subscription bus.
 */
export async function subscribeControllerStream<T>(
	controller: IController,
	bus: SubscriptionManager<T>,
	responseStream: StreamingResponseHandler<T>,
	getInitial?: () => Promise<T> | T,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await bus.subscribe(responseStream, getInitial, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

/**
 * Build a ProtoBus streaming subscription handler bound to a controller SubscriptionManager.
 */
export function makeControllerStreamHandler<T>(
	selectBus: (controller: IController) => SubscriptionManager<T>,
	getInitial?: (controller: IController) => () => Promise<T> | T,
) {
	return async (
		controller: IController,
		_request: EmptyRequest,
		responseStream: StreamingResponseHandler<T>,
		requestId?: string,
		context?: RpcContext,
	): Promise<void> =>
		subscribeControllerStream(
			controller,
			selectBus(controller),
			responseStream,
			getInitial ? getInitial(controller) : undefined,
			requestId,
			context,
		)
}

/**
 * Invoke a HostBridge envClient string method and return Empty.
 */
export async function runEnvStringAction(
	action: "clipboardWriteText" | "openExternal",
	request: StringRequest,
): Promise<Empty> {
	await getHostProvider().hostBridge.envClient[action](request)
	return Empty.create({})
}
