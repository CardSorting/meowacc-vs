/** [LAYER: INFRASTRUCTURE] */
import { GetWorkspacePathsResponse } from "@shared/proto/host/workspace";
import * as vscode from "vscode";
export async function getWorkspacePaths(_request) {
    const paths = vscode.workspace.workspaceFolders?.map((folder) => folder.uri.fsPath) ?? [];
    return GetWorkspacePathsResponse.create({ paths });
}
//# sourceMappingURL=getWorkspacePaths.js.map