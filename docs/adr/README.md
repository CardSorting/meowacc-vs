<!-- [LAYER: UI] -->
# Architecture Decision Records (ADRs)

This directory contains the **Architecture Decision Records (ADRs)** for **MEOWACC-VS**.

---

## Decision Log

| ADR | Title | Status | Primary Modules |
| :--- | :--- | :---: | :--- |
| [**ADR-0001**](ADR-0001-five-zone-joyzoning-and-contractual-sovereignty.md) | 5-Zone Joyzoning & Contractual Sovereignty (`I<ClassName>`) | **Accepted** | [`src/domain/interfaces/index.ts`](../../src/domain/interfaces/index.ts), [`architectureInvariants.test.ts`](../../src/__tests__/architectureInvariants.test.ts) |
| [**ADR-0002**](ADR-0002-protobuf-first-protobus-and-hostbridge-rpc.md) | Protobuf-First Dual-Bus RPC (`ProtoBus` & `HostBridge`) | **Accepted** | [`proto/`](../../proto/dietcode/runtime.proto), [`src/core/rpc/handler.ts`](../../src/core/rpc/handler.ts) |
| [**ADR-0003**](ADR-0003-zenith-crash-safe-chat-history-storage.md) | Zenith Crash-Safe WAL + Sharded Chat History Storage | **Accepted** | [`chat-history-store.ts`](../../src/infrastructure/storage/chat-history-store.ts), [`chat-wal-codec.ts`](../../src/infrastructure/storage/chat-wal-codec.ts) |
| [**ADR-0004**](ADR-0004-heav3ns-micro-stdio-bridge-and-supply-chain-trust.md) | `HEAV3NS-MICRO` Stdio Bridge & Supply-Chain Trust Gate | **Accepted** | [`Heav3nsRuntimeClient.ts`](../../src/infrastructure/runtime/Heav3nsRuntimeClient.ts), [`binaryResolver.ts`](../../src/infrastructure/runtime/binaryResolver.ts) |
| [**ADR-0005**](ADR-0005-buffered-diff-playback-queue-and-streaming-reveal.md) | Buffered Diff Playback Queue & Streaming Edit Reveal | **Accepted** | [`useBufferedDiffPlayback.ts`](../../webview-ui/src/components/chat/useBufferedDiffPlayback.ts), [`diffPlaybackQueue.ts`](../../webview-ui/src/utils/diffPlaybackQueue.ts) |
| [**ADR-0006**](ADR-0006-decomposed-execution-telemetry-and-walkthrough-normalization.md) | Decomposed Execution Telemetry & Walkthrough Normalization | **Accepted** | [`executionTelemetry.ts`](../../src/core/runtime/executionTelemetry.ts), [`walkthroughActivityNormalizer.ts`](../../src/core/runtime/walkthroughActivityNormalizer.ts) |
| [**ADR-0007**](ADR-0007-adaptive-speech-to-text-and-native-voice-capture.md) | Adaptive 3-Tier Speech-to-Text & Native Host Voice Capture | **Accepted** | [`transcriber.ts`](../../src/infrastructure/audio/transcriber.ts), [`nativeCapture.ts`](../../src/infrastructure/audio/nativeCapture.ts) |
| [**ADR-0008**](ADR-0008-cross-platform-shell-integration-and-cancellation-lifecycle.md) | Cross-Platform Shell Integration & Task Cancellation Lifecycle | **Accepted** | [`src/plumbing/shell.ts`](../../src/plumbing/shell.ts), [`src/core/controller/taskLifecycle.ts`](../../src/core/controller/taskLifecycle.ts) |

## Template

- [ADR template](0000-adr-template.md) — status, context, decision, consequences, and verification.
