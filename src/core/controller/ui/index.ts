/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index"
import type { IController } from "@core/controller/types"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import { Empty, type EmptyRequest, type String as ProtoString, type StringRequest } from "@shared/proto/dietcode/common"
import type { DietCodeMessage, ShowWebviewEvent } from "@shared/proto/dietcode/ui"

export async function initializeWebview(
	controller: IController,
	_request: EmptyRequest,
): Promise<Empty> {
	await controller.broadcastState()
	void controller.ensureRuntime()
	return Empty.create({})
}

export async function openUrl(
	_controller: IController,
	request: StringRequest,
): Promise<Empty> {
	await getHostProvider().hostBridge.envClient.openExternal(request)
	return Empty.create({})
}

export async function subscribeToAddToInput(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<ProtoString>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.addToInputSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToMcpButtonClicked(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<Empty>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.mcpButtonClickedSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToHistoryButtonClicked(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<Empty>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.historyButtonClickedSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToChatButtonClicked(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<Empty>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.chatButtonClickedSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToAccountButtonClicked(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<Empty>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.accountButtonClickedSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToSettingsButtonClicked(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<Empty>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.settingsButtonClickedSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToWorktreesButtonClicked(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<Empty>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.worktreesButtonClickedSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToPartialMessage(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<DietCodeMessage>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.partialMessageSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToRelinquishControl(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<Empty>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.relinquishControlSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}

export async function subscribeToShowWebview(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<ShowWebviewEvent>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.showWebviewSubscriptions.subscribe(responseStream, undefined, {
		registry: controller.requestRegistry,
		requestId,
		signal: context?.signal,
	})
}
