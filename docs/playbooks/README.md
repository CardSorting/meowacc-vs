<!-- [LAYER: UI] -->
# Operational Playbooks & Runbooks

Actionable **Operational Playbooks (SOPs)** for troubleshooting and recovering **MEOWACC-VS** subsystems.

---

## Playbook Index

| Playbook ID | Title | Trigger Condition / Alert | Primary Modules & Commands |
| :--- | :--- | :--- | :--- |
| [**PB-001**](PB-001-runtime-crash-loops-and-binary-resolution.md) | Runtime Crash Loops & Binary Resolution | `Heav3nsRuntimeClient` circuit breaker open or untrusted binary error | `Heav3nsRuntimeClient.ts`, `binaryResolver.ts`, `meowacc.restartRuntime` |
| [**PB-002**](PB-002-chat-history-wal-corruption-and-lock-recovery.md) | Chat History WAL Corruption & Lock Recovery | CRC32 bit-rot, torn WAL tail, or stale `CrossProcessLock` | `ChatHistoryDoctor`, `chat-wal-codec.ts`, `cross-process-lock.ts` |
| [**PB-003**](PB-003-protobuf-schema-drift-and-codegen-recovery.md) | Protobuf Schema Drift & Codegen Recovery | Missing RPC handler or mismatched host/webview stub types | `npm run protos`, `npm run protos:webview`, `build-proto.mjs` |
| [**PB-004**](PB-004-joyzoning-audit-and-module-decomposition.md) | Joyzoning Audit & Module Decomposition | `architectureInvariants.test.ts` failure, `vscode` leak, or `> 800`-line file | `meow-joy check`, `architectureInvariants.test.ts`, `joyDiagnostics.ts` |
| [**PB-005**](PB-005-voice-capture-silence-guards-and-stt-failover.md) | Voice Capture Silence Guards & STT Failover | `silent: true` rejection, `Host Mic` failure, or STT 401/403 failover | `nativeCapture.ts`, `transcriber.ts`, `inspectPcmWavAudio` |
| [**PB-006**](PB-006-security-boundary-and-secret-hygiene-response.md) | Security Boundary & Secret Hygiene Response | SSRF/CDP block, workspace path escape, or `secrets.json` permission drift | `security.ts`, `securityHardening.test.ts`, `0o600` |

---

## Incident Severity & Escalation Matrix

| Severity | Definition | Target Response | Applicable Playbooks |
| :---: | :--- | :---: | :--- |
| **SEV-1** | Secret exposure, SSRF/path-traversal bypass, or unrecoverable chat WAL loss | **Immediate (< 5 min)** | [PB-002](PB-002-chat-history-wal-corruption-and-lock-recovery.md), [PB-006](PB-006-security-boundary-and-secret-hygiene-response.md) |
| **SEV-2** | `HEAV3NS-MICRO` crash-loop circuit open or Protobuf bus mismatch | **< 15 min** | [PB-001](PB-001-runtime-crash-loops-and-binary-resolution.md), [PB-003](PB-003-protobuf-schema-drift-and-codegen-recovery.md) |
| **SEV-3** | Joyzoning `SPI-203` line-cap violation or Host Mic / STT provider failover | **< 1 hour** | [PB-004](PB-004-joyzoning-audit-and-module-decomposition.md), [PB-005](PB-005-voice-capture-silence-guards-and-stt-failover.md) |
