<!-- [LAYER: UI] -->
# Code-to-Documentation Map

Use this map when changing implementation, configuration, behavior, or operational procedures. Update the linked reference pages, indexes, and [`docs/changelog/unreleased.md`](changelog/unreleased.md) in the same change.

---

## 1. Plumbing, Domain & Security

| Change surface | Primary documentation to review |
|---|---|
| `src/plumbing/{errors,clone,getNonce,lru-cache,pathLine,protobus,registry,rpc-request-registry}.ts` | [KB-01: System Architecture](knowledgebase/01-system-architecture-and-joyzoning.md), [Constitution](CONSTITUTION.md), [Project Map](PROJECT_MAP.md) |
| `src/plumbing/audio.ts`, `src/plumbing/__tests__/audio.test.ts` | [KB-10: Speech-to-Text & Native Voice Capture](knowledgebase/10-speech-to-text-and-native-voice-capture.md), [Host Capture & Hardening](speech-to-text/HOST-CAPTURE-AND-HARDENING.md), [Provider Routing](speech-to-text/PROVIDER-ROUTING-AND-FALLBACK.md) |
| `src/plumbing/shell.ts`, `src/plumbing/__tests__/shell.test.ts` | [KB-09: Shell Execution & Worktrees](knowledgebase/09-shell-command-execution-and-worktrees.md), [ADR-0008](adr/ADR-0008-cross-platform-shell-integration-and-cancellation-lifecycle.md) |
| `src/domain/interfaces/index.ts`, `src/domain/{messages,messages-dietcode,host-provider-types,rpc-types,runtime-types}.ts` | [KB-01](knowledgebase/01-system-architecture-and-joyzoning.md), [KB-02](knowledgebase/02-protobus-and-hostbridge-rpc.md), [ADR-0001](adr/ADR-0001-five-zone-joyzoning-and-contractual-sovereignty.md), [Constitution](CONSTITUTION.md) |
| `src/infrastructure/security.ts`, `src/__tests__/securityHardening.test.ts` | [KB-06: Security & Trust Boundary](knowledgebase/06-security-isolation-and-trust-boundary.md), [Security Best Practices](SECURITY_BEST_PRACTICES.md), [PB-006](playbooks/PB-006-security-boundary-and-secret-hygiene-response.md), [`SECURITY.md`](../SECURITY.md) |

---

## 2. Protobuf, RPC, Runtime & Storage Infrastructure

| Change surface | Primary documentation to review |
|---|---|
| `proto/{dietcode,host}/*.proto`, `scripts/{build-proto,generate-protobus,generate-hostbridge,proto-utils}.mjs`, `src/core/rpc/**` | [KB-02: ProtoBus & HostBridge RPC](knowledgebase/02-protobus-and-hostbridge-rpc.md), [ADR-0002](adr/ADR-0002-protobuf-first-protobus-and-hostbridge-rpc.md), [PB-003](playbooks/PB-003-protobuf-schema-drift-and-codegen-recovery.md) |
| `src/infrastructure/runtime/{Heav3nsRuntimeClient,binaryResolver}.ts`, `scripts/sync-runtime.mjs`, `src/__tests__/runtime*.test.ts` | [KB-03: `HEAV3NS-MICRO` Runtime Bridge](knowledgebase/03-heav3ns-micro-runtime-bridge.md), [ADR-0004](adr/ADR-0004-heav3ns-micro-stdio-bridge-and-supply-chain-trust.md), [PB-001](playbooks/PB-001-runtime-crash-loops-and-binary-resolution.md), [PM-004](post-mortems/PM-004-fault-injection-wal-bitrot-and-runtime-crash-loops.md) |
| `src/infrastructure/storage/**`, `src/core/controller/taskHistory.ts`, `src/core/__tests__/taskHistoryMigration.test.ts` | [KB-04: Zenith Chat History Storage](knowledgebase/04-zenith-chat-history-storage.md), [ADR-0003](adr/ADR-0003-zenith-crash-safe-chat-history-storage.md), [PB-002](playbooks/PB-002-chat-history-wal-corruption-and-lock-recovery.md), [PM-004](post-mortems/PM-004-fault-injection-wal-bitrot-and-runtime-crash-loops.md) |
| `src/infrastructure/audio/**`, `src/core/controller/runtime/{transcribeAudio,controlVoiceCapture}.ts` | [KB-10: Speech-to-Text](knowledgebase/10-speech-to-text-and-native-voice-capture.md), [Speech-to-Text Docs](speech-to-text/README.md), [ADR-0007](adr/ADR-0007-adaptive-speech-to-text-and-native-voice-capture.md), [PB-005](playbooks/PB-005-voice-capture-silence-guards-and-stt-failover.md), [PM-003](post-mortems/PM-003-host-voice-capture-device-resolution-and-whisper-silence-hallucinations.md) |
| `src/infrastructure/hosts/**` (`host-provider.ts`, `vscode/diffProvider.ts`, `vscode/hostbridge/**`) | [KB-02](knowledgebase/02-protobus-and-hostbridge-rpc.md), [KB-09](knowledgebase/09-shell-command-execution-and-worktrees.md) |

