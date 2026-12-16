/** [LAYER: UI] */
import {
	McpServerStatus,
	McpPrompt as ProtoMcpPrompt,
	McpPromptArgument as ProtoMcpPromptArgument,
	McpResource as ProtoMcpResource,
	McpResourceTemplate as ProtoMcpResourceTemplate,
	McpServer as ProtoMcpServer,
	McpTool as ProtoMcpTool,
} from "@shared/proto/dietcode/mcp"
import { McpOAuthAuthStatus, McpPrompt, McpPromptArgument, McpResource, McpResourceTemplate, McpServer, McpTool } from "../../mcp"

// Helper to convert Proto enum to TS status
function convertProtoStatusToMcp(status: McpServerStatus): McpServer["status"] {
	switch (status) {
		case McpServerStatus.MCP_SERVER_STATUS_CONNECTED:
			return "connected"
		case McpServerStatus.MCP_SERVER_STATUS_CONNECTING:
			return "connecting"
		default: // Includes UNSPECIFIED if it were present, maps to disconnected
			return "disconnected"
	}
}

export function convertProtoMcpServersToMcpServers(protoServers: ProtoMcpServer[]): McpServer[] {
	const mcpServers: McpServer[] = protoServers.map((protoServer) => {
		return {
			name: protoServer.name,
			config: protoServer.config,
			status: convertProtoStatusToMcp(protoServer.status),
			error: protoServer.error === "" ? undefined : protoServer.error,

			// Convert nested types
			tools: protoServer.tools.map(convertProtoTool),
			resources: protoServer.resources.map(convertProtoResource),
			resourceTemplates: protoServer.resourceTemplates.map(convertProtoResourceTemplate),
			prompts: protoServer.prompts.map(convertProtoPrompt),

			disabled: protoServer.disabled,
			timeout: protoServer.timeout,
			oauthRequired: protoServer.oauthRequired,
			oauthAuthStatus: protoServer.oauthAuthStatus === "" ? undefined : (protoServer.oauthAuthStatus as McpOAuthAuthStatus),
		}
	})
	return mcpServers
}

/**
 * Converts ProtoMcpTool to McpTool format, parsing inputSchema if needed
 */
function convertProtoTool(protoTool: ProtoMcpTool): McpTool {
	return {
		name: protoTool.name,
		description: protoTool.description === "" ? undefined : protoTool.description,
		inputSchema: protoTool.inputSchema
			? protoTool.inputSchema.startsWith("{")
				? JSON.parse(protoTool.inputSchema)
				: protoTool.inputSchema
			: undefined,
		autoApprove: protoTool.autoApprove,
	}
}

/**
 * Converts ProtoMcpResource to McpResource format
 */
function convertProtoResource(protoResource: ProtoMcpResource): McpResource {
	return {
		uri: protoResource.uri,
		name: protoResource.name,
		mimeType: protoResource.mimeType === "" ? undefined : protoResource.mimeType,
		description: protoResource.description === "" ? undefined : protoResource.description,
	}
}

/**
 * Converts ProtoMcpResourceTemplate to McpResourceTemplate format
 */
function convertProtoResourceTemplate(protoTemplate: ProtoMcpResourceTemplate): McpResourceTemplate {
	return {
		uriTemplate: protoTemplate.uriTemplate,
		name: protoTemplate.name,
		mimeType: protoTemplate.mimeType === "" ? undefined : protoTemplate.mimeType,
		description: protoTemplate.description === "" ? undefined : protoTemplate.description,
	}
}

/**
 * Converts ProtoMcpPromptArgument to McpPromptArgument format
 */
function convertProtoPromptArgument(protoArg: ProtoMcpPromptArgument): McpPromptArgument {
	return {
		name: protoArg.name,
		description: protoArg.description === "" ? undefined : protoArg.description,
		required: protoArg.required,
	}
}

/**
 * Converts ProtoMcpPrompt to McpPrompt format
 */
function convertProtoPrompt(protoPrompt: ProtoMcpPrompt): McpPrompt {
	return {
		name: protoPrompt.name,
		title: protoPrompt.title === "" ? undefined : protoPrompt.title,
		description: protoPrompt.description === "" ? undefined : protoPrompt.description,
		arguments: protoPrompt.arguments.map(convertProtoPromptArgument),
	}
}
