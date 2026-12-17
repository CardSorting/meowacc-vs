<!-- [LAYER: UI] -->
# Security Best Practices

These practices document the implemented security controls in **MEOWACC-VS**. See [`SECURITY.md`](../SECURITY.md) for vulnerability reporting and [KB-06: Security, Isolation & Trust Boundary](knowledgebase/06-security-isolation-and-trust-boundary.md) for architecture details.

## Secrets & credential hygiene

- Store API keys strictly in `secrets.json` (`0o600` file permissions via `FileStorage`) on the Extension Host; never forward raw secrets to the LUMI webview.
- Register active secrets with `ILogger.registerSecret(...)` so logs redact credentials automatically.
- Pass Gemini API keys via the `x-goog-api-key` HTTP header (`AudioTranscriber`), never in URL query parameters.

## Network, SSRF & browser containment

- Validate every outbound HTTP/webhook/STT URL with `ISecurityGuard.assertPublicHttpUrl` before `fetch`, blocking loopback, private, link-local, CGNAT, and DNS-rebinding targets.
- Validate Chrome DevTools Protocol endpoints with `assertSafeBrowserCdpUrl`.
- Bound all HTTP response body reads with `readBoundedText` (e.g., `512 KiB` cap on STT responses).

## Workspace, Git & supply-chain boundaries

- Resolve all workspace file operations through `resolveSafeWorkspacePath` to block `..` traversal and symlink escapes.
- Validate Git branch refs and file paths through `assertSafeGitRef` and `assertSafeGitPath` before spawning `git` in `WorktreeService`.
- Gate workspace-local `heav3ns-micro` binaries via `binaryResolver.ts` trust checks rather than blindly executing untrusted workspace binaries.
- Restrict raw RPC dispatch (`RuntimeService.callMethod`) to an explicit allowlist.

## Webview & native voice capture

- Enforce per-render cryptographic nonces (`getNonce.ts`) and strict Content Security Policy in `VscodeWebviewProvider`.
- Never assign unsanitized `innerHTML` (`SPI-402`).
- Write local Whisper/capture temp directories with `0o700` and temp audio files with `0o600` on POSIX, cleaning up in `finally` blocks and on `captureEpoch` cancellation.
