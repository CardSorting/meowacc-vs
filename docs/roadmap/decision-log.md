<!-- [LAYER: UI] -->
# Roadmap — Decision Log

Durable strategic and governance decisions.

### 2026-12-16 — GALXAI Documentation Architecture & Autorolling Governance

- **Decision:** Adopt Diátaxis-separated documentation (`knowledgebase/`, `adr/`, `playbooks/`, `post-mortems/`, `wiki/`, `history/`, `roadmap/`, `changelog/`) with automated `docs:check` and `docs:roll` gates.
- **Reason:** Prevents monolithic root files, enforces repository-relative links, and keeps the full git history and subsystem behavior verifiable.
- **Impact:** Enforced via [`scripts/docs-check.mjs`](../../scripts/docs-check.mjs) and [`scripts/docs-roll.mjs`](../../scripts/docs-roll.mjs).

### 2026-12-16 — Adaptive 3-Tier Speech-to-Text with Silence Guard

- **Decision:** Fall back from webview `getUserMedia` to OS `Host Mic` capture (`controlVoiceCapture`) and reject digital silence (`inspectPcmWavAudio`) before invoking cloud/local Whisper models.
- **Reason:** Electron webview sandboxing frequently blocks mic capture, and silent PCM audio triggers Whisper hallucinations.
- **Impact:** Implemented across commits `478d73c`, `6a1fd6a`, and `6a8c769`.
