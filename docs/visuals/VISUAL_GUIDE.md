<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
# Visual Documentation Guide (v1.0.0)

## 1 · MEOWACC-VS: 5-ZONE JOYZONING & DUAL-BUS RPC (`v1.0.0`)

![Plate 1 — MEOWACC-VS: 5-ZONE JOYZONING & DUAL-BUS RPC](./01_meowacc_5zone_architecture_v1.0.0.svg)

Five-zone Joyzoning isolates VS Code APIs to UI and HostBridge while uniting LUMI and HEAV3NS-MICRO over 198 Protobuf RPCs.

## 2 · MEOWACC-VS EVOLUTION: v0.1.0 TO v0.1.10 (`v1.0.0`)

![Plate 2 — MEOWACC-VS EVOLUTION: v0.1.0 TO v0.1.10](./02_git_history_evolution_v1.0.0.svg)

MEOWACC-VS evolved from 555-file parity (v0.1.0) through buffered diff playback (v0.1.7) and 3-tier STT (v0.1.9) to full docs (v0.1.10).

## 3 · ADAPTIVE 3-TIER STT & HOST SILENCE GUARD (`v1.0.0`)

![Plate 3 — ADAPTIVE 3-TIER STT & HOST SILENCE GUARD](./03_voice_and_diff_resilience_v1.0.0.svg)

Electron webview mic blocks fall back to OS Host Mic capture, while inspectPcmWavAudio blocks silent audio before Whisper.

