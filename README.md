<!-- [LAYER: UI] -->
# MEOWACC VS

Greenfield VS Code extension with full `HEAV3NS-MICRO` runtime parity, combining:
- **ProtoBus & HostBridge RPC Framework** (`src/core/rpc/`, `src/hosts/vscode/`)
- **LUMI Sidebar React Webview** (`webview-ui/`)
- **HEAV3NS-MICRO Rust Agent Runtime** (`bin/heav3ns-micro --stdio`)

## Parity Capabilities

- **13 ProtoBus Services**: `AccountService`, `BrowserService`, `CheckpointsService`, `FileService`, `McpService`, `ModelsService`, `RuntimeService` (78 sovereign runtime RPCs covering Computer Use, Spatial Engine, Browser DOM, Skill Forge, Swarm Streams, Flight Self-Test, GitHub Remotes, Onboarding & Execution Telemetry), `SlashService`, `StateService`, `TaskService`, `UiService`, `WebService`, `WorktreeService`.
- **Guided Sovereign Onboarding (`SovereignOnboardingView`)**: 3-step first-run wizard (`Runtime` -> `Intelligence Route` [API Key, Codex OAuth, Zero-Key Local AI (`ollama`/`lmstudio`/`vllm`/`sglang`), or MEOW/ACC Cloud] -> `Posture & Telemetry Consent`) synced with `meowaccSignIn`, `acceptTelemetry`, `telemetryOptIn`, and `meowacc.openOnboarding`.
- **Authoritative Execution Telemetry & FinOps Studio (`SovereignTelemetryTab`)**: 10-tab Sovereign Studio (`Overview`, `Telemetry`, `MEOW-JOY`, `Automation`, `REWIND`, `Memory`, `Swarm`, `Project`, `Git`, `Side Query`) with honest decomposed timing (`queueMs`, `processingMs`, `toolExecMs`, `externalWaitMs`, `approvalWaitMs`), `ExecutionLifecyclePhase` tracking, Computer Use / Spatial / Browser DOM / Skill Forge controls, live `project.state` streaming + autonomous `repairProject`, GitHub remote/publish & commit log inspection, `meowaccCreditWatch`, `meowaccHarnessTrends`, interactive `setTelemetryOptIn`, and `meowacc.showTelemetry`.
- **Full `HEAV3NS-MICRO` Slash Command & Live Event Parity**: 40+ runtime slash commands (`/mode`, `/receipts`, `/turn`, `/undo`, `/restore`, `/context`, `/prompt`, `/stats`, `/vfs`, `/diff`, `/commit`, `/discard`, `/tools`, `/memory`, `/skills`, `/soul`, `/forge`, `/doctor`, `/computer`, `/spatial`, `/browser`, `/vision`, `/legion`, `/swarm`, `/compact`, `/provider`, `/profile`, `/model`, `/reasoning`, `/snapshot`, `/rewind`, `/ci`, `/joy`, `/sweep`, `/hygiene`) with live `models.changed` active configuration sync and diff/line-delta activity previews.
- **5-Stop Execution Posture Dial & Live Hot-Swap**: VS Code Status Bar indicator (`Ask`, `Accept Edits`, `Plan`, `Auto-Review`, `Full Access`) with offline/online health state, `Restart Runtime`, and live runtime hot-swapping on workspace/configuration changes.
- **All 45 `ApiProvider` Enums & 43+ Secret Slots**: Mapped to `HEAV3NS-MICRO` canonical provider IDs with `0o600` secret isolation, Codex multi-account management, and string-slug `models.list` catalog hydration.
- **3-Mode REWIND Checkpoints, `turn.undo`, & Virtual Diff Viewer**: `task`, `workspace`, and `taskAndWorkspace` restore modes, `meowacc-diff:` `TextDocumentContentProvider`, and HostBridge `openDiff` for `checkpointDiff`, `taskCompletionViewChanges`, and `streamExplainChanges`.
- **Security Hardening**: SSRF + DNS-rebinding guards (`WebService`, `BrowserService`), bounded HTTP stream reads, Git ref/path injection guards (`WorktreeService`), symlink-safe workspace path resolution (`FileService`), supply-chain workspace binary trust gating (`binaryResolver.ts`), crash-loop circuit breaker, and allowlisted raw RPC dispatch.
- **Spider / MEOW-JOY Diagnostics & IDE Commands**: Command Palette + `editor/context` menu actions for `Open Sovereign Studio`, `Switch Agent Profile`, `Manage Checkpoints (REWIND)`, `Launch Synthetic Swarm Formation`, `Run JOY CI Gate`, `Cycle Execution Posture`, `Undo Last Turn`, `Run Spider / MEOW-JOY Check`, `Run Runtime Doctor`, `Run Workspace Hygiene Sweep`, `Inspect Runtime Context`, `Ask Side Query`, `Start/Stop Project Runner`, `Show Turn Receipts`, `Sign In to MEOWACC Cloud`, and `Restart Runtime`.

## Scripts

```bash
npm install
npm --prefix webview-ui install

npm run protos          # Compile proto/{dietcode,host}/*.proto for extension host
npm run protos:webview  # Compile proto/dietcode/*.proto for webview-ui
npm run build:all       # Typecheck + bundle dist/extension.js + build webview-ui
npm test                # Run extension unit, roundtrip, and stdio runtime integration tests
npm run test:webview    # Run webview-ui Vitest suite
npm run sync:runtime    # Sync target/release/heav3ns-micro from HEAV3NS-MICRO (--build to compile)
```

## Running in VS Code

1. Run `npm run build:all`.
2. Open `/Users/bozoegg/Desktop/MEOWACC-VS` in VS Code and press **F5** (`Run MEOWACC VS Extension`).
3. Open the **MEOWACC** icon in the Activity Bar.
