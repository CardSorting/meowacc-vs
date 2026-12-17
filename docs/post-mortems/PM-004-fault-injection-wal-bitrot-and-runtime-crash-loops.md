<!-- [LAYER: UI] -->
# PM-004: Fault-Injection Analysis — WAL Bit-Rot and Runtime Crash Loops

- **Date**: 2026-12-16
- **Severity**: SEV-1 (Fault-Injection Simulation)
- **Status**: Resolved & Regression-Protected (`4505a6c`)
- **Affected zones**: INFRASTRUCTURE | CORE
- **Related ADR / playbook**: [ADR-0003](../adr/ADR-0003-zenith-crash-safe-chat-history-storage.md), [ADR-0004](../adr/ADR-0004-heav3ns-micro-stdio-bridge-and-supply-chain-trust.md), [PB-001](../playbooks/PB-001-runtime-crash-loops-and-binary-resolution.md), [PB-002](../playbooks/PB-002-chat-history-wal-corruption-and-lock-recovery.md)

## Summary

This record documents deterministic fault-injection scenarios exercised in Vitest rather than production incidents: (1) CRC32 WAL bit-rot, torn WAL tails, and low-disk compaction pressure in `ChatHistoryStore`, and (2) rapid `heav3ns-micro` process exits and `retryAfterMs` / `AbortSignal` races in `Heav3nsRuntimeClient`.

## Root cause

Without framed CRC32 checksums, `.baklink` atomic swaps, and a low-disk circuit breaker, a mid-write crash corrupts chat history indexes. Without `crashCount` tracking and posture/secret re-sync, rapid runtime exits cause infinite restart storms or stale state.

## Action items

| Action | Owner role | Priority | Status | Verification |
|---|---|---|---|---|
| CRC32 WAL codec + `ChatHistoryDoctor` recovery | Storage | High | Done | `chatHistoryStore.test.ts` |
| `Heav3nsRuntimeClient` circuit breaker & re-sync | Runtime | High | Done | `runtimeResilience.test.ts` |

## Lessons learned

Deterministic fault-injection tests in Vitest verify recovery paths continuously without waiting for production failures.

## Verification

- `npm test -- src/infrastructure/storage/__tests__/chatHistoryStore.test.ts src/__tests__/runtimeResilience.test.ts`
