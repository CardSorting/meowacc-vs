/** [LAYER: INFRASTRUCTURE] */
import { type GetOpenTabsRequest, GetOpenTabsResponse } from "@shared/proto/host/window"
import * as vscode from "vscode"

export async function getOpenTabs(_request: GetOpenTabsRequest): Promise<GetOpenTabsResponse> {
	const paths: string[] = []
	for (const group of vscode.window.tabGroups.all) {
		for (const tab of group.tabs) {
			if (tab.input instanceof vscode.TabInputText) {
				paths.push(tab.input.uri.fsPath)
			}
		}
	}
	return GetOpenTabsResponse.create({ paths })
}
