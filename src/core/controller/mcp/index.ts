/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import type { IController } from "@core/controller/types"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import { Empty, type EmptyRequest, type StringRequest } from "@shared/proto/dietcode/common"
import {
	type AddRemoteMcpServerRequest,
	McpServer,
	McpServerStatus,
	McpServers,
	type ToggleMcpServerRequest,
	type ToggleToolAutoApproveRequest,
	type UpdateMcpTimeoutRequest,
} from "@shared/proto/dietcode/mcp"

export async function subscribeToMcpServers(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<McpServers>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.mcpServersSubscriptions.subscribe(
		responseStream,
		() => controller.getMcpServers(),
		{
			registry: controller.requestRegistry,
			requestId,
			signal: context?.signal,
		},
	)
}

export async function getLatestMcpServers(controller: IController, _request: Empty): Promise<McpServers> {
	return controller.getMcpServers()
}

async function syncMcpSettingsToDisk(controller: IController, servers: McpServers): Promise<void> {
	const settingsFile = path.join(controller.storage.dataDir, "mcp_settings.json")
	const mcpServersObj: Record<string, Record<string, unknown>> = {}
	for (const server of servers.mcpServers) {
		let parsedConfig: Record<string, unknown> = {}
		try {
			parsedConfig = JSON.parse(server.config || "{}") as Record<string, unknown>
		} catch {
			parsedConfig = {}
		}
		mcpServersObj[server.name] = {
			...parsedConfig,
			...(server.disabled ? { disabled: true } : {}),
			...(server.timeout ? { timeout: server.timeout } : {}),
		}
	}
	await fs.mkdir(controller.storage.dataDir, { recursive: true })
	await fs.writeFile(settingsFile, `${JSON.stringify({ mcpServers: mcpServersObj }, null, 2)}\n`, {
		encoding: "utf8",
		mode: 0o600,
	})
}

async function loadMcpSettingsFromDisk(controller: IController): Promise<McpServers> {
	const current = await controller.getMcpServers()
	const settingsFile = path.join(controller.storage.dataDir, "mcp_settings.json")
	try {
		const raw = await fs.readFile(settingsFile, "utf8")
		const parsed = JSON.parse(raw) as { mcpServers?: Record<string, Record<string, unknown>> }
		const diskMap = parsed?.mcpServers
		if (!diskMap || typeof diskMap !== "object") {
			return current
		}
		const existingByName = new Map(current.mcpServers.map((s) => [s.name, s]))
		const merged: McpServer[] = []
		for (const [name, entry] of Object.entries(diskMap)) {
			if (!entry || typeof entry !== "object") continue
			const prev = existingByName.get(name)
			const disabled = Boolean(entry.disabled)
			const timeout = typeof entry.timeout === "number" ? entry.timeout : prev?.timeout
			const config = JSON.stringify(entry)
			merged.push(
				McpServer.create({
					name,
					config,
					status: disabled ? McpServerStatus.MCP_SERVER_STATUS_DISCONNECTED : (prev?.status ?? McpServerStatus.MCP_SERVER_STATUS_DISCONNECTED),
					tools: prev?.tools ?? [],
					resources: prev?.resources ?? [],
					resourceTemplates: prev?.resourceTemplates ?? [],
					prompts: prev?.prompts ?? [],
					disabled,
					...(timeout !== undefined ? { timeout } : {}),
				}),
			)
		}
		return controller.setMcpServers(McpServers.create({ mcpServers: merged }))
	} catch {
		return current
	}
}

export async function toggleMcpServer(controller: IController, request: ToggleMcpServerRequest): Promise<McpServers> {
	const current = await controller.getMcpServers()
	const updated = McpServers.create({
		mcpServers: current.mcpServers.map((s) =>
			s.name === request.serverName
				? {
						...s,
						disabled: request.disabled,
						status: request.disabled ? McpServerStatus.MCP_SERVER_STATUS_DISCONNECTED : s.status,
					}
				: s,
		),
	})
	const saved = await controller.setMcpServers(updated)
	await syncMcpSettingsToDisk(controller, saved)
	return saved
}

export async function updateMcpTimeout(controller: IController, request: UpdateMcpTimeoutRequest): Promise<McpServers> {
	const current = await controller.getMcpServers()
	const updated = McpServers.create({
		mcpServers: current.mcpServers.map((s) =>
			s.name === request.serverName ? { ...s, timeout: request.timeout } : s,
		),
	})
	const saved = await controller.setMcpServers(updated)
	await syncMcpSettingsToDisk(controller, saved)
	return saved
}

export async function addRemoteMcpServer(
	controller: IController,
	request: AddRemoteMcpServerRequest,
): Promise<McpServers> {
	let parsedUrl: URL
	try {
		parsedUrl = new URL(request.serverUrl)
	} catch {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Invalid MCP server URL: ${request.serverUrl}`)
	}
	if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
		throw new RpcError(
			RpcErrorCode.INVALID_ARGUMENT,
			`Unsupported MCP server URL protocol: ${parsedUrl.protocol}`,
		)
	}
	const current = await controller.getMcpServers()
	const config = JSON.stringify({
		url: parsedUrl.toString(),
		type: request.transportType ?? "streamableHttp",
	})
	const nextServer = McpServer.create({
		name: request.serverName,
		config,
		status: McpServerStatus.MCP_SERVER_STATUS_DISCONNECTED,
		tools: [],
		resources: [],
		resourceTemplates: [],
		prompts: [],
		disabled: false,
	})
	const filtered = current.mcpServers.filter((s) => s.name !== request.serverName)
	const saved = await controller.setMcpServers(McpServers.create({ mcpServers: [...filtered, nextServer] }))
	await syncMcpSettingsToDisk(controller, saved)
	return saved
}

export async function restartMcpServer(controller: IController, _request: StringRequest): Promise<McpServers> {
	return loadMcpSettingsFromDisk(controller)
}

export async function deleteMcpServer(controller: IController, request: StringRequest): Promise<McpServers> {
	const current = await controller.getMcpServers()
	const saved = await controller.setMcpServers(
		McpServers.create({
			mcpServers: current.mcpServers.filter((s) => s.name !== request.value),
		}),
	)
	await syncMcpSettingsToDisk(controller, saved)
	return saved
}

export async function toggleToolAutoApprove(
	controller: IController,
	request: ToggleToolAutoApproveRequest,
): Promise<McpServers> {
	const current = await controller.getMcpServers()
	const targets = new Set(request.toolNames ?? [])
	const updated = McpServers.create({
		mcpServers: current.mcpServers.map((s) =>
			s.name === request.serverName
				? {
						...s,
						tools: s.tools.map((t) =>
							targets.has(t.name) ? { ...t, autoApprove: request.autoApprove } : t,
						),
					}
				: s,
		),
	})
	return controller.setMcpServers(updated)
}

export async function openMcpSettings(controller: IController, _request: EmptyRequest): Promise<Empty> {
	const settingsFile = path.join(controller.storage.dataDir, "mcp_settings.json")
	try {
		await fs.access(settingsFile)
	} catch {
		await fs.mkdir(controller.storage.dataDir, { recursive: true })
		await fs.writeFile(settingsFile, JSON.stringify({ mcpServers: {} }, null, 2) + "\n", {
			encoding: "utf8",
			mode: 0o600,
		})
	}
	await getHostProvider().hostBridge.windowClient.openFile({ filePath: settingsFile }).catch(() => undefined)
	return Empty.create({})
}

export async function authenticateMcpServer(_controller: IController, _request: StringRequest): Promise<Empty> {
	return Empty.create({})
}
