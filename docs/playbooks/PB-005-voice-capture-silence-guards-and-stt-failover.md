<!-- [LAYER: UI] -->
# PB-005: Voice Capture Silence Guards and STT Failover

- **Playbook ID**: PB-005
- **Related ADR / KB**: [ADR-0007](../adr/ADR-0007-adaptive-speech-to-text-and-native-voice-capture.md), [KB-10](../knowledgebase/10-speech-to-text-and-native-voice-capture.md)

## Triage at a glance

| Signal | Required safety invariant |
|---|---|
| `silent: true` rejection, `Host Mic` capture startup failure, or cloud STT `401`/`403` errors. | Never disable `inspectPcmWavAudio` silence gating or log raw API keys during provider failover. |

## Remediation steps

1. On `silent: true`: verify OS microphone permissions (macOS Privacy & Security → Microphone, Windows Microphone access) and ensure the physical mic is not muted or routed to a virtual loopback device.
2. On `Host Mic` unavailable: confirm at least one OS recorder (`ffmpeg`, `rec`, `pw-record`, `parecord`, `arecord`, `sox`) is on `PATH`.
3. On cloud STT `401`/`403`: `AudioTranscriber` automatically short-circuits to the next provider (`Groq` → `OpenAI` → `Gemini` → local `whisper`/`whisper-cli`). Use the 1-click `Retry` button in `VoiceInputBar` to re-submit the retained RAM buffer without re-recording.

## Verification

```bash
npm test -- src/plumbing/__tests__/audio.test.ts src/core/__tests__/transcribeAudio.test.ts src/infrastructure/audio/__tests__/transcriber.test.ts
npm run test:webview -- src/components/chat/VoiceInputBar.test.tsx
```
