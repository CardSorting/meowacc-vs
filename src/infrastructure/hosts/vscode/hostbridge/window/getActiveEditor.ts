/** [LAYER: INFRASTRUCTURE] */
import { type GetActiveEditorRequest, GetActiveEditorResponse } from "@shared/proto/host/window"
import * as vscode from "vscode"

export async function getActiveEditor(_request: GetActiveEditorRequest): Promise<GetActiveEditorResponse> {
	const filePath = vscode.window.activeTextEditor?.document.uri.fsPath
	return GetActiveEditorResponse.create({ filePath })
}
