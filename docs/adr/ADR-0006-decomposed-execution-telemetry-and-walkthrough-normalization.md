<!-- [LAYER: UI] -->
# ADR-0006: Decomposed Execution Telemetry and Walkthrough Normalization

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: MEOWACC-VS Core Engineering
- **Related work**: Commits `4505a6c`, `56d11aa`, `4a452bd`; [KB-07](../knowledgebase/07-execution-telemetry-walkthrough-and-studio.md)

## Status

Accepted.

## Context

Wall-clock turn duration hides whether time was spent in queue, local processing, tool execution, external model wait, or human approval. Additionally, `walkthroughProjection.ts` approached the 800-line module cap.

## Decision

Decompose turn telemetry in [`executionTelemetry.ts`](../../src/core/runtime/executionTelemetry.ts) into `queueMs`, `processingMs`, `toolExecMs`, `externalWaitMs`, and `approvalWaitMs` with `ExecutionLifecyclePhase` tracking, and extract [`walkthroughActivityNormalizer.ts`](../../src/core/runtime/walkthroughActivityNormalizer.ts) (`56d11aa`) alongside batched activity updates (`4a452bd`).

### Options considered

- **Single `durationMs` scalar**: Rejected as misleading for FinOps and latency diagnostics.

## Consequences

### Positive

- Accurate latency attribution in `SovereignTelemetryTab` and clean `< 800`-line compliance.

### Negative / trade-offs

- Requires disciplined lifecycle event emission across `runtimeEventHandler.ts`.

## Verification

- [`src/__tests__/executionTelemetry.test.ts`](../../src/__tests__/executionTelemetry.test.ts)
- [`src/__tests__/walkthroughProjection.test.ts`](../../src/__tests__/walkthroughProjection.test.ts)
- [`src/core/__tests__/runtimeEventHandler.test.ts`](../../src/core/__tests__/runtimeEventHandler.test.ts)
