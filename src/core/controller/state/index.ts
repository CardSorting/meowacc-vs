/** [LAYER: CORE] */
import * as fs from "node:fs"
import * as os from "node:os"
import { resolveExecutionPosture } from "@core/controller/providerMapping"
import type { IController } from "@core/controller/types"
import type { RpcContext, StreamingResponseHandler } from "@domain/rpc-types"
import { getShellProfileCandidates, isWindowsExecutableName } from "@plumbing/shell"
import { Empty, type EmptyRequest, type StringRequest } from "@shared/proto/dietcode/common"
import {
	type AutoApprovalSettingsRequest,
	PlanActMode,
	type ResetStateRequest,
	type State,
	TerminalProfile,
	TerminalProfiles,
	type UpdateSettingsRequest,
	type UpdateTerminalConnectionTimeoutRequest,
	UpdateTerminalConnectionTimeoutResponse,
} from "@shared/proto/dietcode/state"

export async function subscribeToState(
	controller: IController,
	_request: EmptyRequest,
	responseStream: StreamingResponseHandler<State>,
	requestId?: string,
	context?: RpcContext,
): Promise<void> {
	await controller.stateSubscriptions.subscribe(
		responseStream,
		() => controller.getStateProto(),
		{
			registry: controller.requestRegistry,
			requestId,
			signal: context?.signal,
		},
	)
}

export async function updateSettings(
	controller: IController,
	request: UpdateSettingsRequest,
): Promise<Empty> {
	const patch: Record<string, unknown> = {}

	if (request.mode !== undefined) {
		patch.mode = request.mode === PlanActMode.PLAN ? "plan" : "act"
	}
	if (request.preferredLanguage !== undefined) patch.preferredLanguage = request.preferredLanguage
	if (request.planActSeparateModelsSetting !== undefined) patch.planActSeparateModelsSetting = request.planActSeparateModelsSetting
	if (request.enableCheckpointsSetting !== undefined) patch.enableCheckpointsSetting = request.enableCheckpointsSetting
	if (request.shellIntegrationTimeout !== undefined) patch.shellIntegrationTimeout = request.shellIntegrationTimeout
	if (request.terminalReuseEnabled !== undefined) patch.terminalReuseEnabled = request.terminalReuseEnabled
	if (request.mcpResponsesCollapsed !== undefined) patch.mcpResponsesCollapsed = request.mcpResponsesCollapsed
	if (request.terminalOutputLineLimit !== undefined) patch.terminalOutputLineLimit = request.terminalOutputLineLimit
	if (request.strictPlanModeEnabled !== undefined) patch.strictPlanModeEnabled = request.strictPlanModeEnabled
	if (request.useAutoCondense !== undefined) patch.useAutoCondense = request.useAutoCondense
	if (request.customPrompt !== undefined) patch.customPrompt = request.customPrompt
	if (request.defaultTerminalProfile !== undefined) patch.defaultTerminalProfile = request.defaultTerminalProfile
	if (request.yoloModeToggled !== undefined) patch.yoloModeToggled = request.yoloModeToggled
	if (request.vscodeTerminalExecutionMode !== undefined) patch.vscodeTerminalExecutionMode = request.vscodeTerminalExecutionMode
	if (request.maxConsecutiveMistakes !== undefined) patch.maxConsecutiveMistakes = request.maxConsecutiveMistakes
	if (request.nativeToolCallEnabled !== undefined) patch.nativeToolCallSetting = request.nativeToolCallEnabled
	if (request.enableParallelToolCalling !== undefined) patch.enableParallelToolCalling = request.enableParallelToolCalling
	if (request.backgroundEditEnabled !== undefined) patch.backgroundEditEnabled = request.backgroundEditEnabled
	if (request.optOutOfRemoteConfig !== undefined) patch.optOutOfRemoteConfig = request.optOutOfRemoteConfig
	if (request.doubleCheckCompletionEnabled !== undefined) patch.doubleCheckCompletionEnabled = request.doubleCheckCompletionEnabled
	if (request.focusChainSettings !== undefined) patch.focusChainSettings = request.focusChainSettings
	if (request.browserSettings !== undefined) {
		const existing = controller.storage.globalState.get<Record<string, unknown>>("browserSettings") ?? {}
		const existingViewport = (existing.viewport as { width?: number; height?: number } | undefined) ?? {}
		const merged: Record<string, unknown> = {
			...existing,
			viewport: {
				width: existingViewport.width ?? 900,
				height: existingViewport.height ?? 600,
			},
		}
		for (const [key, value] of Object.entries(request.browserSettings)) {
			if (value !== undefined) {
				merged[key] = value
			}
		}
		patch.browserSettings = merged
	}
	if (request.agentSwarmEnabled !== undefined) patch.agentSwarmEnabled = request.agentSwarmEnabled

	if (request.apiConfiguration) {
		await controller.updateApiConfiguration(request.apiConfiguration as unknown as Record<string, unknown>)
	}
	if (Object.keys(patch).length > 0) {
		await controller.updatePersistedSettings(patch)
	}

	if (request.mode !== undefined || request.yoloModeToggled !== undefined) {
		const state = await controller.getExtensionState()
		const posture = resolveExecutionPosture(
			state.mode,
			state.yoloModeToggled,
			state.autoApprovalSettings.actions.editFiles,
		)
		await controller.setActivePosture(posture)
	}

	return Empty.create({})
}

