// [LAYER: UI]
import { randomUUID } from "node:crypto";
import { getDefaultRequestRegistry, getDefaultRpcHandler } from "@core/rpc/index";
import { WebviewProvider } from "@core/webview/WebviewProvider";
import { isWebviewMessage, } from "@domain/messages";
import { ExtensionRegistryInfo } from "@plumbing/registry";
import { ShowWebviewEvent } from "@shared/proto/dietcode/ui";
import * as vscode from "vscode";
export class VscodeWebviewProvider extends WebviewProvider {
    extensionContext;
    static SIDEBAR_ID = ExtensionRegistryInfo.views.Sidebar;
    webviewView;
    viewDisposables = [];
    activeViewScopeId;
    rpcHandler;
    constructor(extensionContext, storage, rpcHandler = getDefaultRpcHandler(), runtime) {
        super({
            storage,
            requestRegistry: rpcHandler.getRegistry() ?? getDefaultRequestRegistry(),
            runtime,
        });
        this.extensionContext = extensionContext;
        this.rpcHandler = rpcHandler;
    }
    getWebviewUrl(localPath) {
        if (!this.webviewView) {
            throw new Error("Webview not initialized");
        }
        return this.webviewView.webview.asWebviewUri(vscode.Uri.file(localPath)).toString();
    }
    getCspSource() {
        if (!this.webviewView) {
            throw new Error("Webview not initialized");
        }
        return this.webviewView.webview.cspSource;
    }
    isVisible() {
        return this.webviewView?.visible ?? false;
    }
    getWebview() {
        return this.webviewView;
    }
    async resolveWebviewView(webviewView) {
        // Tear down only the previous view's listeners & view-scoped RPC streams —
        // keeping the Controller and extension alive across sidebar moves/re-opens.
        this.disposeView();
        const scopeId = `webview:${randomUUID()}`;
        this.activeViewScopeId = scopeId;
        this.webviewView = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.file(this.getExtensionFsPath())],
        };
        const html = this.extensionContext.extensionMode === vscode.ExtensionMode.Development
            ? await this.getHMRHtmlContent()
            : this.getHtmlContent();
        // Guard against a newer `resolveWebviewView` or `disposeView` having superseded
        // this view while `getHMRHtmlContent()` was awaiting.
        if (this.activeViewScopeId !== scopeId) {
            return;
        }
        webviewView.webview.html = html;
        // Bind `postMessage` directly to this view + scopeId so responses from an older
        // view can NEVER leak into a newly resolved replacement view.
        const postToThisView = async (response) => {
            if (this.activeViewScopeId !== scopeId) {
                return false;
            }
            try {
                return Boolean(await webviewView.webview.postMessage(response));
            }
            catch {
                return false;
            }
        };
        webviewView.webview.onDidReceiveMessage((message) => {
            void this.handleWebviewMessage(message, scopeId, postToThisView);
        }, null, this.viewDisposables);
        webviewView.onDidDispose(() => {
            if (this.activeViewScopeId === scopeId) {
                this.disposeView();
            }
        }, null, this.viewDisposables);
        webviewView.onDidChangeVisibility?.(() => {
            if (this.activeViewScopeId === scopeId && webviewView.visible) {
                void this.controller.showWebviewSubscriptions.broadcast(ShowWebviewEvent.create({ preserveEditorFocus: false }));
            }
        }, null, this.viewDisposables);
        this.log("info", `[VscodeWebviewProvider] Webview resolved (${scopeId})`);
    }
    async handleWebviewMessage(rawMessage, scopeId = this.activeViewScopeId, postMessage) {
        if (!isWebviewMessage(rawMessage)) {
            this.log("warn", "[VscodeWebviewProvider] Ignored malformed WebviewMessage:", rawMessage);
            return;
        }
        const targetPost = postMessage ?? ((response) => this.postMessageToActiveView(response, scopeId));
        switch (rawMessage.type) {
            case "grpc_request":
                await this.rpcHandler.handleRequest(this.controller, targetPost, rawMessage.grpc_request, {
                    scopeId,
                });
                break;
            case "grpc_request_cancel":
                await this.rpcHandler.handleCancel(targetPost, rawMessage.grpc_request_cancel);
                break;
            case "execute_command":
                await this.handleExecuteCommand(rawMessage.execute_command);
                break;
        }
    }
    async handleExecuteCommand(request) {
        if (!ExtensionRegistryInfo.webviewExecutableCommands.has(request.command)) {
            this.log("warn", "Rejected non-allowlisted webview command:", request.command);
            await this.showHostErrorMessage("Unsupported webview command request.");
            return;
        }
        try {
            await vscode.commands.executeCommand(request.command, ...(request.args ?? []));
        }
        catch (error) {
            this.log("error", `Failed to execute command ${request.command}:`, error);
            await this.showHostErrorMessage(`Failed to execute command: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    async postMessageToActiveView(message, expectedScopeId) {
        if (!this.webviewView || (expectedScopeId && this.activeViewScopeId !== expectedScopeId)) {
            return false;
        }
        try {
            return Boolean(await this.webviewView.webview.postMessage(message));
        }
        catch {
            return false;
        }
    }
    /**
     * Tears down only the current WebviewView instance and cancels its active RPC streams,
     * leaving the Controller intact for future `resolveWebviewView` calls.
     */
    disposeView() {
        if (this.activeViewScopeId) {
            this.rpcHandler.cancelScope(this.activeViewScopeId);
            this.activeViewScopeId = undefined;
        }
        while (this.viewDisposables.length > 0) {
            this.viewDisposables.pop()?.dispose();
        }
        this.webviewView = undefined;
    }
    async dispose() {
        this.disposeView();
        await super.dispose();
    }
}
//# sourceMappingURL=VscodeWebviewProvider.js.map