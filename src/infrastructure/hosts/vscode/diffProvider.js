import * as vscode from "vscode";
export const MEOWACC_DIFF_SCHEME = "meowacc-diff";
const MAX_CACHED_DOCUMENTS = 64;
class MeowAccDiffContentProvider {
    documents = new Map();
    emitter = new vscode.EventEmitter();
    onDidChange = this.emitter.event;
    setDocument(uri, content) {
        const key = uri.toString();
        if (this.documents.has(key)) {
            this.documents.delete(key);
        }
        this.documents.set(key, content);
        while (this.documents.size > MAX_CACHED_DOCUMENTS) {
            const oldest = this.documents.keys().next().value;
            if (oldest !== undefined) {
                this.documents.delete(oldest);
            }
            else {
                break;
            }
        }
        this.emitter.fire(uri);
    }
    provideTextDocumentContent(uri) {
        return this.documents.get(uri.toString()) ?? "";
    }
    dispose() {
        this.documents.clear();
        this.emitter.dispose();
        if (sharedProvider === this) {
            sharedProvider = undefined;
        }
    }
}
let sharedProvider;
export function resetDiffContentProvider() {
    const current = sharedProvider;
    sharedProvider = undefined;
    current?.dispose();
}
export function getDiffContentProvider() {
    if (!sharedProvider) {
        sharedProvider = new MeowAccDiffContentProvider();
    }
    return sharedProvider;
}
export function registerDiffContentProvider(context) {
    const provider = getDiffContentProvider();
    context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(MEOWACC_DIFF_SCHEME, provider), provider);
    return provider;
}
//# sourceMappingURL=diffProvider.js.map