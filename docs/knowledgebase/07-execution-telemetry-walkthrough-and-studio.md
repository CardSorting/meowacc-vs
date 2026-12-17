<!-- [LAYER: UI] -->
# KB-07: Execution Telemetry, Walkthrough and Sovereign Studio

## Decomposed Execution Telemetry

[`executionTelemetry.ts`](../../src/core/runtime/executionTelemetry.ts) and [`executionTelemetryTracker.ts`](../../src/core/runtime/executionTelemetryTracker.ts) track honest, decomposed turn timing rather than conflating wall-clock duration with model compute:

- **Timing Buckets**: `queueMs`, `processingMs`, `toolExecMs`, `externalWaitMs`, and `approvalWaitMs`.
- **Lifecycle Tracking**: `ExecutionLifecyclePhase` transitions paired with `meowaccCreditWatch` and `meowaccHarnessTrends` in [`onboardingAndTelemetry.ts`](../../src/core/controller/runtime/onboardingAndTelemetry.ts).
- **Walkthrough Projection & Normalization**: [`walkthroughProjection.ts`](../../src/core/runtime/walkthroughProjection.ts) and [`walkthroughActivityNormalizer.ts`](../../src/core/runtime/walkthroughActivityNormalizer.ts) (extracted in `56d11aa`) convert raw runtime events into structured walkthrough cards.

## 11-Tab Sovereign Studio (`SovereignStudioPanel.tsx`)

[`SovereignStudioPanel.tsx`](../../webview-ui/src/components/sovereign/SovereignStudioPanel.tsx) renders 11 diagnostic and control tabs:

| Tab ID | Label | Primary Surface |
| :--- | :--- | :--- |
| `overview` | `Overview` | `SovereignOverviewTab.tsx` |
| `walkthrough` | `Walkthrough` | `SovereignWalkthroughTab.tsx` |
| `telemetry` | `Telemetry` | `SovereignTelemetryTab.tsx` |
| `joy` | `MEOW-JOY` | `SovereignJoyTab.tsx` |
| `automation` | `Automation` | `SovereignAutomationTab.tsx` (Computer Use / Spatial / Browser DOM / Skill Forge) |
| `checkpoints` | `REWIND` | `SovereignCheckpointsTab.tsx` (`task`, `workspace`, `taskAndWorkspace`) |
| `memory` | `Memory` | `SovereignMemoryTab.tsx` |
| `swarm` | `Swarm` | `SovereignSwarmTab.tsx` |
| `project` | `Project` | `SovereignProjectTab.tsx` (`project.state` streaming + `repairProject`) |
| `git` | `Git` | `SovereignGitTab.tsx` (GitHub remote/publish & commit log) |
| `sidequery` | `Side Query` | `SovereignSideQueryTab.tsx` |

## Verification

- [`src/__tests__/executionTelemetry.test.ts`](../../src/__tests__/executionTelemetry.test.ts)
- [`src/__tests__/walkthroughProjection.test.ts`](../../src/__tests__/walkthroughProjection.test.ts)
- [`webview-ui/src/components/sovereign/SovereignStudioPanel.test.tsx`](../../webview-ui/src/components/sovereign/SovereignStudioPanel.test.tsx)
