<!-- [LAYER: UI] -->
# Host Microphone Capture, Silence Guards & Hardening

## 1. Cross-Platform Native Capture (`NativeVoiceCapture`)

When VS Code's Electron webview blocks `navigator.mediaDevices.getUserMedia`, [useSpeechToText.ts](../../webview-ui/src/components/chat/useSpeechToText.ts) automatically falls back to `RuntimeService.controlVoiceCapture` (`Host Mic` mode).

### Dynamic OS Audio Device Discovery
Hardcoded `:default` (macOS) and `audio=default` (Windows) fail on real hosts (`avfoundation` uses numeric device indices like `:0`; `dshow` requires quoted device names). [nativeCapture.ts](../../src/infrastructure/audio/nativeCapture.ts) resolves devices dynamically and caches the result for `30s`:

- **macOS (`darwin`)**: Probes `ffmpeg -hide_banner -f avfoundation -list_devices true -i ""` and parses via `parseAvfoundationAudioDevice`, preferring physical microphones over virtual loopback devices (`BlackHole`, `Loopback`, `Soundflower`, `Virtual`, `Teams`, `Zoom`, `OBS`).
- **Windows (`win32`)**: Probes `ffmpeg -hide_banner -f dshow -list_devices true -i dummy` and parses via `parseDshowAudioDevice`, skipping `Alternative name` lines and virtual cables (`VB-Audio`, `Cable Output`, `Stereo Mix`).
- **Linux**: Tries `pw-record` → `parecord` → `arecord` → `rec` → `ffmpeg -f pulse` → `ffmpeg -f alsa -i default`.

### Multi-Backend Startup Fallthrough & Cancel-Race Guard
- Each candidate spec is spawned with `windowsHide: true`, sanitized `buildRuntimeSpawnEnv`, and verified over a `220ms` startup window (`STARTUP_VERIFY_MS`); immediate exits automatically fall through to the next available tool.
- Monotonic `captureEpoch` + `pendingStartup` tracking ensures calling `cancel()`, `dispose()`, or overlapping `start()` during device probing, `mkdtemp`, or startup verification immediately terminates the pending child process (`SIGINT` / `stdin "q\n"` / `SIGKILL` or `taskkill /PID /T /F` on Windows) and deletes the temp directory.

## 2. Pre-Transcription Whisper Silence-Hallucination Guard

Whisper models commonly hallucinate prose (e.g., `"Thank you."`, `"Thanks for watching!"`) when fed pure digital silence from a muted microphone or denied OS audio permission returning zeroed samples.

- **Host Mode (`inspectPcmWavAudio`)**: [controlVoiceCapture.ts](../../src/core/controller/runtime/controlVoiceCapture.ts) inspects the 16-bit PCM RIFF/WAVE `fmt ` + `data` chunks via `inspectPcmWavAudio` ([audio.ts](../../src/plumbing/audio.ts)) **before** calling `IAudioTranscriber`. Recordings `>= 800ms` with `peakLevel < 0.004 && rmsLevel < 0.0015` fail fast with `{ silent: true, retryable: false }`.
- **Browser Mode**: [useSpeechToText.ts](../../webview-ui/src/components/chat/useSpeechToText.ts) skips `transcribeAudio` if the Web Audio RMS meter ran for `>= 1200ms`, `peakAudioLevel === 0`, and no `SpeechRecognition` fallback text was captured.

## 3. Zero-Loss `Retry` (Browser & Host)

- **Browser Mode**: Failed uploads retain `{ audioBase64, mimeType, browserFallback }` in `lastFailedAudioRef` for 1-click `Retry`.
- **Host Mode**: `NativeVoiceCapture` retains the last captured `NativeVoiceCaptureResult` in a single bounded RAM slot (`getLastRecording` / `clearLastRecording`). On transient transcription failures (`retryable: true`), `VoiceInputBar` renders `Retry`, which calls `controlVoiceCapture({ action: "retry", language, prompt })`. The buffer is cleared on success, next `start()`, `cancel()`, `dismissError()`, or unmount/`dispose()`.

## 4. Verification Coverage

| Suite | File | Verified Behaviors |
| :--- | :--- | :--- |
| Plumbing | [audio.test.ts](../../src/plumbing/__tests__/audio.test.ts) | MIME allowlist, bounded base64 decode, provider routing, RFC 7578 multipart, `avfoundation`/`dshow` parsing, `inspectPcmWavAudio` silence vs speech |
| Core | [transcribeAudio.test.ts](../../src/core/__tests__/transcribeAudio.test.ts) | Request validation, secret forwarding, `start`/`stop`/`cancel`, silent WAV rejection before Whisper, `action: "retry"` recovery |
| Webview UI | [VoiceInputBar.test.tsx](../../webview-ui/src/components/chat/VoiceInputBar.test.tsx) | Browser capture + track cleanup, `Cancel` isolation, browser `Retry` + `Undo`, automatic `Host Mic` fallback, host-mode `Retry` |

## Related Documentation

- [Speech-to-Text Overview](README.md)
- [Provider Routing & Fallback](PROVIDER-ROUTING-AND-FALLBACK.md)
- [KB-10: Speech-to-Text & Native Voice Capture](../knowledgebase/10-speech-to-text-and-native-voice-capture.md)
- [ADR-0007: Adaptive Speech-to-Text & Native Voice Capture](../adr/ADR-0007-adaptive-speech-to-text-and-native-voice-capture.md)
