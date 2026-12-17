<!-- [LAYER: UI] -->
# KB-02: ProtoBus and HostBridge RPC Framework

## Overview

**MEOWACC-VS** uses a Protobuf-first dual-bus RPC architecture (`198` total RPCs across `17` `.proto` files) generated via `scripts/build-proto.mjs`, `scripts/generate-protobus.mjs`, and `scripts/generate-hostbridge.mjs`.

## ProtoBus (`proto/dietcode/*.proto` — 13 Services, 181 RPCs)

ProtoBus connects the LUMI React webview (`webview-ui/src/services/grpc-client.ts`) to the Extension Host [`RpcHandler`](../../src/core/rpc/handler.ts) and [`Controller`](../../src/core/controller/index.ts):

| Service | RPCs | Primary Responsibility |
| :--- | :---: | :--- |
| `AccountService` | 21 | MEOWACC Cloud auth, organizations, credits, remote config |
| `BrowserService` | 5 | CDP browser connection checks, discovery, SSRF-guarded fetch |
| `CheckpointsService` | 2 | REWIND checkpoint restore (`task`, `workspace`, `taskAndWorkspace`) & diff |
| `FileService` | 12 | Symlink-safe file read/write/search, `openFile`, workspace roots |
| `McpService` | 10 | MCP server lifecycle, tools, resources, prompts, marketplace |
| `ModelsService` | 3 | Model catalog hydration (`models.list`), active selection |
| `RuntimeService` | 85 | `HEAV3NS-MICRO` parity RPCs, Computer Use, Spatial, Skill Forge, Swarm, Telemetry, STT (`transcribeAudio`, `controlVoiceCapture`) |
| `SlashService` | 2 | Slash command catalog & execution |
| `StateService` | 7 | Extension state hydration, posture, telemetry opt-in |
| `TaskService` | 11 | Task creation, cancellation, history, feedback |
| `UiService` | 12 | Sidebar navigation, theme, onboarding, notifications |
| `WebService` | 3 | SSRF-guarded web fetch & link metadata |
| `WorktreeService` | 8 | Git worktree creation, merge, diff, and ref-guarded cleanup |

## HostBridge (`proto/host/*.proto` — 3 Services, 17 RPCs)

HostBridge isolates VS Code APIs behind [`IHostBridgeRpcHandler`](../../src/domain/interfaces/index.ts) and [`src/infrastructure/hosts/vscode/hostbridge/handler.ts`](../../src/infrastructure/hosts/vscode/hostbridge/handler.ts):

- **`EnvService` (5 RPCs)**: Clipboard read/write, host version, debug log, `openExternal`.
- **`WindowService` (8 RPCs)**: `openFile` (with `path:line` support via `pathLine.ts`), `openDiff` (`meowacc-diff:`), `showMessage`, `showInputBox`, `showOpenDialog`, `showSaveDialog`, `getActiveEditor`, `getOpenTabs`.
- **`WorkspaceService` (4 RPCs)**: `getWorkspacePaths`, `openFolder`, `openSidebarPanel`, `saveOpenDocumentIfDirty`.

## Verification

- [`src/core/rpc/__tests__/rpc-handler.test.ts`](../../src/core/rpc/__tests__/rpc-handler.test.ts)
- [`src/infrastructure/hosts/vscode/hostbridge/__tests__/hostbridge.test.ts`](../../src/infrastructure/hosts/vscode/hostbridge/__tests__/hostbridge.test.ts)
- [`src/__tests__/roundtrip.test.ts`](../../src/__tests__/roundtrip.test.ts)
