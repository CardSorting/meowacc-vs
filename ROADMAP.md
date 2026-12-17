<!-- [LAYER: UI] -->
# MEOWACC-VS Roadmap

> This root entrypoint is **autorolled** from [`docs/roadmap/`](docs/roadmap/README.md) via `npm run docs:roll` (`scripts/docs-roll.mjs`). Do not edit inside `AUTOROLL` markers manually; mark completed items `- **Status:** Completed` in `docs/roadmap/` and run `npm run docs:roll`.

## 1. Project Center of Gravity

- **Core purpose:** VS Code extension uniting typed ProtoBus & HostBridge RPCs (`198` RPCs), the LUMI React sidebar, and the `HEAV3NS-MICRO` Rust runtime with crash-safe Zenith chat persistence and adaptive voice input.
- **Canonical architecture:** Five Joyzoning layers (`PLUMBING`, `DOMAIN`, `INFRASTRUCTURE`, `CORE`, `UI`) governed by `stability.config.json`, `src/__tests__/architectureInvariants.test.ts`, and the [Constitution](docs/CONSTITUTION.md).
- **Current verification baseline:** `npm test` (`23` files, `131` tests), `npm run test:webview` (`35` files, `260` tests), `npm run docs:check`, and `meow-joy doctor .`.

<!-- AUTOROLL:START -->
## Horizon Index (`docs/roadmap/` · Synced 2026-12-17)

| Horizon | Focus | Items | Source |
|---|---|---:|---|
| **Now** | Immediate active engineering & verification priorities | 3 | [`docs/roadmap/now.md`](docs/roadmap/now.md) |
| **Next** | Upcoming queued work ready for promotion | 3 | [`docs/roadmap/next.md`](docs/roadmap/next.md) |
| **Later** | Longer-term architecture & scale investments | 2 | [`docs/roadmap/later.md`](docs/roadmap/later.md) |
| **Discovery** | Open technical investigations & questions | 2 | [`docs/roadmap/discovery.md`](docs/roadmap/discovery.md) |
| **Decision Log** | Durable architectural & governance decisions | 2 | [`docs/roadmap/decision-log.md`](docs/roadmap/decision-log.md) |
| **Completed Archive** | Rolled & completed milestones | 6 | [`docs/roadmap/archive.md`](docs/roadmap/archive.md) |

## Now

- **GALXAI-Style Documentation, Git Chronicle & Visual Grounding (`v0.1.10`)** *(Active)*: Maintain 100% relative-link hygiene, layer header compliance, autorolling roadmap/changelog sync, and versioned `docs/visuals/` plates via `npm run docs:check`.
- **Complexity Hotspot & Large Module Decomposition (`SPI-303`)** *(Active)*: Refactor high-cognitive-complexity modules (`src/core/controller/index.ts`, `src/infrastructure/storage/chat-history-store.ts`, `webview-ui/src/components/chat/ChatRow.tsx`) while preserving the `< 800`-line Tier-1 cap.
- **VSIX Packaging & CI Gate Integration** *(Active)*: Integrate `npm run docs:check` and `npm run docs:roll:check` into [`.github/workflows/ci.yml`](.github/workflows/ci.yml) alongside `npm run build:all`, `npm test`, and `npm run test:webview`.

## Next

- **ProtoBus & HostBridge Streaming Telemetry Diagnostics** *(Ready)*: Surface live `ChatHistoryStore` compaction/cache hit metrics and `Heav3nsRuntimeClient` restart telemetry in `SovereignTelemetryTab`.
- **Cross-Platform Voice Capture Integration Matrix** *(Ready)*: Expand automated fixture coverage for Windows `dshow`, macOS `avfoundation`, and Linux `pw-record`/`parecord` audio device probing.
- **Zero-Drift Runtime Binary Provenance** *(Planned)*: Add SHA-256 manifest verification in [`scripts/sync-runtime.mjs`](scripts/sync-runtime.mjs) and [`binaryResolver.ts`](src/infrastructure/runtime/binaryResolver.ts) for bundled `bin/heav3ns-micro` binaries.

## Later & Discovery

- **Later — Multi-Workspace Shared WAL Coordinator:** Evaluate cross-window lock contention and shared-object deduplication when multiple VS Code windows open the same workspace.
- **Later — Webview Code-Splitting & Bundle Budget Gate:** Enforce chunk size budgets on `webview-ui/build` assets during `npm run build:webview`.
- **Discovery — Streaming Diff Playback Latency Under 1,000+ Line Edits:** Measure `useBufferedDiffPlayback` and `intraLineDiff` frame budgets on large multi-hunk diffs.
- **Discovery — Offline Local Whisper Model Auto-Discovery:** Investigate standard XDG/macOS/Windows paths for `whisper-cli` GGML model discovery without manual configuration.

## Recent Decisions

- **2026-12-16 — GALXAI Documentation Architecture & Autorolling Governance** — Adopt Diátaxis-separated documentation (`knowledgebase/`, `adr/`, `playbooks/`, `post-mortems/`, `wiki/`, `history/`, `roadmap/`, `changelog/`) with automated `docs:check` and `docs:roll` gates.
- **2026-12-16 — Adaptive 3-Tier Speech-to-Text with Silence Guard** — Fall back from webview `getUserMedia` to OS `Host Mic` capture (`controlVoiceCapture`) and reject digital silence (`inspectPcmWavAudio`) before invoking cloud/local Whisper models.
<!-- AUTOROLL:END -->

## Verification & Governance

- Extension & webview tests: `npm test && npm run test:webview`
- Documentation & autoroll gates: `npm run docs:check && npm run docs:roll:check`
- MEOW-JOY workspace audit: `/Users/bozoegg/Desktop/MEOW-JOY/target/release/meow-joy doctor .`
