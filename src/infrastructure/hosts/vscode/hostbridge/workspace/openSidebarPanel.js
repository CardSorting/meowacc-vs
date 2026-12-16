/** [LAYER: INFRASTRUCTURE] */
import { ExtensionRegistryInfo } from "@plumbing/registry";
import { OpenSidebarPanelResponse } from "@shared/proto/host/workspace";
import * as vscode from "vscode";
export async function openSidebarPanel(_request) {
    await vscode.commands.executeCommand(`${ExtensionRegistryInfo.views.Sidebar}.focus`);
    return OpenSidebarPanelResponse.create({});
}
//# sourceMappingURL=openSidebarPanel.js.map