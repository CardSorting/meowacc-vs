/** [LAYER: INFRASTRUCTURE] */
import { GetActiveEditorResponse } from "@shared/proto/host/window";
import * as vscode from "vscode";
export async function getActiveEditor(_request) {
    const filePath = vscode.window.activeTextEditor?.document.uri.fsPath;
    return GetActiveEditorResponse.create({ filePath });
}
//# sourceMappingURL=getActiveEditor.js.map