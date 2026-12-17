<!-- [LAYER: UI] -->
# KB-03: `HEAV3NS-MICRO` Runtime Bridge and Trust Gate

## Architecture

[`Heav3nsRuntimeClient`](../../src/infrastructure/runtime/Heav3nsRuntimeClient.ts) implements [`IHeav3nsRuntimeClient`](../../src/domain/runtime-types.ts), spawning `bin/heav3ns-micro --stdio` and communicating over newline-delimited JSON-RPC stdio.

```mermaid
sequenceDiagram
    participant Ctrl as Controller (CORE)
    participant Client as Heav3nsRuntimeClient (INFRA)
    participant Resolver as binaryResolver (INFRA)
    participant Bin as heav3ns-micro --stdio

    Ctrl->>Client: start()
    Client->>Resolver: resolveRuntimeBinary()
    Resolver-->>Client: trusted binary path (or reject untrusted workspace bin)
    Client->>Bin: spawn(--stdio) with sanitized env
    Ctrl->>Client: call(method, params, AbortSignal)
    Client->>Bin: JSON-RPC request
    Bin-->>Client: JSON-RPC response / streaming event
    Note over Client: On crash: increment crashCount, trip circuit breaker if rapid loop, re-sync posture & secrets on restart
```

## Key Resilience Mechanisms

- **Supply-Chain Workspace Binary Trust Gate** ([`binaryResolver.ts`](../../src/infrastructure/runtime/binaryResolver.ts)): Distinguishes bundled/configured binaries from untrusted workspace-local binaries, preventing arbitrary code execution when opening untrusted repositories.
- **Retry & `AbortSignal` Support**: Idempotent read RPCs honor `retryAfterMs` and caller `AbortSignal` without leaking pending timers or requests.
- **Crash-Loop Circuit Breaker**: Tracks `crashCount` across unexpected exits (ignoring clean `dispose()`), opens the circuit breaker on rapid crash loops, and triggers `Controller` auto-restart with posture and secret re-sync.

## Verification

- [`src/__tests__/runtimeIntegration.test.ts`](../../src/__tests__/runtimeIntegration.test.ts): Exercises real `bin/heav3ns-micro --stdio` parity RPCs and graceful shutdown.
- [`src/__tests__/runtimeResilience.test.ts`](../../src/__tests__/runtimeResilience.test.ts): Fault-injection tests for retries, `AbortSignal`, crash-loop circuit breaker, and posture/secret re-sync.
- [`src/__tests__/securityHardening.test.ts`](../../src/__tests__/securityHardening.test.ts): Binary trust gating and allowlisted raw RPC dispatch.
