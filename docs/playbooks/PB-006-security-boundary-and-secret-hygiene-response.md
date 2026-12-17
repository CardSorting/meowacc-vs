<!-- [LAYER: UI] -->
# PB-006: Security Boundary and Secret Hygiene Response

- **Playbook ID**: PB-006
- **Related ADR / KB**: [KB-06](../knowledgebase/06-security-isolation-and-trust-boundary.md), [Security Best Practices](../SECURITY_BEST_PRACTICES.md)

## Triage at a glance

| Signal | Required safety invariant |
|---|---|
| SSRF/CDP block, workspace symlink escape, Git ref/path rejection, or `secrets.json` permission drift. | Never relax `ISecurityGuard` checks or store API keys outside `secrets.json` (`0o600`). |

## Remediation steps

1. Verify `secrets.json` permissions (`0o600` on POSIX) and confirm `ILogger.registerSecret` is active for any newly added secret slots.
2. Audit any new outbound `fetch` or CDP call to ensure it passes `assertPublicHttpUrl` / `assertSafeBrowserCdpUrl` and `readBoundedText`.
3. Audit any new workspace file or Git command handler to ensure `resolveSafeWorkspacePath`, `assertSafeGitPath`, and `assertSafeGitRef` are invoked before I/O.

## Verification

```bash
npm test -- src/__tests__/securityHardening.test.ts src/__tests__/VscodeWebviewProvider.test.ts
```