export async function updateAutoApprovalSettings(
	controller: IController,
	request: AutoApprovalSettingsRequest,
): Promise<Empty> {
	const actions = request.actions ?? {}
	await controller.updatePersistedSettings({
		autoApprovalSettings: {
			version: request.version,
			actions,
			enableNotifications: request.enableNotifications,
		},
	})
	const state = await controller.getExtensionState()
	if (state.mode === "act") {
		if (actions.executeAllCommands) {
			await controller.setActivePosture("full_access")
		} else if (!state.yoloModeToggled && controller.getActivePosture() === "full_access") {
			await controller.setActivePosture("accept_edits")
		}
	}
	return Empty.create({})
}

export async function toggleFavoriteModel(
	controller: IController,
	request: StringRequest,
): Promise<Empty> {
	const current = controller.storage.globalState.get<string[]>("favoritedModelIds") ?? []
	const exists = current.includes(request.value)
	const next = exists ? current.filter((id) => id !== request.value) : [...current, request.value]
	await controller.updatePersistedSettings({ favoritedModelIds: next })
	return Empty.create({})
}

export async function resetState(
	controller: IController,
	request: ResetStateRequest,
): Promise<Empty> {
	await controller.resetState(Boolean(request.global))
	return Empty.create({})
}

export async function updateTerminalConnectionTimeout(
	controller: IController,
	request: UpdateTerminalConnectionTimeoutRequest,
): Promise<UpdateTerminalConnectionTimeoutResponse> {
	const raw = Number(request.timeoutMs)
	const timeoutMs = Number.isFinite(raw) ? Math.max(1000, Math.min(60_000, Math.round(raw))) : 4000
	await controller.updatePersistedSettings({ shellIntegrationTimeout: timeoutMs })
	return UpdateTerminalConnectionTimeoutResponse.create({ timeoutMs })
}

function isRunnableShellPath(candidatePath: string): boolean {
	try {
		const stat = fs.statSync(candidatePath)
		if (!stat.isFile()) return false
		if (process.platform === "win32") {
			return isWindowsExecutableName(candidatePath, process.env)
		}
		fs.accessSync(candidatePath, fs.constants.X_OK)
		return true
	} catch {
		return false
	}
}

export async function getAvailableTerminalProfiles(
	_controller: IController,
	_request: EmptyRequest,
): Promise<TerminalProfiles> {
	const profiles: TerminalProfile[] = [
		TerminalProfile.create({
			id: "default",
			name: "Default",
			description: "System default shell",
		}),
	]
	const candidates = getShellProfileCandidates(process.platform, process.env, os.homedir())
	const seenPaths = new Set<string>()
	const seenIds = new Set<string>(["default"])

	for (const cand of candidates) {
		const pathKey = process.platform === "win32" ? cand.path.toLowerCase() : cand.path
		if (seenPaths.has(pathKey)) continue
		if (!isRunnableShellPath(cand.path)) continue
		seenPaths.add(pathKey)
		const id = seenIds.has(cand.id) ? `${cand.id}-${seenPaths.size}` : cand.id
		seenIds.add(id)
		profiles.push(
			TerminalProfile.create({
				id,
				name: cand.name,
				path: cand.path,
				description: cand.description,
			}),
		)
	}
	return TerminalProfiles.create({ profiles })
}
