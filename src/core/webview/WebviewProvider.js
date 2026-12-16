// [LAYER: CORE]
import { getDomainLogger, getHostProvider } from "@domain/interfaces/index";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import { Controller } from "@core/controller/index";
import { getNonce } from "@plumbing/getNonce";
import { ShowMessageType } from "@shared/proto/host/window";
function escapeHtml(value) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
/**
 * Platform-agnostic abstract base for rendering and managing a Webview UI
 * backed by a `Controller`. Concrete host subclasses (e.g. `VscodeWebviewProvider`)
 * supply URI translation, CSP source, visibility checks, and message transport.
 */
export class WebviewProvider {
    static instance = null;
    clientId = "webview";
    controller;
    title;
    webviewDistDir;
    defaultDevPort;
    constructor(options) {
        WebviewProvider.instance = this;
        this.controller = new Controller({
            storage: options.storage,
            requestRegistry: options.requestRegistry,
            runtime: options.runtime,
        });
        this.title = options.title ?? "MEOWACC";
        this.webviewDistDir = options.webviewDistDir ?? "webview-ui/build";
        this.defaultDevPort = options.defaultDevPort ?? 25463;
    }
    static getInstance() {
        if (!WebviewProvider.instance) {
            throw new Error("WebviewProvider has not been initialized.");
        }
        return WebviewProvider.instance;
    }
    static getVisibleInstance() {
        return WebviewProvider.instance?.isVisible() ? WebviewProvider.instance : undefined;
    }
    static async disposeAllInstances() {
        if (WebviewProvider.instance) {
            await WebviewProvider.instance.dispose();
        }
    }
    async dispose() {
        await this.controller.dispose();
        if (WebviewProvider.instance === this) {
            WebviewProvider.instance = null;
        }
    }
    getExtensionFsPath() {
        return getHostProvider().extensionFsPath;
    }
    async showHostErrorMessage(message) {
        await getHostProvider().hostBridge.windowClient.showMessage({
            type: ShowMessageType.ERROR,
            message,
        });
    }
    log(level, message, detail) {
        if (detail !== undefined) {
            getDomainLogger()[level](message, detail);
        }
        else {
            getDomainLogger()[level](message);
        }
    }
    /**
     * Production HTML shell loading bundled webview assets with a strict CSP nonce.
     */
    getHtmlContent() {
        const scriptUrl = this.getExtensionUrl(this.webviewDistDir, "assets", "index.js");
        const stylesUrl = this.getExtensionUrl(this.webviewDistDir, "assets", "index.css");
        const nonce = getNonce();
        const cspSource = this.getCspSource();
        const safeTitle = escapeHtml(this.title);
        return /* html */ `<!DOCTYPE html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width,initial-scale=1,shrink-to-fit=no" />
		<link rel="stylesheet" type="text/css" href="${stylesUrl}" />
		<meta
			http-equiv="Content-Security-Policy"
			content="default-src 'none'; font-src ${cspSource} data:; style-src ${cspSource} 'unsafe-inline'; img-src ${cspSource} https: data:; script-src 'nonce-${nonce}';"
		/>
		<title>${safeTitle}</title>
	</head>
	<body>
		<noscript>JavaScript is required to run this view.</noscript>
		<div id="root"></div>
		<script type="module" nonce="${nonce}" src="${scriptUrl}"></script>
	</body>
</html>`;
    }
    /**
     * Development HTML shell connecting to a local Vite HMR dev server,
     * automatically falling back to `getHtmlContent()` if the dev server is offline.
     */
    async getHMRHtmlContent() {
        const port = await this.getDevServerPort();
        const serverUrl = `localhost:${port}`;
        try {
            const response = await fetch(`http://${serverUrl}`, { signal: AbortSignal.timeout(1000) });
            if (!response.ok) {
                return this.getHtmlContent();
            }
        }
        catch {
            return this.getHtmlContent();
        }
        const nonce = getNonce();
        const cspSource = this.getCspSource();
        const scriptUrl = `http://${serverUrl}/src/main.tsx`;
        const safeTitle = escapeHtml(this.title);
        const csp = [
            "default-src 'none'",
            `font-src ${cspSource} data:`,
            `style-src ${cspSource} 'unsafe-inline' http://${serverUrl}`,
            `img-src ${cspSource} https: data:`,
            `script-src 'unsafe-eval' http://${serverUrl} 'nonce-${nonce}'`,
            `connect-src ws://${serverUrl} http://${serverUrl}`,
        ].join("; ");
        return /* html */ `<!DOCTYPE html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width,initial-scale=1,shrink-to-fit=no" />
		<meta http-equiv="Content-Security-Policy" content="${csp}" />
		<title>${safeTitle} (Dev)</title>
	</head>
	<body>
		<div id="root"></div>
		<script type="module" nonce="${nonce}" src="${scriptUrl}"></script>
	</body>
</html>`;
    }
    async getDevServerPort() {
        const portFile = path.resolve(getHostProvider().extensionFsPath, "webview-ui", ".vite-port");
        try {
            const raw = await readFile(portFile, "utf8");
            const parsed = Number.parseInt(raw.trim(), 10);
            if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
                return parsed;
            }
        }
        catch {
            getDomainLogger().debug(`Dev port file not found at ${portFile}; using default port ${this.defaultDevPort}`);
        }
        return this.defaultDevPort;
    }
    getExtensionUrl(...segments) {
        const root = path.resolve(getHostProvider().extensionFsPath);
        const assetPath = path.resolve(root, ...segments);
        const relative = path.relative(root, assetPath);
        if (relative.startsWith("..") || path.isAbsolute(relative)) {
            throw new Error(`Webview asset path escapes extension root: ${segments.join("/")}`);
        }
        return this.getWebviewUrl(assetPath);
    }
}
//# sourceMappingURL=WebviewProvider.js.map