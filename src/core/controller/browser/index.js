/** [LAYER: CORE] */
import { getSecurityGuard } from "@domain/interfaces/index";
import * as fs from "node:fs";
import { BrowserConnection, BrowserConnectionInfo, ChromePath } from "@shared/proto/dietcode/browser";
import { String as ProtoString } from "@shared/proto/dietcode/common";
function detectChromeExecutable() {
    const candidates = process.platform === "darwin"
        ? [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ]
        : process.platform === "win32"
            ? [
                "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
                "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
            ]
            : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
            return candidate;
        }
    }
    return "";
}
export async function getBrowserConnectionInfo(controller, _request) {
    const state = await controller.getExtensionState();
    const host = state.browserSettings?.remoteBrowserHost;
    let isConnected = false;
    if (controller.runtime?.isRunning()) {
        const rtStatus = await controller.runtime
            .request("browser.snapshot", {})
            .catch(() => undefined);
        isConnected = Boolean(rtStatus && !rtStatus.error && (rtStatus.url || rtStatus.title || Array.isArray(rtStatus.elements)));
    }
    return BrowserConnectionInfo.create({
        isConnected,
        isRemote: Boolean(state.browserSettings?.remoteBrowserEnabled && host),
        host,
    });
}
export async function testBrowserConnection(_controller, request) {
    const target = request.value.trim() || "http://127.0.0.1:9222";
    let parsed;
    try {
        parsed = await getSecurityGuard().assertSafeBrowserCdpUrl(target);
    }
    catch (error) {
        return BrowserConnection.create({
            success: false,
            message: error instanceof Error ? error.message : String(error),
            endpoint: target,
        });
    }
    try {
        const res = await fetch(`${parsed.origin}/json/version`, {
            redirect: "error",
            signal: AbortSignal.timeout(2000),
        });
        if (!res.ok) {
            return BrowserConnection.create({
                success: false,
                message: `HTTP ${res.status}`,
                endpoint: target,
            });
        }
        const raw = await getSecurityGuard().readBoundedText(res, 64 * 1024);
        const data = JSON.parse(raw);
        const isCdp = typeof data?.Browser === "string" || typeof data?.webSocketDebuggerUrl === "string";
        return BrowserConnection.create({
            success: isCdp,
            message: isCdp ? "Connected to browser CDP endpoint." : "Endpoint did not return a valid CDP /json/version payload.",
            endpoint: target,
        });
    }
    catch (error) {
        return BrowserConnection.create({
            success: false,
            message: error instanceof Error ? error.message : String(error),
            endpoint: target,
        });
    }
}
export async function discoverBrowser(controller, _request) {
    return testBrowserConnection(controller, { value: "http://127.0.0.1:9222" });
}
export async function getDetectedChromePath(_controller, _request) {
    return ChromePath.create({
        path: detectChromeExecutable(),
        isBundled: false,
    });
}
export async function relaunchChromeDebugMode(_controller, _request) {
    return ProtoString.create({ value: "" });
}
//# sourceMappingURL=index.js.map