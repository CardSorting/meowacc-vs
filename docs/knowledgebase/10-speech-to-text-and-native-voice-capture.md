<!-- [LAYER: UI] -->
# KB-10: Speech-to-Text and Native Voice Capture

## Overview (Commits `478d73c`, `6a1fd6a`, `6a8c769`)

LUMI's voice input pipeline provides an adaptive, 3-tier Speech-to-Text (STT) system engineered for VS Code's sandboxed Electron webview as well as headless/restricted OS environments. See also [`docs/speech-to-text/README.md`](../speech-to-text/README.md).

## Dual-Mode Capture & Cloud-to-Local Cascade

1. **Browser Mode**: `navigator.mediaDevices.getUserMedia` + Web Audio `AnalyserNode` 5-bar RMS meter (`55ms` throttled rAF) + optional `SpeechRecognition` interim preview → `RuntimeService.transcribeAudio`.
2. **Host Mic Fallback (`controlVoiceCapture`)**: When Electron blocks `getUserMedia`, [`useSpeechToText.ts`](../../webview-ui/src/components/chat/useSpeechToText.ts) switches to `Host Mic` mode via [`NativeVoiceCapture`](../../src/infrastructure/audio/nativeCapture.ts):
   - Dynamically discovers physical microphones on macOS (`avfoundation` via `parseAvfoundationAudioDevice`), Windows (`dshow` via `parseDshowAudioDevice`), and Linux (`pw-record` → `parecord` → `arecord` → `rec` → `ffmpeg`).
   - Enforces a `220ms` startup verification window (`STARTUP_VERIFY_MS`) and monotonic `captureEpoch` cancellation.
3. **Silence-Hallucination Guard**: [`inspectPcmWavAudio`](../../src/plumbing/audio.ts) rejects silent host recordings (`>= 800ms`, `peakLevel < 0.004 && rmsLevel < 0.0015`) before invoking Whisper; browser mode skips `transcribeAudio` when `peakAudioLevel === 0` after `>= 1200ms`.
4. **Provider Cascade**: [`AudioTranscriber`](../../src/infrastructure/audio/transcriber.ts) evaluates **Groq** (`whisper-large-v3-turbo`, `whisper-large-v3`) → **OpenAI** (`gpt-4o-mini-transcribe`, `whisper-1`) → **Gemini** (`gemini-2.5-flash`, `gemini-2.0-flash` via `x-goog-api-key`) → **Local Whisper CLI** (`whisper-cli` / `whisper` with `ffmpeg` 16kHz mono WAV transcoding).
5. **Zero-Loss Retry & Undo**: Failed transient transcriptions retain audio in RAM (`lastFailedAudioRef` / `getLastRecording`) for 1-click `Retry`; inserted transcripts show a 4s confirmation strip with `Undo`.

## Verification

- [`src/plumbing/__tests__/audio.test.ts`](../../src/plumbing/__tests__/audio.test.ts)
- [`src/core/__tests__/transcribeAudio.test.ts`](../../src/core/__tests__/transcribeAudio.test.ts)
- [`src/infrastructure/audio/__tests__/transcriber.test.ts`](../../src/infrastructure/audio/__tests__/transcriber.test.ts)
- [`webview-ui/src/components/chat/VoiceInputBar.test.tsx`](../../webview-ui/src/components/chat/VoiceInputBar.test.tsx)
- [`webview-ui/src/utils/__tests__/speechToText.test.ts`](../../webview-ui/src/utils/__tests__/speechToText.test.ts)