---

## 3. Core Orchestration, Telemetry & VS Code UI

| Change surface | Primary documentation to review |
|---|---|
| `src/core/controller/**` (`index.ts`, `taskLifecycle.ts`, `providerMapping.ts`, `runtimeSync.ts`, `meowaccSync.ts`, `runtimeEventHandler.ts`, `runtime/**`) | [KB-05: Controller, Task Lifecycle & Providers](knowledgebase/05-controller-task-lifecycle-and-providers.md), [KB-09](knowledgebase/09-shell-command-execution-and-worktrees.md), [ADR-0008](adr/ADR-0008-cross-platform-shell-integration-and-cancellation-lifecycle.md) |
| `src/core/runtime/{eventTranslator,executionTelemetry,executionTelemetryTracker,meowaccSession,walkthroughProjection,walkthroughActivityNormalizer}.ts` | [KB-07: Execution Telemetry, Walkthrough & Studio](knowledgebase/07-execution-telemetry-walkthrough-and-studio.md), [ADR-0006](adr/ADR-0006-decomposed-execution-telemetry-and-walkthrough-normalization.md) |
| `src/ui/vscode/{VscodeWebviewProvider,commands,joyDiagnostics}.ts`, `src/ui/client/**`, `src/extension.ts`, `src/common.ts` | [KB-01](knowledgebase/01-system-architecture-and-joyzoning.md), [KB-11: MEOW-JOY IDE Diagnostics & Skills](knowledgebase/11-meow-joy-ide-diagnostics-and-skills.md), [PB-004](playbooks/PB-004-joyzoning-audit-and-module-decomposition.md) |

---

## 4. LUMI Webview, Tooling, Governance & Tests

| Change surface | Primary documentation to review |
|---|---|
| `webview-ui/src/components/chat/{StreamingDiffCard,StreamingDiffHeader,StreamingDiffRows,DiffEditRow,useBufferedDiffPlayback,LiveLoopBanner,ThinkingRow,CommandOutputRow}.*`, `webview-ui/src/utils/{streamingDiff,diffPlaybackQueue,diffIntentSummary,intraLineDiff,terminalOutput}.ts` | [KB-08: LUMI Webview & Streaming Diff Engine](knowledgebase/08-lumi-webview-and-streaming-diff-engine.md), [ADR-0005](adr/ADR-0005-buffered-diff-playback-queue-and-streaming-reveal.md), [PM-002](post-mortems/PM-002-premature-diff-reveal-completion-in-buffered-playback.md), [LUMI UX](../webview-ui/docs/LUMI_UX.md) |
| `webview-ui/src/components/chat/{VoiceInputBar,useSpeechToText,ChatTextArea}.*`, `webview-ui/src/utils/speechToText.ts` | [KB-10](knowledgebase/10-speech-to-text-and-native-voice-capture.md), [Speech-to-Text Docs](speech-to-text/README.md), [PM-003](post-mortems/PM-003-host-voice-capture-device-resolution-and-whisper-silence-hallucinations.md) |
| `webview-ui/src/components/{sovereign,onboarding,settings}/**` | [KB-07](knowledgebase/07-execution-telemetry-walkthrough-and-studio.md), [Settings README](../webview-ui/src/components/settings/README.md), [LUMI UX](../webview-ui/docs/LUMI_UX.md) |
| `scripts/{docs-check,docs-roll}.mjs`, `package.json`, `.github/workflows/ci.yml`, `stability.config.json` | [Documentation Guide](DOCS_GUIDE.md), [Codebase Standards](CODEBASE_STANDARDS.md), [CI Integration](CI_INTEGRATION.md), [Maintainer Guide](MAINTAINER.md) |
| `src/__tests__/architectureInvariants.test.ts`, `.agents/skills/**` | [KB-11](knowledgebase/11-meow-joy-ide-diagnostics-and-skills.md), [Constitution](CONSTITUTION.md), [PB-004](playbooks/PB-004-joyzoning-audit-and-module-decomposition.md) |

Update this map when adding or moving a module or when a documentation owner changes.
