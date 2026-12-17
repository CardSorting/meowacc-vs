<!-- [LAYER: UI] -->
# ADR-0004: `HEAV3NS-MICRO` Stdio Bridge and Supply-Chain Trust Gate

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: MEOWACC-VS Runtime & Security
- **Related work**: Commit `4505a6c`; [KB-03](../knowledgebase/03-heav3ns-micro-runtime-bridge.md); [KB-06](../knowledgebase/06-security-isolation-and-trust-boundary.md)

## Status

Accepted.

## Context

The Rust `heav3ns-micro` runtime executes agentic tools and workspace operations. Executing an arbitrary binary from an opened repository without trust verification creates a supply-chain RCE vector, and unguarded restarts can trigger infinite crash loops.

## Decision

Wrap `heav3ns-micro --stdio` in [`Heav3nsRuntimeClient`](../../src/infrastructure/runtime/Heav3nsRuntimeClient.ts) behind `IHeav3nsRuntimeClient`, enforce workspace binary trust gating in [`binaryResolver.ts`](../../src/infrastructure/runtime/binaryResolver.ts), add a crash-loop circuit breaker with posture/secret re-sync on restart, and allowlist raw RPC dispatch.

### Options considered

- **Unchecked `PATH` / workspace binary execution**: Rejected as a supply-chain vulnerability.

## Consequences

### Positive

- Safe isolation of untrusted workspaces and deterministic recovery from transient runtime crashes.

### Negative / trade-offs

- Requires explicit `npm run sync:runtime` or trusted configuration for custom runtime binaries.

## Verification

- [`src/__tests__/runtimeIntegration.test.ts`](../../src/__tests__/runtimeIntegration.test.ts)
- [`src/__tests__/runtimeResilience.test.ts`](../../src/__tests__/runtimeResilience.test.ts)
- [`src/__tests__/securityHardening.test.ts`](../../src/__tests__/securityHardening.test.ts)
