/** [LAYER: INFRASTRUCTURE] */
import { type ShowSaveDialogRequest, ShowSaveDialogResponse } from "@shared/proto/host/window"
import * as vscode from "vscode"

export async function showSaveDialog(request: ShowSaveDialogRequest): Promise<ShowSaveDialogResponse> {
	const uri = await vscode.window.showSaveDialog({
		defaultUri: request.defaultPath ? vscode.Uri.file(request.defaultPath) : undefined,
	})
	return ShowSaveDialogResponse.create({
		selectedPath: uri?.fsPath,
	})
}
