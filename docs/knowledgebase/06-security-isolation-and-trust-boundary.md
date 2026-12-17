<!-- [LAYER: UI] -->
# KB-06: Security, Isolation and Trust Boundary

## Security Guard Contract (`ISecurityGuard`)

[`src/infrastructure/security.ts`](../../src/infrastructure/security.ts) implements [`ISecurityGuard`](../../src/domain/interfaces/index.ts), registered at startup so `CORE` handlers enforce security checks without concrete `INFRASTRUCTURE` coupling:

| Control | Method / Mechanism | Threat Mitigated |
| :--- | :--- | :--- |
| **Workspace Path Containment** | `resolveSafeWorkspacePath(root, userPath)` | `..` traversal and symlink escapes outside workspace root (`FileService`). |
| **Outbound SSRF & DNS-Rebinding** | `assertPublicHttpUrl(rawUrl)` | Requests to loopback, private RFC1918, link-local, or CGNAT IPs (`WebService`, `AudioTranscriber`). |
| **Browser CDP Guard** | `assertSafeBrowserCdpUrl(rawUrl)` | Unauthorized remote/non-loopback Chrome DevTools Protocol endpoints (`BrowserService`). |
| **Bounded HTTP Reads** | `readBoundedText(response, maxBytes)` | Memory exhaustion from unbounded upstream HTTP responses. |
| **Git Injection Guards** | `assertSafeGitPath`, `assertSafeGitRef` | Flag/argument injection (`--upload-pack`, `-c`) in `WorktreeService`. |
| **Secrets Isolation** | `secrets.json` (`0o600`) + `ILogger.registerSecret` | Plaintext key leakage in logs, workspace state, or webview messages. |
| **Binary Trust Gate** | `binaryResolver.ts` | Execution of untrusted workspace-local `heav3ns-micro` binaries. |
| **Webview CSP & Nonces** | `VscodeWebviewProvider` + `getNonce.ts` | Inline script injection and XSS (`SPI-402`). |

## Verification

- [`src/__tests__/securityHardening.test.ts`](../../src/__tests__/securityHardening.test.ts) (`10` tests)
- [`src/__tests__/VscodeWebviewProvider.test.ts`](../../src/__tests__/VscodeWebviewProvider.test.ts)
