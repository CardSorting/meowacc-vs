<!-- [LAYER: UI] -->
# PM-003: Host Voice Capture Device Resolution and Whisper Silence Hallucinations

- **Date**: 2026-12-16
- **Severity**: SEV-2
- **Status**: Resolved (`6a8c769`)
- **Affected zones**: PLUMBING | INFRASTRUCTURE | CORE | UI
- **Related ADR / playbook**: [ADR-0007](../adr/ADR-0007-adaptive-speech-to-text-and-native-voice-capture.md), [PB-005](../playbooks/PB-005-voice-capture-silence-guards-and-stt-failover.md)

## Summary

After introducing `NativeVoiceCapture` in `6a1fd6a` (`19:21:13 -0700`), two host-capture failure modes were addressed in `6a8c769` (`19:30:23 -0700`): hardcoded `:default`/`audio=default` device names failing on macOS `avfoundation` and Windows `dshow`, and silent PCM recordings causing Whisper to hallucinate phantom phrases.

## Root cause

`avfoundation` requires numeric device indices (`:0`) while `dshow` requires quoted device names, and muted/denied microphones produce valid zeroed RIFF/WAVE PCM streams that Whisper transcribes into hallucinated text unless gated beforehand.

## Action items

| Action | Owner role | Priority | Status | Verification |
|---|---|---|---|---|
| Dynamic `avfoundation`/`dshow` device discovery | Audio Infra | High | Done (`6a8c769`) | `audio.test.ts` |
| Pre-Whisper `inspectPcmWavAudio` silence guard | Plumbing/Core | High | Done (`6a8c769`) | `transcribeAudio.test.ts` |
| Zero-loss RAM retry buffer & `captureEpoch` guard | Audio/UI | Medium | Done (`6a8c769`) | `VoiceInputBar.test.tsx` |

## Lessons learned

Always probe OS audio devices dynamically (filtering virtual loopback devices) and inspect PCM peak/RMS levels before paying cloud or local Whisper inference cost.

## Verification

- `npm test -- src/plumbing/__tests__/audio.test.ts src/core/__tests__/transcribeAudio.test.ts`
- `npm run test:webview -- src/components/chat/VoiceInputBar.test.tsx`
