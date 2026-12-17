<!-- [LAYER: UI] -->
# MEOWACC-VS Knowledgebase

The **MEOWACC-VS Knowledgebase** documents the implemented architecture, RPC contracts, persistence engine, runtime bridge, LUMI webview, security boundaries, and voice pipeline of **MEOWACC-VS**.

---

## 1. Core Architecture, RPC & Runtime

| ID | Article | Primary Code Modules | Summary |
| :--- | :--- | :--- | :--- |
| **KB-01** | [**System Architecture & 5-Zone Joyzoning**](01-system-architecture-and-joyzoning.md) | [`src/domain/interfaces/index.ts`](../../src/domain/interfaces/index.ts), [`src/__tests__/architectureInvariants.test.ts`](../../src/__tests__/architectureInvariants.test.ts), [`stability.config.json`](../../stability.config.json) | 5 code zones (`PLUMBING`, `DOMAIN`, `INFRASTRUCTURE`, `CORE`, `UI`), `I<ClassName>` contracts, `vscode` isolation, and `< 800`-line caps. |
| **KB-02** | [**ProtoBus & HostBridge RPC Framework**](02-protobus-and-hostbridge-rpc.md) | [`proto/`](../../proto/dietcode/runtime.proto), [`src/core/rpc/handler.ts`](../../src/core/rpc/handler.ts), [`src/infrastructure/hosts/vscode/hostbridge/handler.ts`](../../src/infrastructure/hosts/vscode/hostbridge/handler.ts) | 13 `dietcode.*` ProtoBus services (`181` RPCs), 3 `host.*` HostBridge services (`17` RPCs), streaming subscriptions, and codegen. |
| **KB-03** | [**`HEAV3NS-MICRO` Runtime Bridge & Trust Gate**](03-heav3ns-micro-runtime-bridge.md) | [`Heav3nsRuntimeClient.ts`](../../src/infrastructure/runtime/Heav3nsRuntimeClient.ts), [`binaryResolver.ts`](../../src/infrastructure/runtime/binaryResolver.ts), [`scripts/sync-runtime.mjs`](../../scripts/sync-runtime.mjs) | Stdio JSON-RPC transport, retry/abort handling, crash-loop circuit breaker, workspace trust gating, and posture re-sync. |
| **KB-04** | [**Zenith Chat History Storage Engine**](04-zenith-chat-history-storage.md) | [`chat-history-store.ts`](../../src/infrastructure/storage/chat-history-store.ts), [`chat-index-wal.ts`](../../src/infrastructure/storage/chat-index-wal.ts), [`chat-wal-codec.ts`](../../src/infrastructure/storage/chat-wal-codec.ts), [`storage-coherence.ts`](../../src/infrastructure/storage/storage-coherence.ts) | Sharded transcripts, CRC32-framed WAL, `.baklink` atomic swaps, `CrossProcessLock`, `ChatHistoryDoctor`, and LRU eviction. |
| **KB-05** | [**Controller, Task Lifecycle & Provider Mapping**](05-controller-task-lifecycle-and-providers.md) | [`src/core/controller/index.ts`](../../src/core/controller/index.ts), [`taskLifecycle.ts`](../../src/core/controller/taskLifecycle.ts), [`providerMapping.ts`](../../src/core/controller/providerMapping.ts), [`runtimeSync.ts`](../../src/core/controller/runtimeSync.ts) | `Controller` orchestration, 45 `ApiProvider` enums, task cancellation, `models.changed` sync, and 5-stop posture dial. |
| **KB-06** | [**Security, Isolation & Trust Boundary**](06-security-isolation-and-trust-boundary.md) | [`src/infrastructure/security.ts`](../../src/infrastructure/security.ts), [`src/__tests__/securityHardening.test.ts`](../../src/__tests__/securityHardening.test.ts), [`src/plumbing/getNonce.ts`](../../src/plumbing/getNonce.ts) | `0o600` `secrets.json`, SSRF/DNS-rebinding & CDP guards, symlink-safe workspace paths, Git ref/path guards, and webview CSP. |

---

## 2. Telemetry, LUMI Webview, Shell, Voice & Diagnostics

