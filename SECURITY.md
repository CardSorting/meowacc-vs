<!-- [LAYER: UI] -->
# Security Policy

**MEOWACC-VS** handles provider API credentials, local chat history shards, OS microphone capture, workspace file access, and external runtime binary execution. Treat suspected credential exposure, SSRF/DNS-rebinding bypasses, path traversal, Git injection, or unsafe binary resolution as security issues.

## Reporting a vulnerability

Do not disclose an unpatched vulnerability in a public issue. Use GitHub's private vulnerability reporting for this repository. Include the affected commit or version, impact, reproduction steps, and any suggested mitigation. Never include live API keys or customer data; use redacted examples.

If private reporting is unavailable, contact a repository maintainer through GitHub and request a private channel. Reporters should avoid testing against systems or accounts they do not own.

## Scope and handling

Reports involving any of the following boundaries are in scope:

- **Secrets & Storage Isolation**: `secrets.json` (`0o600` permissions), secret redaction in `Logger`, and Zenith `ChatHistoryStore` path/key sanitization.
- **Network & Browser Guards**: SSRF and DNS-rebinding protections (`assertPublicHttpUrl`, `assertSafeBrowserCdpUrl`), bounded HTTP response reads (`readBoundedText`), and `x-goog-api-key` header isolation (no keys in URL query strings).
- **Workspace & Git Safety**: Symlink-safe workspace path containment (`resolveSafeWorkspacePath`) and Git ref/path injection guards (`assertSafeGitPath`, `assertSafeGitRef`).
- **Supply-Chain & Runtime Trust**: `binaryResolver.ts` workspace-binary trust gating, crash-loop circuit breaking, and allowlisted raw RPC dispatch (`RuntimeService.callMethod`).
- **Webview & Audio Capture**: Webview CSP/nonce isolation (`getNonce`), DOM XSS hygiene (`SPI-402`), and `0o600` temp file isolation in `AudioTranscriber` / `NativeVoiceCapture`.

See [Security Best Practices](docs/SECURITY_BEST_PRACTICES.md) and [KB-06: Security, Isolation & Trust Boundary](docs/knowledgebase/06-security-isolation-and-trust-boundary.md) for implementation details.
