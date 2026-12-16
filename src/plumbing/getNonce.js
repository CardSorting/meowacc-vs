/** [LAYER: PLUMBING] */
import { randomBytes } from "node:crypto";
/**
 * Generates a cryptographically strong base64url nonce for Webview Content-Security-Policy headers.
 */
export function getNonce() {
    return randomBytes(24).toString("base64url");
}
//# sourceMappingURL=getNonce.js.map