| ID | Article | Primary Code Modules | Summary |
| :--- | :--- | :--- | :--- |
| **KB-07** | [**Execution Telemetry, Walkthrough & Sovereign Studio**](07-execution-telemetry-walkthrough-and-studio.md) | [`executionTelemetry.ts`](../../src/core/runtime/executionTelemetry.ts), [`walkthroughProjection.ts`](../../src/core/runtime/walkthroughProjection.ts), [`walkthroughActivityNormalizer.ts`](../../src/core/runtime/walkthroughActivityNormalizer.ts), [`SovereignStudioPanel.tsx`](../../webview-ui/src/components/sovereign/SovereignStudioPanel.tsx) | Decomposed turn timing, `ExecutionLifecyclePhase`, walkthrough normalization, and the 11-tab Sovereign Studio. |
| **KB-08** | [**LUMI Webview & Buffered Streaming Diff Engine**](08-lumi-webview-and-streaming-diff-engine.md) | [`StreamingDiffCard.tsx`](../../webview-ui/src/components/chat/StreamingDiffCard.tsx), [`useBufferedDiffPlayback.ts`](../../webview-ui/src/components/chat/useBufferedDiffPlayback.ts), [`diffPlaybackQueue.ts`](../../webview-ui/src/utils/diffPlaybackQueue.ts), [`intraLineDiff.ts`](../../webview-ui/src/utils/intraLineDiff.ts) | Buffered diff playback queue, hunk folding, intra-line LCS diffs, cadence bars, `LiveLoopBanner`, and calm-comfort UX. |
| **KB-09** | [**Shell Integration, Command Execution & Worktrees**](09-shell-command-execution-and-worktrees.md) | [`src/plumbing/shell.ts`](../../src/plumbing/shell.ts), [`src/core/controller/worktree/index.ts`](../../src/core/controller/worktree/index.ts), [`terminalOutput.ts`](../../webview-ui/src/utils/terminalOutput.ts) | Cross-platform shell/path helpers, command output rendering, `path:line` navigation, and Git worktree management. |
| **KB-10** | [**Speech-to-Text & Native Voice Capture**](10-speech-to-text-and-native-voice-capture.md) | [`src/plumbing/audio.ts`](../../src/plumbing/audio.ts), [`transcriber.ts`](../../src/infrastructure/audio/transcriber.ts), [`nativeCapture.ts`](../../src/infrastructure/audio/nativeCapture.ts), [`useSpeechToText.ts`](../../webview-ui/src/components/chat/useSpeechToText.ts) | Adaptive 3-tier STT, Groq/OpenAI/Gemini/Whisper CLI cascade, `Host Mic` fallback, `inspectPcmWavAudio` silence guard & retry. |
| **KB-11** | [**MEOW-JOY IDE Diagnostics & Agent Skills**](11-meow-joy-ide-diagnostics-and-skills.md) | [`joyDiagnostics.ts`](../../src/ui/vscode/joyDiagnostics.ts), [`commands.ts`](../../src/ui/vscode/commands.ts), [`.agents/skills/`](../../.agents/skills/trust-integrity/SKILL.md) | VS Code Problems diagnostics on save, MEOW-JOY commands, and the 4 canonical agent skills. |

---

## Architectural Invariants

1. **Zero `vscode` Imports Outside UI & Host Adapters**: `src/plumbing/`, `src/domain/`, and `src/core/` contain zero `from "vscode"` imports (enforced by `architectureInvariants.test.ts`).
2. **Contractual Sovereignty (`I<ClassName>`)**: `CORE` and `UI` depend on formal interfaces in `src/domain/interfaces/index.ts`, wired in composition roots (`src/extension.ts`, `src/common.ts`, `src/testing/harness.ts`).
3. **800-Line Tier-1 Module Cap**: Every non-generated source file in `src/` remains strictly under `800` lines (`SPI-203`).
4. **Protobuf-First Dual Bus**: All 13 ProtoBus services (`181` RPCs) and 3 HostBridge services (`17` RPCs) are generated from `proto/` schemas via `scripts/build-proto.mjs`.
