/** [LAYER: INFRASTRUCTURE] */
import { type GetWorkspacePathsRequest, GetWorkspacePathsResponse } from "@shared/proto/host/workspace"
import * as vscode from "vscode"

export async function getWorkspacePaths(_request: GetWorkspacePathsRequest): Promise<GetWorkspacePathsResponse> {
	const paths = vscode.workspace.workspaceFolders?.map((folder) => folder.uri.fsPath) ?? []
	return GetWorkspacePathsResponse.create({ paths })
}
