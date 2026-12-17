<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
# MEOWACC-VS Documentation Portal

Authoritative portal for architecture, ProtoBus & HostBridge RPCs (`198` RPCs), Zenith WAL/CAS chat storage, `HEAV3NS-MICRO` runtime integration, LUMI React webview, adaptive Speech-to-Text, operations, and full git history in **MEOWACC-VS**.

---

## 1. Quick Query: Find What You Need Fast

| Question / Task | Go Directly To |
|---|---|
| *How are the 5 Joyzoning layers and `I<ClassName>` contracts enforced?* | [KB-01: System Architecture & Joyzoning](knowledgebase/01-system-architecture-and-joyzoning.md) · [Constitution](CONSTITUTION.md) · [Project Map](PROJECT_MAP.md) |
| *Where does a code change require doc updates?* | [Code-to-Doc Map (Grouped by Subsystem)](CODE_TO_DOC_MAP.md) |
| *How do I build, test, and run MEOWACC-VS in VS Code (`F5`)?* | [Getting Started](GETTING_STARTED.md) · [CI Integration](CI_INTEGRATION.md) |
| *How do ProtoBus (181 RPCs) and HostBridge (17 RPCs) work?* | [KB-02: ProtoBus & HostBridge RPC](knowledgebase/02-protobus-and-hostbridge-rpc.md) · [ADR-0002](adr/ADR-0002-protobuf-first-protobus-and-hostbridge-rpc.md) |
| *How does Zenith WAL/CAS chat persistence survive crashes?* | [KB-04: Zenith Chat History Storage](knowledgebase/04-zenith-chat-history-storage.md) · [ADR-0003](adr/ADR-0003-zenith-crash-safe-chat-history-storage.md) |
| *How does `useSpeechToText` fall back to `Host Mic` & block silence?* | [KB-10: Speech-to-Text & Native Voice Capture](knowledgebase/10-speech-to-text-and-native-voice-capture.md) · [Speech-to-Text Overview](speech-to-text/README.md) |
| *What happened in every commit from `4505a6c` to `v0.1.10`?* | [Git History Index](history/README.md) · [Complete Git Chronicle](history/COMPLETE-GIT-CHRONICLE.md) |
| *Something broke in runtime, WAL, Protobuf, or voice capture—how do I recover?* | [Operations](OPERATIONS.md) · [Playbooks](playbooks/README.md) · [Post-mortems](post-mortems/README.md) |

---

## 2. Reading Paths by Role

- **New Contributors:** [Getting Started](GETTING_STARTED.md) → [KB-01: System Architecture](knowledgebase/01-system-architecture-and-joyzoning.md) → [Codebase Standards](CODEBASE_STANDARDS.md) → [Contributing](../CONTRIBUTING.md)
- **Extension Host & Runtime Engineers:** [KB-02: ProtoBus & HostBridge](knowledgebase/02-protobus-and-hostbridge-rpc.md) → [KB-03: `HEAV3NS-MICRO` Bridge](knowledgebase/03-heav3ns-micro-runtime-bridge.md) → [KB-04: Zenith Storage](knowledgebase/04-zenith-chat-history-storage.md) → [ADRs](adr/README.md)
- **LUMI Webview & UX Engineers:** [KB-08: LUMI Webview & Streaming Diffs](knowledgebase/08-lumi-webview-and-streaming-diff-engine.md) → [KB-10: Speech-to-Text](knowledgebase/10-speech-to-text-and-native-voice-capture.md) → [LUMI UX Reference](../webview-ui/docs/LUMI_UX.md)
- **Operators & Security Reviewers:** [Operations](OPERATIONS.md) → [Playbooks](playbooks/README.md) → [Security Best Practices](SECURITY_BEST_PRACTICES.md) → [Post-mortems](post-mortems/README.md)

---

## 3. Core Documentation Collections

| Collection | Purpose | Index |
|---|---|---|
| **Knowledgebase (`KB-01`–`KB-11`)** | Authoritative behavior for architecture, RPCs, runtime, Zenith storage, controller, security, telemetry, LUMI, shell, STT, and MEOW-JOY | [knowledgebase/README.md](knowledgebase/README.md) |
| **Complete Git History** | Forensic chronicle of all 17 commits (`4505a6c` → `6a8c769`) + `v0.1.10` across 6 eras | [history/README.md](history/README.md) · [COMPLETE-GIT-CHRONICLE.md](history/COMPLETE-GIT-CHRONICLE.md) |
| **Engineering Wiki** | Conceptual deep dives, developer guides & FAQ | [wiki/README.md](wiki/README.md) · [wiki/Home.md](wiki/Home.md) |
| **ADRs (`ADR-0001`–`ADR-0008`)** | Durable architectural decisions, options & verification | [adr/README.md](adr/README.md) |
| **Playbooks (`PB-001`–`PB-006`)** | Step-by-step operational triage & recovery | [playbooks/README.md](playbooks/README.md) |
| **Post-mortems (`PM-001`–`PM-004`)** | Real git regressions & fault-injection learnings | [post-mortems/README.md](post-mortems/README.md) |
| **Visual Architecture Plates** | Grounded 16:9 SVG plates (`v1.0.0`) | [visuals/VISUAL_GUIDE.md](visuals/VISUAL_GUIDE.md) |
| **Speech-to-Text Deep Dives** | Provider routing, host capture & silence-guard specs | [speech-to-text/README.md](speech-to-text/README.md) |
| **Changelog & Roadmap** | Modular autorolling release slices & horizon tracking | [changelog/README.md](changelog/README.md) · [roadmap/README.md](roadmap/README.md) |

---

## 4. Governance, Standards & Operations Index

| Category | Documents |
|---|---|
| **Architecture & Mapping** | [Constitution](CONSTITUTION.md) · [Project Map](PROJECT_MAP.md) · [Code-to-Doc Map](CODE_TO_DOC_MAP.md) |
| **Engineering & Docs Rules** | [Documentation Guide](DOCS_GUIDE.md) · [Codebase Standards](CODEBASE_STANDARDS.md) · [Glossary](GLOSSARY.md) · [AGENTS.md](../AGENTS.md) · [SOUL.md](../SOUL.md) |
| **CI, Release & Security** | [Getting Started](GETTING_STARTED.md) · [Maintainer Guide](MAINTAINER.md) · [CI Integration](CI_INTEGRATION.md) · [Release Process](RELEASING.md) · [Operations](OPERATIONS.md) · [Security Best Practices](SECURITY_BEST_PRACTICES.md) |

---

## 5. Local Verification Commands

```bash
npm run build:all          # Compile protos, typecheck, bundle Extension Host & build webview-ui
npm test                   # Extension Host Vitest suite (23 files, 131 tests)
npm run test:webview       # LUMI React Webview Vitest suite (35 files, 260 tests)
npm run docs:check         # Verify layer tags, relative links, templates & directory indexes
npm run docs:roll:check    # Verify ROADMAP.md & CHANGELOG.md match modular slices
```

Policy & release links: [Contributing](../CONTRIBUTING.md) · [Code of Conduct](../CODE_OF_CONDUCT.md) · [Security Policy](../SECURITY.md) · [Support](../SUPPORT.md) · [Changelog](../CHANGELOG.md) · [Roadmap](../ROADMAP.md)
