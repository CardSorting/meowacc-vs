/** [LAYER: INFRASTRUCTURE] */
import { randomUUID } from "node:crypto"
import type { StreamingCallbacks } from "@domain/host-provider-types"
import type { HostBridgeRpcHandler } from "../handler"

export interface ProtoMessageType<T = any> {
	create(base?: Partial<T>): T
}

export interface ProtoServiceMethod<TReq = any, TRes = any> {
	readonly name: string
	readonly requestType: ProtoMessageType<TReq>
	readonly responseType: ProtoMessageType<TRes>
	readonly requestStream: boolean
	readonly responseStream: boolean
	readonly options: Record<string, unknown>
}

export interface ProtoServiceDefinition {
	readonly name: string
	readonly fullName: string
	readonly methods: Record<string, ProtoServiceMethod>
}

type ExtractMessage<T> = T extends ProtoMessageType<infer M> ? M : any

export type HostRpcClient<T extends ProtoServiceDefinition> = {
	[K in keyof T["methods"]]: T["methods"][K]["responseStream"] extends true
		? (
				request: ExtractMessage<T["methods"][K]["requestType"]>,
				callbacks: StreamingCallbacks<ExtractMessage<T["methods"][K]["responseType"]>>,
			) => () => void
		: (
				request: ExtractMessage<T["methods"][K]["requestType"]>,
			) => Promise<ExtractMessage<T["methods"][K]["responseType"]>>
}

/**
 * Dynamically creates a strongly-typed HostBridge client proxy from a `ts-proto` ServiceDefinition.
 */
export function createHostRpcClient<T extends ProtoServiceDefinition>(
	service: T,
	rpcHandler: HostBridgeRpcHandler,
): HostRpcClient<T> {
	const client = {} as Record<string, unknown>

	for (const method of Object.values(service.methods)) {
		const methodKey = method.name.charAt(0).toLowerCase() + method.name.slice(1)

		if (method.responseStream) {
			client[methodKey] = (request: unknown, callbacks: StreamingCallbacks<unknown>) => {
				const requestId = randomUUID()
				return rpcHandler.handleStreaming(service.fullName, methodKey, request, requestId, callbacks)
			}
		} else {
			client[methodKey] = async (request: unknown) => {
				return rpcHandler.handleUnary(service.fullName, methodKey, request)
			}
		}
	}

	return client as HostRpcClient<T>
}
