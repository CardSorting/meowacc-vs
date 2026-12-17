<!-- [LAYER: UI] -->
# MEOWACC-VS Project Map

This map describes the repository as organized today. The authoritative path-to-zone mappings are [`stability.config.json`](../stability.config.json) and [`AGENTS.md`](../AGENTS.md); keep this guide synchronized when either changes.

## Repository roots

| Path | Zone | Purpose |
|---|---|---|
| `src/plumbing/` | `PLUMBING` | Stateless leaf helpers (`audio`, `shell`, `errors`, `lru-cache`, `protobus`, `pathLine`, `clone`, `getNonce`, `registry`, `rpc-request-registry`) |
| `src/domain/` | `DOMAIN` | Pure business rules, types, policies, and formal `I<Name>` contracts (`interfaces/index.ts`); 0% I/O |
| `src/infrastructure/` | `INFRASTRUCTURE` | Concrete I/O adapters (`storage/`, `runtime/`, `hosts/`, `audio/`, `security.ts`, `logger.ts`) |
| `src/core/` | `CORE` | Application orchestration (`controller/`, `rpc/`, `runtime/`, `webview/`); 0 `vscode` imports |
| `src/ui/` | `UI` | VS Code host surfaces (`vscode/VscodeWebviewProvider.ts`, `commands.ts`, `joyDiagnostics.ts`) & webview RPC client (`client/`) |
| `src/extension.ts`, `src/common.ts`, `src/testing/harness.ts` | `UI` | Composition roots wiring concrete infrastructure to domain interfaces and core |
| `src/generated/`, `src/shared/proto/` | Generated | Auto-generated ProtoBus/HostBridge TypeScript stubs (`scripts/build-proto.mjs`) |
| `webview-ui/src/` | `UI` | LUMI React + Vite + Tailwind sidebar SPA, Sovereign Studio, Onboarding, Streaming Diffs, Voice Input |
| `proto/` | `INFRASTRUCTURE` | Canonical `.proto` schemas (`proto/dietcode/*.proto`, `proto/host/*.proto`) |
| `scripts/` | `INFRASTRUCTURE` | Protobuf codegen, `esbuild.mjs` / runtime sync, and documentation governance (`docs-check.mjs`, `docs-roll.mjs`) |
| `.agents/` | `UI` | Canonical MEOW-JOY skills (`trust-integrity`, `dogfood-qa`, `visual-docs`, `zenith-long-horizon`) |
| `docs/` | `UI` | Reference, explanation, operations, ADRs, post-mortems, wiki, git history, and visuals |

## Important module groups

### Plumbing (`src/plumbing/`)

- `errors.ts`: `RpcError`, `RpcErrorCode`, `toRpcError`.
- `audio.ts`: MIME normalization, bounded base64 decode (`12 MiB` cap), RFC 7578 multipart builder, STT provider order, `avfoundation`/`dshow` device parsers, `inspectPcmWavAudio`.
- `shell.ts`: Cross-platform shell/path normalization and command helpers.
- `lru-cache.ts`: `IntrusiveLru` O(1) bounded LRU cache.
- `pathLine.ts`: `file:line` path parser for diff/file navigation.
- `protobus.ts`, `registry.ts`, `rpc-request-registry.ts`, `getNonce.ts`, `clone.ts`.

### Domain (`src/domain/`)

- `interfaces/index.ts`: Formal `I<ClassName>` contracts (`ILogger`, `IHostProvider`, `IWebviewProvider`, `IKeyValueStore`, `IChatHistoryStore`, `IStorageContext`, `IHostBridgeRpcHandler`, `IHostServiceRegistry`, `IMeowAccDiffContentProvider`, `ISecurityGuard`, `IAudioTranscriber`, `INativeVoiceCapture`, `IHeav3nsRuntimeClient`).
- `messages.ts`, `messages-dietcode.ts`: Canonical chat message and `HistoryItem` models.
- `host-provider-types.ts`, `rpc-types.ts`, `runtime-types.ts`: Transport and runtime boundary types.

### Infrastructure (`src/infrastructure/`)

- `storage/`: Zenith `ChatHistoryStore`, `ChatIndexWal`, `chat-wal-codec.ts`, `ChatShardIo`, `ChatHistoryDoctor`, `chat-history-policy.ts`, `CrossProcessLock`, `StorageCoherence`, `FileStorage`, `StorageContext`.
- `runtime/`: `Heav3nsRuntimeClient` (stdio JSON-RPC bridge, crash-loop circuit breaker, retry/abort), `binaryResolver.ts` (supply-chain workspace trust gating).
- `audio/`: `AudioTranscriber` (Groq → OpenAI → Gemini → local `whisper`/`whisper-cli`), `NativeVoiceCapture` (macOS/Windows/Linux OS capture + retry buffer), `probe.ts` (`findAudioExecutableOnPath`).
- `hosts/`: `HostProvider`, `vscode/diffProvider.ts` (`meowacc-diff:`), `vscode/hostbridge/` (`env/`, `window/`, `workspace/`, `handler.ts`, `service-registry.ts`).
- `security.ts`, `logger.ts`.

### Core (`src/core/`)

- `controller/`: `Controller` (`index.ts`) + 13 ProtoBus service handlers (`account`, `browser`, `checkpoints`, `file`, `mcp`, `models`, `runtime/`, `slash`, `state`, `task`, `ui`, `web`, `worktree`), `taskHistory.ts`, `taskLifecycle.ts`, `stateBuilder.ts`, `runtimeEventHandler.ts`, `runtimeSync.ts`, `meowaccSync.ts`, `promptComposer.ts`, `providerMapping.ts`, `rpcHelpers.ts`.
- `rpc/`: `handler.ts`, `subscription.ts`, `middleware.ts`, `recorder.ts`, `abort.ts`, `types.ts`.
- `runtime/`: `eventTranslator.ts`, `executionTelemetry.ts`, `executionTelemetryTracker.ts`, `meowaccSession.ts`, `walkthroughProjection.ts`, `walkthroughActivityNormalizer.ts`.
- `webview/`: `WebviewProvider.ts`.

### UI (`src/ui/` & `webview-ui/src/`)

- `src/ui/vscode/`: `VscodeWebviewProvider.ts`, `commands.ts`, `joyDiagnostics.ts`.
- `src/ui/client/`: `rpc-client-base.ts`, `rpc-client-transport.ts`.
- `webview-ui/src/components/`: `chat/` (`ChatView`, `ChatRow`, `StreamingDiffCard`, `StreamingDiffHeader`, `StreamingDiffRows`, `useBufferedDiffPlayback`, `VoiceInputBar`, `useSpeechToText`, `LiveLoopBanner`), `sovereign/` (11-tab Sovereign Studio), `onboarding/` (`SovereignOnboardingView`), `settings/`, `history/`, `mcp/`, `account/`.

## Dependency direction

```text
              UI (src/ui/, webview-ui/src/, docs/)
              │
              ▼
       CORE ──► DOMAIN ◄── INFRASTRUCTURE
       (src/core/)  (src/domain/)   (src/infrastructure/)
                         │
                         ▼
                     PLUMBING (src/plumbing/)
```

## Updating this map

When a module is added, moved, or changes zone ownership, update this file, [`docs/CODE_TO_DOC_MAP.md`](CODE_TO_DOC_MAP.md), and [`stability.config.json`](../stability.config.json) (only if a new root directory is added; never weaken existing rules). Run `npm run docs:check` and `npm test` before review.
