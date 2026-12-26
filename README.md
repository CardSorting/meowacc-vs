<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
# MEOWACC-VS: Sovereign VS Code Agentic IDE Extension

<div align="center">

```text
███╗   ███╗███████╗ ██████╗ ██╗    ██╗ █████╗  ██████╗ ██████╗      ██╗   ██╗███████╗
████╗ ████║██╔════╝██╔═══██╗██║    ██║██╔══██╗██╔════╝██╔════╝      ██║   ██║██╔════╝
██╔████╔██║█████╗  ██║   ██║██║ █╗ ██║███████║██║     ██║     █████╗██║   ██║███████╗
██║╚██╔╝██║██╔══╝  ██║   ██║██║███╗██║██╔══██║██║     ██║     ╚════╝╚██╗ ██╔╝╚════██║
██║ ╚═╝ ██║███████╗╚██████╔╝╚███╔███╔╝██║  ██║╚██████╗╚██████╗       ╚████╔╝ ███████║
╚═╝     ╚═╝╚══════╝ ╚═════╝  ╚══╝╚══╝ ╚═╝  ╚═╝ ╚═════╝ ╚═════╝        ╚═══╝  ╚══════╝
```

### ProtoBus & HostBridge RPC • LUMI Sidebar Webview • HEAV3NS-MICRO Rust Runtime

