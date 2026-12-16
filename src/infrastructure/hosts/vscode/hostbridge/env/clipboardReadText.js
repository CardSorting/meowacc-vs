/** [LAYER: INFRASTRUCTURE] */
import { String as ProtoString } from "@shared/proto/dietcode/common";
import * as vscode from "vscode";
export async function clipboardReadText(_request) {
    const value = await vscode.env.clipboard.readText();
    return ProtoString.create({ value });
}
//# sourceMappingURL=clipboardReadText.js.map