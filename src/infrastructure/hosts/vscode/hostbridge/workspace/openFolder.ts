/** [LAYER: INFRASTRUCTURE] */
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import { type OpenFolderRequest, OpenFolderResponse } from "@shared/proto/host/workspace"
import * as vscode from "vscode"

export async function openFolder(request: OpenFolderRequest): Promise<OpenFolderResponse> {
	if (!request.path.trim()) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, "Folder path must not be empty")
	}
	await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(request.path), {
		forceNewWindow: request.newWindow,
	})
	return OpenFolderResponse.create({ success: true })
}
