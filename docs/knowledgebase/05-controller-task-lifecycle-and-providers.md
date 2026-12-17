<!-- [LAYER: UI] -->
# KB-05: Controller, Task Lifecycle and Provider Mapping

## Controller Orchestration (`src/core/controller/`)

[`Controller`](../../src/core/controller/index.ts) is the central `CORE` coordinator implementing `IController`, bridging ProtoBus requests, `IStorageContext`, `IHeav3nsRuntimeClient`, and `WebviewProvider` without importing `"vscode"`:

- **13 Service Handler Modules**: `account/`, `browser/`, `checkpoints/`, `file/`, `mcp/`, `models/`, `runtime/`, `slash/`, `state/`, `task/`, `ui/`, `web/`, `worktree/`, supported by [`rpcHelpers.ts`](../../src/core/controller/rpcHelpers.ts) (extracted in `7852f60`).
- **Runtime Helpers**: [`runtime/helpers.ts`](../../src/core/controller/runtime/helpers.ts) and [`runtime/extended.ts`](../../src/core/controller/runtime/extended.ts) provide string-arg (`4a452bd`) and boolean (`a6eed30`) runtime handler helpers.
- **Task Lifecycle & Cancellation**: [`taskLifecycle.ts`](../../src/core/controller/taskLifecycle.ts) manages task creation, active run tracking, and clean cancellation lifecycle (`f17e140`), ensuring runtime aborts and UI state stay synchronized.

## Provider Mapping & 5-Stop Posture Dial

- [`providerMapping.ts`](../../src/core/controller/providerMapping.ts): Maps all `45` `ApiProvider` enums and `43+` secret slots to canonical `HEAV3NS-MICRO` provider IDs with string-slug `models.list` catalog hydration and `models.changed` live sync.
- **5-Stop Execution Posture Dial**: `Ask` → `Accept Edits` → `Plan` → `Auto-Review` → `Full Access`, surfaced in the VS Code Status Bar (`meowacc.cyclePosture`) and synchronized via [`runtimeSync.ts`](../../src/core/controller/runtimeSync.ts) and [`meowaccSync.ts`](../../src/core/controller/meowaccSync.ts).

## Verification

- [`src/core/__tests__/providerMapping.test.ts`](../../src/core/__tests__/providerMapping.test.ts)
- [`src/core/__tests__/runtimeEventHandler.test.ts`](../../src/core/__tests__/runtimeEventHandler.test.ts)
- [`src/__tests__/meowaccSession.test.ts`](../../src/__tests__/meowaccSession.test.ts)
