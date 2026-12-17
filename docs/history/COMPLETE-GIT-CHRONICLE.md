<!-- [LAYER: UI] -->
# Complete Git Chronicle: `4505a6c` (`v0.1.0`) → `v0.1.10`

This document is the exhaustive, verified record of every commit in **MEOWACC-VS** from its initial commit through the current `v0.1.10` documentation and knowledgebase pass. All commit SHAs, timestamps, version numbers, file paths, and symbol names are derived directly from `git log` and inspected repository files.

---

## Era 1: Genesis, Parity Foundation & Governance (`v0.1.0`)

### Commit 1 — `4505a6cabfbabe41695547e0c280d6faf6fc252a` (`4505a6c`)
- **Date**: `2026-12-16 14:38:31 -0700` | **Author**: `CardSorting` | **Version**: `0.1.0`
- **Stats**: `555 files changed, 99,972 insertions(+)`
- **Subject**: `feat: MEOWACC-VS parity, zenith chat storage, and Joyzoning 5-zone architecture`
- **What was built**:
  - **5-Zone Joyzoning Architecture**: Established `src/plumbing/`, `src/domain/`, `src/infrastructure/`, `src/core/`, and `src/ui/` + composition roots (`src/extension.ts`, `src/common.ts`, `src/testing/harness.ts`), governed by `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `SOUL.md`, `.joyignore`, and `src/__tests__/architectureInvariants.test.ts`.
  - **Protobuf-First Dual Bus**: Added 14 `proto/dietcode/*.proto` schemas (13 ProtoBus services) and 3 `proto/host/*.proto` schemas (3 HostBridge services) with codegen scripts (`scripts/build-proto.mjs`, `scripts/generate-protobus.mjs`, `scripts/generate-hostbridge.mjs`, `scripts/proto-utils.mjs`).
  - **Zenith Chat Storage**: Implemented `ChatHistoryStore`, `ChatIndexWal`, `ChatShardIo`, `ChatHistoryDoctor`, `CrossProcessLock`, `StorageCoherence`, `FileStorage`, and `StorageContext` under `src/infrastructure/storage/`, verified by `chatHistoryStore.test.ts`, `chatHistoryCoherence.test.ts`, and `storage.test.ts`.
  - **`HEAV3NS-MICRO` Bridge & Security**: Added `Heav3nsRuntimeClient`, `binaryResolver.ts`, `sync-runtime.mjs`, and `src/infrastructure/security.ts`, verified by `runtimeIntegration.test.ts`, `runtimeResilience.test.ts`, and `securityHardening.test.ts`.
  - **Core Orchestration & Telemetry**: Added `Controller` (`src/core/controller/index.ts`), all 13 service handlers, `eventTranslator.ts`, `executionTelemetry.ts`, `executionTelemetryTracker.ts`, `meowaccSession.ts`, and `walkthroughProjection.ts`.
  - **LUMI React Webview**: Shipped the full React + Vite + Tailwind webview (`webview-ui/`) including `ChatView`, `SovereignStudioPanel`, `SovereignOnboardingView`, `SettingsView`, `HistoryPreview`, and `McpConfigurationView`.
- **Owning Docs**: [KB-01](../knowledgebase/01-system-architecture-and-joyzoning.md), [KB-02](../knowledgebase/02-protobus-and-hostbridge-rpc.md), [KB-03](../knowledgebase/03-heav3ns-micro-runtime-bridge.md), [KB-04](../knowledgebase/04-zenith-chat-history-storage.md), [ADR-0001](../adr/ADR-0001-five-zone-joyzoning-and-contractual-sovereignty.md), [ADR-0002](../adr/ADR-0002-protobuf-first-protobus-and-hostbridge-rpc.md), [ADR-0003](../adr/ADR-0003-zenith-crash-safe-chat-history-storage.md).

### Commit 2 — `56d11aa175e8fcdfa7bce2414dd09ef7733f4893` (`56d11aa`)
- **Date**: `2026-12-16 15:33:50 -0700` | **Author**: `CardSorting` | **Version**: `0.1.0`
- **Stats**: `92 files changed, 3,235 insertions(+), 1,410 deletions(-)`
- **Subject**: `feat: add agent skills, trust-integrity framework, and robust storage and UI enhancements`
- **What changed**:
  - Added all 4 canonical MEOW-JOY agent skills (`dogfood-qa`, `trust-integrity`, `visual-docs`, `zenith-long-horizon`) under `.agents/skills/`, trust engagement artifacts under `.agents/trust-integrity-engagement/`, and `.github/workflows/ci.yml`.
  - Expanded `src/domain/interfaces/index.ts` (`+76` lines) to tighten `I<ClassName>` contractual sovereignty across storage, runtime, and host adapters.
  - Extracted `src/core/runtime/walkthroughActivityNormalizer.ts` (`417` lines) from `walkthroughProjection.ts` (`-413` lines) to keep files below the 800-line cap.
  - Extracted `src/infrastructure/storage/chat-wal-codec.ts` (`200` lines) from `chat-index-wal.ts` and `src/ui/client/rpc-client-transport.ts` (`110` lines) from `rpc-client-base.ts`.
  - Added `src/plumbing/clone.ts`, `webview-ui/src/components/chat/useChatTextAreaKeyDown.ts`, and `webview-ui/src/components/onboarding/OnboardingStepWelcomeAndPosture.tsx`.

---

## Era 2: Build Hygiene & Core/UI Modularity (`v0.1.2`–`v0.1.3`)

### Commit 3 — `7852f606d6fc1a7b1a8fe556b06a1e2ed591d84d` (`7852f60`)
- **Date**: `2026-12-16 16:09:24 -0700` | **Author**: `CardSorting` | **Version**: `0.1.2`
- **Stats**: `267 files changed, 18,295 insertions(+), 227 deletions(-)`
- **Subject**: `refactor: add compiled JavaScript outputs and source maps for core modules and tests`
- **What changed**:
  - Extracted `src/core/controller/rpcHelpers.ts` (`59` lines) to deduplicate controller RPC response patterns, `webview-ui/src/components/mcp/chat-display/utils/withUrlPreviewBoundary.tsx`, and `webview-ui/src/context/useRequiredContext.ts`.
  - Updated `esbuild.mjs`, `tsconfig.json`, `vitest.config.ts`, and `webview-ui/tailwind.config.mjs`.
  - *Incident note*: Accidentally committed compiled `.js` and `.js.map` outputs alongside `.ts` sources in `src/`; immediately remediated in Commit 4 (`bc28009`). See [PM-001](../post-mortems/PM-001-accidental-compiled-js-outputs-in-src.md).

### Commit 4 — `bc28009504cbc6a2389107c62752109c08c84cc3` (`bc28009`)
- **Date**: `2026-12-16 16:51:54 -0700` | **Author**: `CardSorting` | **Version**: `0.1.3`
- **Stats**: `260 files changed, 1,932 insertions(+), 18,397 deletions(-)`
- **Subject**: `refactor: remove legacy source files and test suites`
- **What changed**:
  - Purged all accidentally committed `.js` and `.js.map` build artifacts from `src/`.
  - Introduced `webview-ui/src/components/chat/chat-view/components/layout/LiveLoopBanner.tsx` (`297` lines) + `LiveLoopBanner.test.tsx` (`81` lines).
  - Significantly expanded `StreamingDiffCard.tsx`, `DiffEditRow.tsx`, `ThinkingRow.tsx`, and `streamingDiff.ts` (`+505` lines) for rich streaming diff rendering.

### Commit 5 — `4a452bd4d0d1ffffb042b50c54d53a82bd827ed9` (`4a452bd`)
- **Date**: `2026-12-16 17:06:44 -0700` | **Author**: `CardSorting` | **Version**: `0.1.3`
- **Stats**: `23 files changed, 937 insertions(+), 400 deletions(-)`
- **Subject**: `refactor: support batching multiple runtime activity updates and refactor string-arg handlers`
- **What changed**:
  - Added batched runtime activity updates in `runtimeEventHandler.ts` and `runtime/helpers.ts` + `runtime/extended.ts`, verified by `src/core/__tests__/runtimeEventHandler.test.ts` (`125` lines).
  - Added `webview-ui/src/utils/intraLineDiff.ts` (`255` lines) for token-level intra-line diff highlighting and refactored `streamingDiff.ts`.
  - Updated `CommandOutputRow.tsx`, `QuotedMessagePreview.tsx`, `StreamingDiffCard.tsx`, `TypewriterText.tsx`, and `motion.ts`.

---

## Era 3: Streaming Diffs, Path Navigation & Licensing (`v0.1.4`–`v0.1.5`)

### Commit 6 — `48d9250f32ae20c1ef004a3772f692e2a133f40c` (`48d9250`)
- **Date**: `2026-12-16 17:33:24 -0700` | **Author**: `CardSorting` | **Version**: `0.1.4`
- **Stats**: `17 files changed, 614 insertions(+), 185 deletions(-)`
- **Subject**: `feat: add file path line number support and include license in package`
- **What changed**:
  - Added Apache-2.0 [`LICENSE`](../../LICENSE) (`101` lines) and included `!LICENSE` in `.vscodeignore`.
  - Added `src/plumbing/pathLine.ts` (`14` lines) and updated `openFile.ts` (`hostbridge/window/`) and `file/index.ts` to support `path:line` navigation from `MarkdownBlock.tsx`, `StreamingDiffCard.tsx`, and `LiveLoopBanner.tsx`.

### Commit 7 — `72667e9a5b701fcd08de1c50c3dca43871aad681` (`72667e9`)
- **Date**: `2026-12-16 17:36:55 -0700` | **Author**: `CardSorting` | **Version**: `0.1.4`
- **Stats**: `9 files changed, 584 insertions(+), 267 deletions(-)`
- **Subject**: `refactor: extract streaming diff rows and add hunk folding and multi-file pill stats`
- **What changed**:
  - Extracted `webview-ui/src/components/chat/StreamingDiffRows.tsx` from `StreamingDiffCard.tsx`, adding hunk folding and multi-file pill statistics across `MessagesArea.tsx`, `MessageRenderer.tsx`, and `ToolGroupRenderer.tsx`.

### Commit 8 — `a6eed30f425ed751a8311f9c5252cfe87dbbfd3a` (`a6eed30`)
- **Date**: `2026-12-16 17:48:25 -0700` | **Author**: `CardSorting` | **Version**: `0.1.5`
- **Stats**: `17 files changed, 278 insertions(+), 48 deletions(-)`
- **Subject**: `refactor: add boolean runtime handler helpers and enhance streaming UI indicators in webview`
- **What changed**:
  - Added boolean runtime handler helpers in `src/core/controller/runtime/{helpers,extended,index}.ts` and enhanced streaming UI indicators across `ChatRow.tsx`, `ThinkingRow.tsx`, `UserMessage.tsx`, `LiveLoopBanner.tsx`, `index.css`, and `theme.css`.

### Commit 9 — `2b82917c1c7fd836fae32ebda8621c2e99041f75` (`2b82917`)
- **Date**: `2026-12-16 17:52:03 -0700` | **Author**: `CardSorting` | **Version**: `0.1.5`
- **Stats**: `8 files changed, 369 insertions(+), 45 deletions(-)`
- **Subject**: `refactor: enhance streaming diff card with cadence bars and live animations`
- **What changed**:
  - Added cadence bars and live CSS animations to `StreamingDiffCard.tsx`, `StreamingDiffRows.tsx`, `DiffEditRow.tsx`, and `LiveLoopBanner.tsx`.

---

## Era 4: Buffered Diff Playback Engine (`v0.1.6`–`v0.1.7`)

### Commit 10 — `bb88e35b6c0f9926e772aaf6bbcfc2c6ee56bddf` (`bb88e35`)
- **Date**: `2026-12-16 18:03:39 -0700` | **Author**: `CardSorting` | **Version**: `0.1.6`
- **Stats**: `9 files changed, 738 insertions(+), 139 deletions(-)`
- **Subject**: `feat: add buffered diff playback and streaming animations for edit rows`
- **What changed**:
  - Introduced `webview-ui/src/components/chat/useBufferedDiffPlayback.ts` and wired buffered line/token reveal into `StreamingDiffCard.tsx`, `DiffEditRow.tsx`, and `ChatRowToolView.tsx`.

### Commit 11 — `2fefb8f68dbd7b99009a7770b3a8ffa92bb23d41` (`2fefb8f`)
- **Date**: `2026-12-16 18:05:31 -0700` | **Author**: `CardSorting` | **Version**: `0.1.6`
- **Stats**: `1 file changed, 6 insertions(+), 4 deletions(-)`
- **Subject**: `fix: prevent premature diff reveal completion when awaiting buffer activation in useBufferedDiffPlayback`
- **What changed**:
  - Fixed a race condition in `useBufferedDiffPlayback.ts` where diff reveal could mark complete while awaiting buffer activation. See [PM-002](../post-mortems/PM-002-premature-diff-reveal-completion-in-buffered-playback.md).

### Commit 12 — `33a45d33bef5f12439e38b56447a50d988398caa` (`33a45d3`)
- **Date**: `2026-12-16 18:18:33 -0700` | **Author**: `CardSorting` | **Version**: `0.1.7`
- **Stats**: `16 files changed, 1,413 insertions(+), 328 deletions(-)`
- **Subject**: `feat: add buffered diff playback queue and streaming diff header components`
- **What changed**:
  - Added `webview-ui/src/utils/diffPlaybackQueue.ts` (`210` lines), `webview-ui/src/utils/diffIntentSummary.ts` (`127` lines), `webview-ui/src/components/chat/StreamingDiffHeader.tsx` (`328` lines), and `diffPlaybackQueue.test.ts` (`72` lines).
  - Updated `eventTranslator.ts` and `runtimeEventHandler.test.ts`. See [ADR-0005](../adr/ADR-0005-buffered-diff-playback-queue-and-streaming-reveal.md) and [KB-08](../knowledgebase/08-lumi-webview-and-streaming-diff-engine.md).

---

## Era 5: Shell Integration & Task Cancellation Lifecycle (`v0.1.8`)

### Commit 13 — `6906871bd7a2d48c56453f6bdf83b4` (`6906871`)
- **Date**: `2026-12-16 18:41:08 -0700` | **Author**: `CardSorting` | **Version**: `0.1.8`
- **Stats**: `21 files changed, 989 insertions(+), 48 deletions(-)`
- **Subject**: `refactor: enhance event translator, command execution handling, and shell integration`
- **What changed**:
  - Added `src/plumbing/shell.ts` (`350` lines) + `src/plumbing/__tests__/shell.test.ts` (`115` lines) and `webview-ui/src/utils/terminalOutput.ts` (`50` lines).
  - Enhanced `eventTranslator.ts` (`+90` lines), `runtimeEventHandler.ts`, `taskLifecycle.ts`, `state/index.ts`, `Heav3nsRuntimeClient.ts`, and `CommandOutputRow.tsx`.

### Commit 14 — `f17e14031096e94cf1ddd1631d841f584a71bb9e` (`f17e140`)
- **Date**: `2026-12-16 18:44:14 -0700` | **Author**: `CardSorting` | **Version**: `0.1.8`
- **Stats**: `11 files changed, 214 insertions(+), 40 deletions(-)`
- **Subject**: `refactor: add task cancellation lifecycle handling and cross-platform path comparisons`
- **What changed**:
  - Added explicit task cancellation lifecycle handling in `taskLifecycle.ts` (`+54` lines), `providerMapping.ts`, `controller/index.ts`, and `extension.ts`.
  - Added cross-platform path comparison helpers in `src/plumbing/shell.ts` (`+36` lines) + `shell.test.ts` (`+22` lines). See [KB-09](../knowledgebase/09-shell-command-execution-and-worktrees.md) and [ADR-0008](../adr/ADR-0008-cross-platform-shell-integration-and-cancellation-lifecycle.md).

---

## Era 6: Adaptive Speech-to-Text & Native Voice Capture (`v0.1.9`)

### Commit 15 — `478d73c8a491daa06399eed1ae57e6b8fac66bd5` (`478d73c`)
- **Date**: `2026-12-16 19:17:07 -0700` | **Author**: `CardSorting` | **Version**: `0.1.9`
- **Stats**: `17 files changed, 2,177 insertions(+), 2 deletions(-)`
- **Subject**: `feat: add audio transcription feature with multi-provider support and UI integration`
- **What changed**:
  - Added `transcribeAudio` RPC to `proto/dietcode/runtime.proto`, `IAudioTranscriber` to `src/domain/interfaces/index.ts`, `src/plumbing/audio.ts` (`170` lines), `src/infrastructure/audio/transcriber.ts` (`366` lines; Groq → OpenAI → Gemini → local Whisper CLI), and `src/core/controller/runtime/transcribeAudio.ts` (`70` lines).
  - Added webview voice stack: `useSpeechToText.ts` (`576` lines), `VoiceInputBar.tsx` (`237` lines), `speechToText.ts` (`190` lines), `ChatTextArea.tsx` (`Alt+Shift+V` / `Esc`), and Vitest suites (`transcribeAudio.test.ts`, `audio.test.ts`, `VoiceInputBar.test.tsx`, `speechToText.test.ts`).

### Commit 16 — `6a1fd6aa6b9525e8211065532dd9ba5e07aa7123` (`6a1fd6a`)
- **Date**: `2026-12-16 19:21:13 -0700` | **Author**: `CardSorting` | **Version**: `0.1.9`
- **Stats**: `17 files changed, 898 insertions(+), 57 deletions(-)`
- **Subject**: `feat: implement native voice capture infrastructure and control runtime rpc`
- **What changed**:
  - Added `controlVoiceCapture` RPC to `proto/dietcode/runtime.proto`, `INativeVoiceCapture` to `src/domain/interfaces/index.ts`, `src/infrastructure/audio/nativeCapture.ts` (`256` lines), `probe.ts` (`35` lines), and `src/core/controller/runtime/controlVoiceCapture.ts` (`94` lines).
  - Wired automatic `Host Mic` fallback in `useSpeechToText.ts` and `VoiceInputBar.tsx` when VS Code's Electron webview blocks `getUserMedia`.

### Commit 17 — `6a8c769423f82b39150a9295dcc40ab321ffb3f6` (`6a8c769`)
- **Date**: `2026-12-16 19:30:23 -0700` | **Author**: `CardSorting` | **Version**: `0.1.9`
- **Stats**: `8 files changed, 758 insertions(+), 117 deletions(-)`
- **Subject**: `feat: add silence detection and retry support for host voice capture`
- **What changed**:
  - Added `inspectPcmWavAudio` pre-Whisper silence-hallucination guard, dynamic `avfoundation`/`dshow` OS device discovery (`parseAvfoundationAudioDevice`, `parseDshowAudioDevice`), `captureEpoch` cancellation guard, and zero-loss `Retry` buffer across `audio.ts`, `nativeCapture.ts`, `controlVoiceCapture.ts`, `useSpeechToText.ts`, and `VoiceInputBar.test.tsx`. See [KB-10](../knowledgebase/10-speech-to-text-and-native-voice-capture.md), [ADR-0007](../adr/ADR-0007-adaptive-speech-to-text-and-native-voice-capture.md), and [PM-003](../post-mortems/PM-003-host-voice-capture-device-resolution-and-whisper-silence-hallucinations.md).

---

## Era 7: GALXAI Documentation & Knowledgebase Pass (`v0.1.10`)

### Working Tree (`v0.1.10`, Unreleased)
- **Version**: `0.1.10` (`package.json` bumped from `0.1.9` to `0.1.10`)
- **What changed**:
  - Added `docs/speech-to-text/{README,PROVIDER-ROUTING-AND-FALLBACK,HOST-CAPTURE-AND-HARDENING}.md` and remediated all `file:///` links to repository-relative paths.
  - Implemented the complete GALXAI-style documentation suite: root governance (`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `CHANGELOG.md`, `ROADMAP.md`), `docs/` portal/constitution/maps/guides, `docs/history/`, `docs/knowledgebase/` (`KB-01`–`KB-11`), `docs/adr/` (`ADR-0001`–`0008`), `docs/playbooks/` (`PB-001`–`006`), `docs/post-mortems/` (`PM-001`–`004`), `docs/wiki/`, `docs/roadmap/`, `docs/changelog/`, `scripts/docs-check.mjs`, `scripts/docs-roll.mjs`, and `docs/visuals/` (`v1.0.0` SVG plates).
