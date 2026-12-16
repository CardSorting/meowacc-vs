/** [LAYER: INFRASTRUCTURE] */
import { GetOpenTabsResponse } from "@shared/proto/host/window";
import * as vscode from "vscode";
export async function getOpenTabs(_request) {
    const paths = [];
    for (const group of vscode.window.tabGroups.all) {
        for (const tab of group.tabs) {
            if (tab.input instanceof vscode.TabInputText) {
                paths.push(tab.input.uri.fsPath);
            }
        }
    }
    return GetOpenTabsResponse.create({ paths });
}
//# sourceMappingURL=getOpenTabs.js.map