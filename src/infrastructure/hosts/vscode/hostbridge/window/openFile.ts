/** [LAYER: INFRASTRUCTURE] */
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import { parseFilePathWithLine } from "@plumbing/pathLine"
import { type OpenFileRequest, OpenFileResponse } from "@shared/proto/host/window"
import * as vscode from "vscode"

export async function openFile(request: OpenFileRequest): Promise<OpenFileResponse> {
	if (!request.filePath.trim()) {
		throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, "filePath must not be empty")
	}
	const { filePath, line } = parseFilePathWithLine(request.filePath)
	const uri = vscode.Uri.file(filePath)
	const document = await vscode.workspace.openTextDocument(uri)
	const options: vscode.TextDocumentShowOptions = {}
	if (line !== undefined && document.lineCount > 0) {
		const zeroBased = Math.max(0, Math.min(document.lineCount - 1, line - 1))
		const pos = new vscode.Position(zeroBased, 0)
		options.selection = new vscode.Range(pos, pos)
	}
	await vscode.window.showTextDocument(document, options)
	return OpenFileResponse.create({})
}
