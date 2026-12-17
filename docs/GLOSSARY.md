<!-- [LAYER: UI] -->
# Glossary

| Term | Meaning |
|---|---|
| **5-Zone Joyzoning** | Architectural convention partitioning source files into `PLUMBING`, `DOMAIN`, `INFRASTRUCTURE`, `CORE`, and `UI`, tagged via `[LAYER: <ZONE>]` and verified by `architectureInvariants.test.ts` and `meow-joy`. |
| **`I<ClassName>` Contract** | Formal TypeScript interface in [`src/domain/interfaces/index.ts`](../src/domain/interfaces/index.ts) decoupling `CORE` and `UI` from concrete `INFRASTRUCTURE` adapters (`SPI-107`). |
| **ProtoBus** | Typed RPC bus between the LUMI Webview and Extension Host covering 13 `dietcode.*` services (`181` RPCs) defined in `proto/dietcode/*.proto`. |
| **HostBridge** | Typed RPC abstraction between `CORE` and VS Code host APIs (`EnvService`, `WindowService`, `WorkspaceService`, `17` RPCs) defined in `proto/host/*.proto`. |
| **`HEAV3NS-MICRO`** | External Rust agent runtime spawned via `bin/heav3ns-micro --stdio` and managed by `Heav3nsRuntimeClient`. |
| **LUMI** | User-facing persona and React sidebar webview (`webview-ui/`) featuring calm-comfort session signals, streaming diffs, Sovereign Studio, and Voice Input. |
| **Sovereign Studio** | 11-tab diagnostic and control panel in LUMI (`Overview`, `Walkthrough`, `Telemetry`, `MEOW-JOY`, `Automation`, `REWIND`, `Memory`, `Swarm`, `Project`, `Git`, `Side Query`). |
| **Zenith Chat Storage** | Crash-safe persistence engine (`ChatHistoryStore`) combining per-task JSON shards, CRC32-framed WAL (`chat-wal-codec.ts`), `.baklink` atomic writes, `CrossProcessLock`, and `StorageCoherence`. |
| **Buffered Diff Playback** | Queue-coordinated streaming edit reveal (`useBufferedDiffPlayback` + `diffPlaybackQueue`) preventing flicker and premature reveal completion. |
| **REWIND** | 3-mode checkpoint restore system (`task`, `workspace`, `taskAndWorkspace`) paired with `meowacc-diff:` virtual diff documents. |
| **Host Mic Fallback** | Automatic fallback from webview `getUserMedia` to OS-native microphone recording (`NativeVoiceCapture` via `controlVoiceCapture` RPC) when Electron blocks webview audio. |
| **Silence-Hallucination Guard** | Pre-transcription RMS/peak check (`inspectPcmWavAudio` on host PCM WAVs; `peakAudioLevel === 0` in browser) preventing Whisper from hallucinating text on silent audio. |
| **Execution Posture** | 5-stop runtime safety dial (`Ask`, `Accept Edits`, `Plan`, `Auto-Review`, `Full Access`) displayed in the VS Code Status Bar. |
| **Autorolling Docs** | Automated synchronization of `ROADMAP.md` and `CHANGELOG.md` from modular slices in `docs/roadmap/` and `docs/changelog/` via `scripts/docs-roll.mjs`. |

For state machines and RPC details, see [KB-02](knowledgebase/02-protobus-and-hostbridge-rpc.md) and [KB-04](knowledgebase/04-zenith-chat-history-storage.md).
