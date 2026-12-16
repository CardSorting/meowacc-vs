/** [LAYER: INFRASTRUCTURE] */
import { randomUUID } from "node:crypto";
import { getDiffContentProvider, MEOWACC_DIFF_SCHEME } from "@infrastructure/hosts/vscode/diffProvider";
import { OpenDiffResponse } from "@shared/proto/host/window";
import * as vscode from "vscode";
function safeFileSlug(title) {
    return title
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "document";
}
export async function openDiff(request) {
    const provider = getDiffContentProvider();
    const id = randomUUID().slice(0, 8);
    const slug = safeFileSlug(request.title);
    const ext = request.language === "markdown" ? "md" : request.language === "json" ? "json" : "diff";
    if (request.leftContent !== undefined) {
        const leftUri = vscode.Uri.parse(`${MEOWACC_DIFF_SCHEME}:/${id}-before-${slug}.${ext}`);
        const rightUri = vscode.Uri.parse(`${MEOWACC_DIFF_SCHEME}:/${id}-after-${slug}.${ext}`);
        provider.setDocument(leftUri, request.leftContent);
        provider.setDocument(rightUri, request.content);
        await vscode.commands.executeCommand("vscode.diff", leftUri, rightUri, request.title);
        return OpenDiffResponse.create({});
    }
    const uri = vscode.Uri.parse(`${MEOWACC_DIFF_SCHEME}:/${id}-${slug}.${ext}`);
    provider.setDocument(uri, request.content);
    const doc = await vscode.workspace.openTextDocument(uri);
    if (request.language) {
        await vscode.languages.setTextDocumentLanguage(doc, request.language).then(undefined, () => undefined);
    }
    await vscode.window.showTextDocument(doc, { preview: true });
    return OpenDiffResponse.create({});
}
//# sourceMappingURL=openDiff.js.map