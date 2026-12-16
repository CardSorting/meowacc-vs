/** [LAYER: INFRASTRUCTURE] */
import { ExtensionRegistryInfo } from "@plumbing/registry"
import { type OpenSidebarPanelRequest, OpenSidebarPanelResponse } from "@shared/proto/host/workspace"
import * as vscode from "vscode"

export async function openSidebarPanel(_request: OpenSidebarPanelRequest): Promise<OpenSidebarPanelResponse> {
	await vscode.commands.executeCommand(`${ExtensionRegistryInfo.views.Sidebar}.focus`)
	return OpenSidebarPanelResponse.create({})
}
