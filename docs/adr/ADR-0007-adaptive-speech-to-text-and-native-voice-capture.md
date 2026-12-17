<!-- [LAYER: UI] -->
# ADR-0007: Adaptive 3-Tier Speech-to-Text and Native Host Voice Capture

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: MEOWACC-VS Audio & UX Engineering
- **Related work**: Commits `478d73c`, `6a1fd6a`, `6a8c769`; [KB-10](../knowledgebase/10-speech-to-text-and-native-voice-capture.md); [Speech-to-Text Overview](../speech-to-text/README.md)

## Status

Accepted.

## Context

VS Code's Electron webview frequently blocks `navigator.mediaDevices.getUserMedia`, hardcoded `:default` / `audio=default` device names fail on macOS/Windows, and silent PCM audio triggers Whisper hallucinations.

## Decision

Implement a 3-tier STT pipeline (`transcribeAudio` + `controlVoiceCapture` ProtoBus RPCs): (1) browser `getUserMedia` + Web Audio RMS meter, (2) automatic `Host Mic` fallback via `NativeVoiceCapture` with dynamic `avfoundation`/`dshow`/Linux device discovery and `captureEpoch` cancellation, (3) pre-Whisper `inspectPcmWavAudio` silence guard and zero-loss 1-click `Retry` over a Groq → OpenAI → Gemini → local Whisper CLI cascade.

### Options considered

- **Webview-only `getUserMedia`**: Rejected because Electron sandboxing blocks mic access in many VS Code setups.

## Consequences

### Positive

- Reliable voice input across macOS, Windows, Linux, and headless/offline environments with zero Whisper silence hallucinations.

### Negative / trade-offs

- Host fallback relies on an OS recording tool (`ffmpeg`, `rec`, `pw-record`, `parecord`, `arecord`, or `sox`) on `PATH`.

## Verification

- [`src/plumbing/__tests__/audio.test.ts`](../../src/plumbing/__tests__/audio.test.ts)
- [`src/core/__tests__/transcribeAudio.test.ts`](../../src/core/__tests__/transcribeAudio.test.ts)
- [`src/infrastructure/audio/__tests__/transcriber.test.ts`](../../src/infrastructure/audio/__tests__/transcriber.test.ts)
- [`webview-ui/src/components/chat/VoiceInputBar.test.tsx`](../../webview-ui/src/components/chat/VoiceInputBar.test.tsx)