[![VS Code](https://img.shields.io/badge/VS_Code-1.95%2B-007ACC.svg?style=flat-square&logo=visualstudiocode)](https://code.visualstudio.com)
[![MEOW/ACC](https://img.shields.io/badge/MEOW%2FACC-MA--002_Classic-2849bc.svg?style=flat-square)](https://meowacc.com)
[![Native Mac](https://img.shields.io/badge/Upgrade-MEOWACC_Native_%248%2Fmo-ff2d8d.svg?style=flat-square)](https://meowacc.com/code)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6.svg?style=flat-square&logo=typescript)](https://www.typescriptlang.org)
[![Joyzoning Sovereign](https://img.shields.io/badge/Architecture-Joyzoning_5--Zone-blueviolet.svg?style=flat-square)](docs/CONSTITUTION.md)
[![RPC Contracts](https://img.shields.io/badge/Protobuf-198_RPCs_(13%2B3_Services)-10B981.svg?style=flat-square)](docs/knowledgebase/02-protobus-and-hostbridge-rpc.md)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg?style=flat-square)](LICENSE)

<p align="center">
  <b>MEOWACC-VS (MA-002 · Classic)</b> is the free-forever VS Code edition of <a href="https://meowacc.com"><b>MEOW/ACC</b></a>, uniting a <b>5-zone Joyzoned TypeScript Extension Host</b>, the <b>LUMI React sidebar webview</b>, and the <b>HEAV3NS-MICRO</b> Rust agent runtime with <b>0% BYOK markup</b> across 65+ providers. Ready for zero-Electron native speed, 4 concurrent Mac Pods, Agent Swarm, and Double-Wrapped Computer Use? Step up to <a href="https://meowacc.com/code"><b>MEOWACC Native (MA-001)</b></a> on macOS.
</p>

</div>

---

## 🚪 Two Doors, One Rust Engine: `MEOWACC-VS` Classic → `MEOWACC` Native

`MEOWACC-VS` shares the exact same `HEAV3NS-MICRO` Rust runtime, `.heav3ns` workspace WAL, REWIND checkpoints, and 0% BYOK markup as [MEOWACC Native](https://meowacc.com/code) (`MA-001`)—so teams can start free in VS Code and upgrade anytime without lock-in:

| Edition | Catalog | Best For | Pricing | Highlights | Link |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **MEOWACC-VS Classic** | `MA-002` | VS Code & CLI developers | **$0 forever** | LUMI sidebar, `HEAV3NS-MICRO` engine, built-in free models, 0% BYOK markup across 65+ providers | [Start Free](https://meowacc.com/pricing) |
| **MEOWACC Native** | `MA-001` | Solo macOS builders (`macOS 14+`) | **$8/mo** annual (`$10/mo` monthly) | Signed Swift/AppKit cockpit (zero Electron), 4 concurrent Mac Pods, Agent Swarm (Legion), Computer Use, Sparkle updates | [Explore Native Mac](https://meowacc.com/code) |
| **Small Studio** | `MA-001` | Product & engineering teams | **$39/mo** annual (`15` seats flat) | Native Mac for every seat (`$2.60/seat` at capacity), 6 Mac windows, Swarm Radar, Org Cost Analyzer, SHA-256 GL packets | [Compare Plans](https://meowacc.com/pricing) |
| **Enterprise** | `MA-001` | Larger orgs & FinOps | **$249/mo** annual (`250` seats flat) | Up to 250 seats (`$1.00/seat` at capacity), 32 concurrent Mac workspaces, Full Access + Critical Review & Finance auditor seats | [Compare Plans](https://meowacc.com/pricing) |

Explore live AI model tokenomics, CreditWatch provider ratings, and studio releases at **[meowacc.com](https://meowacc.com)**.

---

## ⚡ Quick Navigation

- [🧭 Mental Model in 60 Seconds](#-mental-model-in-60-seconds) — How Extension Host, LUMI Webview, and `HEAV3NS-MICRO` fit together, and where code lives.
- [🚀 30-Second Quickstart & Onboarding](#-30-second-quickstart--onboarding) — Build, test, package, and launch in VS Code.
- [🧩 Platform Capabilities](#-platform-capabilities) — Dual-bus RPCs, Zenith storage, Sovereign Studio, Streaming Diffs, and Voice Input.
- [🏗️ The 5-Zone Sovereign Architecture](#-the-5-zone-sovereign-architecture) — Joyzoning rules, `I<ClassName>` contracts, and `vscode` isolation.
- [📜 Full Git History & Evolution (`v0.1.0` → `v0.1.10`)](#-full-git-history--evolution-v010--v0110) — Complete 17-commit chronicle across 6 engineering eras.
- [🖼️ Visual Architecture Plates](#-visual-architecture-plates) — Versioned 16:9 SVG plates (`docs/visuals/`).
- [🧭 Documentation Portal & Deep Dives](#-documentation-portal--deep-dives) — Knowledgebase (`KB-01`–`KB-11`), ADRs, Playbooks, Post-mortems, and Wiki.
- [✅ Verification & Governance](#-verification--governance) — Test suites (`391` tests across `58` files), `docs:check`, and MEOW-JOY audits.

---

## 🧭 Mental Model in 60 Seconds

Think of **MEOWACC-VS** as **three coordinated processes connected by two typed Protobuf buses**:

1. **VS Code Extension Host (`src/`, Node.js / TypeScript)**: Hosts `Controller`, 13 `dietcode.*` ProtoBus service handlers, `ChatHistoryStore` (Zenith WAL/CAS persistence), `Heav3nsRuntimeClient`, `AudioTranscriber` / `NativeVoiceCapture`, and `VscodeWebviewProvider`. Only `src/ui/` and `src/infrastructure/hosts/vscode/` ever import `"vscode"`.
2. **LUMI Sidebar Webview (`webview-ui/`, React + Vite + Tailwind)**: Renders the conversational IDE sidebar, buffered streaming diff playback cards (`StreamingDiffCard`), 11-tab Sovereign Studio (`SovereignStudioPanel`), Sovereign Onboarding (`SovereignOnboardingView`), and adaptive Voice Input (`VoiceInputBar` + `useSpeechToText`).
3. **`HEAV3NS-MICRO` Rust Runtime (`bin/heav3ns-micro --stdio`)**: Executes agentic turns, 40+ slash commands, REWIND checkpoints, Computer Use, Spatial Engine, Browser DOM, Skill Forge, and Swarm streams over newline-delimited JSON-RPC stdio.

### Where Code Lives (Rosetta Stone)

| If you want to understand… | Zone | Start in… | Key Files |
| :--- | :---: | :--- | :--- |
| **Stateless leaf helpers (0 upward imports)** | `PLUMBING` | `src/plumbing/` | `errors.ts`, `audio.ts`, `shell.ts`, `lru-cache.ts`, `protobus.ts`, `pathLine.ts` |
| **Pure contracts, types & policies (0% I/O)** | `DOMAIN` | `src/domain/` | `interfaces/index.ts`, `messages.ts`, `messages-dietcode.ts`, `runtime-types.ts` |
| **Concrete I/O, storage, audio & runtime** | `INFRASTRUCTURE` | `src/infrastructure/` | `runtime/Heav3nsRuntimeClient.ts`, `storage/chat-history-store.ts`, `audio/nativeCapture.ts`, `security.ts` |
| **Use-case orchestration (0 `vscode` imports)** | `CORE` | `src/core/` | `controller/index.ts`, `controller/runtime/`, `rpc/handler.ts`, `runtime/eventTranslator.ts` |
| **VS Code host UI & LUMI React sidebar** | `UI` | `src/ui/`, `webview-ui/src/` | `vscode/VscodeWebviewProvider.ts`, `vscode/commands.ts`, `components/chat/`, `components/sovereign/` |
| **Protobuf service schemas & codegen** | `INFRASTRUCTURE` | `proto/`, `scripts/` | `proto/dietcode/*.proto` (13 services), `proto/host/*.proto` (3 services), `scripts/build-proto.mjs` |

> [!TIP]
> **Recommended Learning Path:** **(1)** Run `npm run build:all && npm test && npm run test:webview` → **(2)** Read [KB-01: System Architecture](docs/knowledgebase/01-system-architecture-and-joyzoning.md) & [Project Map](docs/PROJECT_MAP.md) → **(3)** Explore the [Complete Git Chronicle](docs/history/COMPLETE-GIT-CHRONICLE.md) to trace how every subsystem evolved.

---

## 🚀 30-Second Quickstart & Onboarding

You need **Node.js 20+** (Node 22 recommended in CI) and **VS Code `^1.95.0`**.

| Track | Best For | Command |
| :--- | :--- | :--- |
| **1. Build & Package** | Compiling Protobufs, Extension Host & LUMI SPA | `npm install && npm --prefix webview-ui install && npm run build:all` |
| **2. Verify Everything** | Running all `391` tests + docs & governance gates | `npm test && npm run test:webview && npm run docs:check && npm run docs:roll:check` |
| **3. Launch in VS Code** | Debugging the live extension & sidebar | Open repo in VS Code → press **F5** (`Run MEOWACC VS Extension`) |

> [!NOTE]
> See [Getting Started](docs/GETTING_STARTED.md) for `.proto` regeneration (`npm run protos && npm run protos:webview`), `sync:runtime`, and Storybook (`webview-ui`).

---

## 🧩 Platform Capabilities

```mermaid
flowchart LR
    subgraph Webview ["LUMI React Webview (webview-ui/)"]
        Chat["ChatView & StreamingDiffCard"]
        Studio["11-Tab Sovereign Studio"]
        VoiceUI["VoiceInputBar & useSpeechToText"]
    end

    subgraph ExtHost ["Extension Host (src/)"]
        PB["ProtoBus RpcHandler (13 Services / 181 RPCs)"]
        Ctrl["Controller & Task Lifecycle"]
        HB["HostBridge (Env / Window / Workspace · 17 RPCs)"]
        Store["Zenith ChatHistoryStore (WAL + CAS)"]
        Audio["AudioTranscriber & NativeVoiceCapture"]
    end

    subgraph Runtime ["HEAV3NS-MICRO (bin/heav3ns-micro --stdio)"]
        Stdio["JSON-RPC Stdio Agent Runtime"]
        Tools["40+ Slash Commands, REWIND, Swarm, Joy"]
    end

    Chat <--> PB
    Studio <--> PB
    VoiceUI <--> PB
    PB --> Ctrl
    Ctrl --> HB
    Ctrl --> Store
    Ctrl --> Audio
    Ctrl <--> Stdio
    Stdio --> Tools
```

- **13 ProtoBus Services (`181` RPCs) + 3 HostBridge Services (`17` RPCs)**: `AccountService` (21), `BrowserService` (5), `CheckpointsService` (2), `FileService` (12), `McpService` (10), `ModelsService` (3), `RuntimeService` (85), `SlashService` (2), `StateService` (7), `TaskService` (11), `UiService` (12), `WebService` (3), `WorktreeService` (8), plus `EnvService` (5), `WindowService` (8), and `WorkspaceService` (4).
- **Zenith Crash-Safe Chat Storage (`ChatHistoryStore`)**: Sharded per-task JSON transcripts, CRC32-framed WAL (`chat-wal-codec.ts`), `.baklink` atomic writes, cross-process lock (`cross-process-lock.ts`), startup coherence & doctor repair, and favorite-preserving disk/RAM eviction.
- **11-Tab Sovereign Studio & Execution Telemetry**: `Overview`, `Walkthrough`, `Telemetry`, `MEOW-JOY`, `Automation`, `REWIND`, `Memory`, `Swarm`, `Project`, `Git`, and `Side Query`—with decomposed latency (`queueMs`, `processingMs`, `toolExecMs`, `externalWaitMs`, `approvalWaitMs`) and normalized walkthrough activity cards.
- **Buffered Streaming Diff Playback**: Token/line-buffered edit reveal (`useBufferedDiffPlayback` + `diffPlaybackQueue`), intra-line LCS diffs (`intraLineDiff.ts`), hunk folding, multi-file pill stats, cadence bars, and line-number navigation (`src/plumbing/pathLine.ts`).
- **Adaptive 3-Tier Speech-to-Text (`transcribeAudio` & `controlVoiceCapture`)**: Webview `getUserMedia` + Web Audio RMS meter → automatic OS `Host Mic` fallback (`ffmpeg`/`rec`/`pw-record`/`parecord`/`arecord`/`sox` with dynamic `avfoundation`/`dshow` device discovery) → pre-transcription silence-hallucination guard (`inspectPcmWavAudio`) → Groq / OpenAI / Gemini / local Whisper CLI cascade.
- **Security Hardening**: `0o600` `secrets.json`, SSRF & DNS-rebinding guards (`WebService`, `BrowserService`, `AudioTranscriber`), Git ref/path injection guards (`WorktreeService`), symlink-safe workspace path resolution (`FileService`), supply-chain runtime binary trust gating (`binaryResolver.ts`), crash-loop circuit breaker, and allowlisted raw RPC dispatch.

---

## 🏗️ The 5-Zone Sovereign Architecture

Every `.ts`, `.tsx`, `.mjs`, `.proto`, `.yml`, and `.md` file declares its architectural zone in its first 10,000 characters (`[LAYER: <ZONE>]`), enforced by `src/__tests__/architectureInvariants.test.ts` and `meow-joy`:

```text
          UI  (src/ui/, webview-ui/src/, composition roots)
          │
          ▼
   CORE ──► DOMAIN ◄── INFRASTRUCTURE
   (src/core/)  (src/domain/)   (src/infrastructure/)
                      │
                      ▼
                  PLUMBING  (src/plumbing/)
```

- **`PLUMBING`** (`src/plumbing/`): Stateless leaf helpers; zero upward imports; zero mutable top-level state.
- **`DOMAIN`** (`src/domain/`): Pure types, policies, and `I<ClassName>` interfaces (`src/domain/interfaces/index.ts`); 0% I/O; zero `vscode` imports.
- **`INFRASTRUCTURE`** (`src/infrastructure/`): Concrete I/O adapters implementing `I<ClassName>` contracts; never imports `core` or `ui`.
- **`CORE`** (`src/core/`): Use-case orchestration (`Controller`, RPC router, runtime translator, telemetry); zero `vscode` imports.
- **`UI`** (`src/ui/`, `webview-ui/src/`, `docs/`, root Markdown): VS Code host surfaces, LUMI React sidebar, tests, and human-facing documentation.

---

## 📜 Full Git History & Evolution (`v0.1.0` → `v0.1.10`)

Every commit from repository genesis (`4505a6c`) through the latest voice-capture hardening (`6a8c769`) and current documentation pass (`v0.1.10`) is documented in [`docs/history/COMPLETE-GIT-CHRONICLE.md`](docs/history/COMPLETE-GIT-CHRONICLE.md):

| Era | Commits | Versions | Milestone Summary |
| :--- | :--- | :--- | :--- |
| **1. Genesis & Parity Foundation** | `4505a6c`, `56d11aa` | `v0.1.0` | Greenfield 5-zone architecture, 13+3 Protobuf services, Zenith WAL/CAS storage, `Heav3nsRuntimeClient`, LUMI React webview, `.agents/skills/` & CI |
| **2. Build Hygiene & Modularity** | `7852f60`, `bc28009`, `4a452bd` | `v0.1.2`–`v0.1.3` | `rpcHelpers.ts`, `withUrlPreviewBoundary.tsx`, compiled JS cleanup, `LiveLoopBanner.tsx`, `intraLineDiff.ts`, batched activity updates |
| **3. Streaming Diffs & Licensing** | `48d9250`, `72667e9`, `a6eed30`, `2b82917` | `v0.1.4`–`v0.1.5` | Apache-2.0 `LICENSE`, `pathLine.ts` file:line navigation, `StreamingDiffRows.tsx` hunk folding, boolean RPC helpers, cadence animations |
| **4. Buffered Diff Playback** | `bb88e35`, `2fefb8f`, `33a45d3` | `v0.1.6`–`v0.1.7` | `useBufferedDiffPlayback.ts`, buffer-activation reveal fix, `diffPlaybackQueue.ts`, `diffIntentSummary.ts`, `StreamingDiffHeader.tsx` |
| **5. Shell & Cancellation Lifecycle** | `6906871`, `f17e140` | `v0.1.8` | `src/plumbing/shell.ts` cross-platform shell helpers, `terminalOutput.ts`, `eventTranslator` upgrades, task cancellation lifecycle |
| **6. Adaptive Voice & Speech-to-Text** | `478d73c`, `6a1fd6a`, `6a8c769` | `v0.1.9` | `transcribeAudio` & `controlVoiceCapture` RPCs, multi-provider cloud/local STT, native `Host Mic` capture, `inspectPcmWavAudio` silence guard & retry |
| **7. Documentation & KB Curation** | Working Tree | `v0.1.10` | GALXAI-style documentation architecture, complete Git Chronicle, `KB-01`–`KB-11`, `ADR-0001`–`0008`, `PB-001`–`006`, `PM-001`–`004`, `docs:check` / `docs:roll`, visual plates |

---

## 🖼️ Visual Architecture Plates

![Plate 1 — MEOWACC-VS 5-Zone & Dual-Bus Architecture](docs/visuals/01_meowacc_5zone_architecture_v1.0.0.svg)

*Plate 1: 5-zone Joyzoning boundary separating `UI`, `CORE`, `DOMAIN`, `INFRASTRUCTURE`, and `PLUMBING` across `198` typed RPCs and `391` verified tests.*

See [`docs/visuals/VISUAL_GUIDE.md`](docs/visuals/VISUAL_GUIDE.md) for all versioned architecture, git-evolution, and voice-resilience plates.

---

## 🧭 Documentation Portal & Deep Dives

| Collection | Purpose | Entry Point |
| :--- | :--- | :--- |
| **Documentation Portal** | Role-based reading paths, quick query & governance index | [`docs/README.md`](docs/README.md) |
| **Complete Git History** | Forensic commit-by-commit chronicle (`4505a6c` → `v0.1.10`) | [`docs/history/README.md`](docs/history/README.md) · [`COMPLETE-GIT-CHRONICLE.md`](docs/history/COMPLETE-GIT-CHRONICLE.md) |
| **Knowledgebase (`KB-01`–`KB-11`)** | Authoritative architecture, RPC, storage, runtime, UI & STT reference | [`docs/knowledgebase/README.md`](docs/knowledgebase/README.md) |
| **ADRs (`ADR-0001`–`ADR-0008`)** | Durable architectural decisions, trade-offs & verification | [`docs/adr/README.md`](docs/adr/README.md) |
| **Playbooks (`PB-001`–`PB-006`)** | Operator triage & recovery procedures | [`docs/playbooks/README.md`](docs/playbooks/README.md) |
| **Post-Mortems (`PM-001`–`PM-004`)** | Real git regressions & fault-injection learnings | [`docs/post-mortems/README.md`](docs/post-mortems/README.md) |
| **Engineering Wiki** | Developer onboarding, guides & FAQ | [`docs/wiki/README.md`](docs/wiki/README.md) |
| **Architecture & Maps** | Constitution, Project Map, Code-to-Doc Map & Standards | [`docs/CONSTITUTION.md`](docs/CONSTITUTION.md) · [`docs/PROJECT_MAP.md`](docs/PROJECT_MAP.md) · [`docs/CODE_TO_DOC_MAP.md`](docs/CODE_TO_DOC_MAP.md) |

---

## ✅ Verification & Governance

```bash
npm run build:all          # Typecheck + bundle dist/extension.js + build webview-ui
npm test                   # Extension host suite (23 files, 131 tests incl. architectureInvariants)
npm run test:webview       # LUMI React webview suite (35 files, 260 tests)
npm run docs:check         # Layer headers, relative links, templates & directory indexes
npm run docs:roll:check    # Verify ROADMAP.md & CHANGELOG.md match modular slices
```

Policy & governance links: [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security Policy](SECURITY.md) · [Support](SUPPORT.md) · [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md) · [License (Apache-2.0)](LICENSE)
