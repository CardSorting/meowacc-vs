<!-- [LAYER: UI] -->
# PB-001: Runtime Crash Loops and Binary Resolution

- **Playbook ID**: PB-001
- **Related ADR / KB**: [ADR-0004](../adr/ADR-0004-heav3ns-micro-stdio-bridge-and-supply-chain-trust.md), [KB-03](../knowledgebase/03-heav3ns-micro-runtime-bridge.md)

## Triage at a glance

| Signal | Required safety invariant |
|---|---|
| `Heav3nsRuntimeClient` opens circuit breaker on rapid crashes, or `binaryResolver.ts` rejects a workspace binary. | Never bypass workspace trust gating to execute an untrusted repository binary. |

## Remediation steps

1. Inspect the MEOWACC Output channel (`ILogger`) for `crashCount`, exit code, and resolved binary path.
2. Verify `meowacc.runtimePath` in VS Code settings and check `bin/heav3ns-micro` existence (`npm run sync:runtime`).
3. If the workspace is trusted and you need to rebuild the bundled runtime, run `npm run sync:runtime -- --build`.
4. Trigger `MEOWACC: Restart Runtime` (`meowacc.restartRuntime`) from the Command Palette; `Controller` automatically re-syncs posture and secrets on restart.

## Verification

```bash
npm test -- src/__tests__/runtimeResilience.test.ts src/__tests__/runtimeIntegration.test.ts
```
