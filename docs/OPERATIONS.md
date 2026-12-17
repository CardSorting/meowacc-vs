<!-- [LAYER: UI] -->
# Operations Guide

This guide links the routine verification checks and incident recovery playbooks for **MEOWACC-VS**.

## Routine checks

- Run `npm run build:all` to verify Protobuf compilation, TypeScript typechecking, `dist/extension.js` bundling, and `webview-ui` Vite build.
- Run `npm test && npm run test:webview` to execute all `58` test files (`391` tests), including `architectureInvariants.test.ts` and `securityHardening.test.ts`.
- Run `npm run docs:check && npm run docs:roll:check` to confirm documentation layer tags, relative links, templates, directory indexes, and autoroll sync.
- Run `/Users/bozoegg/Desktop/MEOW-JOY/target/release/meow-joy doctor .` to audit all 5 MEOW-JOY pillars (Architecture & Rot, Security & Trust, Documentation Sovereignty, Build Hygiene, Agent Skill Readiness).

## Incident response

| Signal | Procedure |
|---|---|
| `Heav3nsRuntimeClient` crash loop, circuit breaker open, or binary untrusted | [PB-001: Runtime Crash Loops & Binary Resolution](playbooks/PB-001-runtime-crash-loops-and-binary-resolution.md) |
| WAL CRC32 bit-rot, torn tail, `.baklink` recovery, or stale `CrossProcessLock` | [PB-002: Chat History WAL Corruption & Lock Recovery](playbooks/PB-002-chat-history-wal-corruption-and-lock-recovery.md) |
| Protobuf schema mismatch or missing generated stubs | [PB-003: Protobuf Schema Drift & Codegen Recovery](playbooks/PB-003-protobuf-schema-drift-and-codegen-recovery.md) |
| Joyzoning `SPI-*` violation, `vscode` leak, or `> 800`-line module | [PB-004: Joyzoning Audit & Module Decomposition](playbooks/PB-004-joyzoning-audit-and-module-decomposition.md) |
| Silent WAV rejection, `Host Mic` capture failure, or STT 401/403 failover | [PB-005: Voice Capture Silence Guards & STT Failover](playbooks/PB-005-voice-capture-silence-guards-and-stt-failover.md) |
| SSRF alert, secret redaction failure, or unsafe path/git ref error | [PB-006: Security Boundary & Secret Hygiene Response](playbooks/PB-006-security-boundary-and-secret-hygiene-response.md) |

## Recovery safety

Never bypass `binaryResolver` workspace trust checks, weaken `stability.config.json`, or delete corrupted WAL files without running `ChatHistoryDoctor` quarantine/recovery first. Record any regression in `docs/post-mortems/` with deterministic Vitest coverage.
