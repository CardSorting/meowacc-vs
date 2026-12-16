import { MAX_TIMEOUT_MS, isExtensionMessage } from "@domain/messages";
export function clampTimeoutMs(value) {
    if (!Number.isFinite(value) || value <= 0) {
        return 1;
    }
    return Math.min(Math.floor(value), MAX_TIMEOUT_MS);
}
export function unrefTimer(timer) {
    if (typeof timer === "object" && timer !== null && "unref" in timer && typeof timer.unref === "function") {
        timer.unref();
    }
}
export function defaultRequestId() {
    if (typeof globalThis.crypto?.randomUUID === "function") {
        return globalThis.crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}
let cachedVscodeApi = null;
/**
 * Default VS Code Webview transport backed by `acquireVsCodeApi()` + `window.addEventListener("message")`.
 */
export function createVscodeTransport(encoding = "none") {
    if (!cachedVscodeApi && typeof acquireVsCodeApi === "function") {
        cachedVscodeApi = acquireVsCodeApi();
    }
    return {
        encoding,
        postMessage: (message) => {
            if (cachedVscodeApi) {
                cachedVscodeApi.postMessage(message);
            }
            else if (typeof window !== "undefined") {
                window.postMessage(message, "*");
            }
        },
        onMessage: (listener) => {
            const handler = (event) => {
                if (isExtensionMessage(event.data)) {
                    listener(event.data);
                }
            };
            window.addEventListener("message", handler);
            return () => {
                window.removeEventListener("message", handler);
            };
        },
    };
}
//# sourceMappingURL=rpc-client-transport.js.map