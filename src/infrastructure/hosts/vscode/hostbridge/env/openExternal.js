/** [LAYER: INFRASTRUCTURE] */
import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { Empty } from "@shared/proto/dietcode/common";
import * as vscode from "vscode";
const ALLOWED_EXTERNAL_SCHEMES = new Set(["http:", "https:", "mailto:"]);
/**
 * Validates that an external URL uses an allowlisted safe scheme (http, https, mailto)
 * before delegating to the host OS / VS Code.
 */
export function assertSafeExternalUrl(rawUrl) {
    let parsed;
    try {
        parsed = new URL(rawUrl);
    }
    catch {
        throw new RpcError(RpcErrorCode.INVALID_ARGUMENT, `Invalid external URL: "${rawUrl}"`);
    }
    if (!ALLOWED_EXTERNAL_SCHEMES.has(parsed.protocol)) {
        throw new RpcError(RpcErrorCode.PERMISSION_DENIED, `Blocked external URL with disallowed scheme "${parsed.protocol}"`);
    }
    return parsed;
}
export async function openExternal(request) {
    const safeUrl = assertSafeExternalUrl(request.value);
    await vscode.env.openExternal(vscode.Uri.parse(safeUrl.toString()));
    return Empty.create({});
}
//# sourceMappingURL=openExternal.js.map