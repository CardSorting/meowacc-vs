/** [LAYER: INFRASTRUCTURE] */
import { ShowSaveDialogResponse } from "@shared/proto/host/window";
import * as vscode from "vscode";
export async function showSaveDialog(request) {
    const uri = await vscode.window.showSaveDialog({
        defaultUri: request.defaultPath ? vscode.Uri.file(request.defaultPath) : undefined,
    });
    return ShowSaveDialogResponse.create({
        selectedPath: uri?.fsPath,
    });
}
//# sourceMappingURL=showSaveDialog.js.map