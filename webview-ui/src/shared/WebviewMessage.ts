/** [LAYER: UI] */
export type WebviewMessage =
	| {
			type: "grpc_request"
			grpc_request: GrpcRequest
	  }
	| {
			type: "grpc_request_cancel"
			grpc_request_cancel: GrpcCancel
	  }

type GrpcRequest = {
	service: string
	method: string
	message: any // JSON serialized protobuf message
	request_id: string // For correlating requests and responses
	is_streaming: boolean // Whether this is a streaming request
}

type GrpcCancel = {
	request_id: string // ID of the request to cancel
}

type DietCodeAskResponse = "yesButtonClicked" | "noButtonClicked" | "messageResponse"

export type DietCodeCheckpointRestore = "task" | "workspace" | "taskAndWorkspace"
