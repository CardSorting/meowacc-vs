/** [LAYER: INFRASTRUCTURE] */
import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { OpenFileResponse } from "@shared/proto/host/window";
import * as vscode from "vscode";
export async function openFile(request) {
    if (!request.filePath.trim()) {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, "filePath must not be empty");
    }
    const uri = vscode.Uri.file(request.filePath);
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document);
    return OpenFileResponse.create({});
}
//# sourceMappingURL=openFile.js.map