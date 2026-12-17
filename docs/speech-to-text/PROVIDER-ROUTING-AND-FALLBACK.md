<!-- [LAYER: UI] -->
# Provider Routing, ProtoBus Contracts & Security

## 1. ProtoBus RPC Contracts

Defined in [runtime.proto](../../proto/dietcode/runtime.proto#L97-L98):

- `rpc transcribeAudio(AudioTranscribeRequest) returns (RuntimeJsonResponse)`
  - `audio_base64`: bounded base64 audio payload (data-URI prefix stripped automatically, max `12 MiB` decoded).
  - `mime_type`: validated against allowlist (`audio/webm`, `audio/ogg`, `audio/mp4`, `audio/mpeg`, `audio/wav`, `audio/flac`).
  - `language`, `prompt`: optional spoken language hint and technical vocabulary prompt.
- `rpc controlVoiceCapture(VoiceCaptureRequest) returns (RuntimeJsonResponse)`
  - `action`: `"status"` | `"start"` | `"stop"` | `"retry"` | `"cancel"`.
  - `language`, `prompt`: forwarded to `IAudioTranscriber` on `"stop"` and `"retry"`.

## 2. Cloud-to-Local Transcription Cascade

`resolveSttProviderOrder` ([audio.ts](../../src/plumbing/audio.ts)) and `AudioTranscriber` ([transcriber.ts](../../src/infrastructure/audio/transcriber.ts)) evaluate providers in strict priority order:

| Priority | Provider | Models Tried | Auth / Transport |
| :--- | :--- | :--- | :--- |
| **1** | **Groq** (`groqApiKey`) | `whisper-large-v3-turbo`, `whisper-large-v3` | `Authorization: Bearer`, RFC 7578 multipart (`30s` timeout) |
| **2** | **OpenAI** (`openAiApiKey` / `openAiNativeApiKey`) | `gpt-4o-mini-transcribe`, `whisper-1` | `Authorization: Bearer`, RFC 7578 multipart (`30s` timeout) |
| **3** | **Gemini** (`geminiApiKey`) | `gemini-2.5-flash`, `gemini-2.0-flash` | `x-goog-api-key` header, `inlineData` JSON (`30s` timeout, `temperature: 0`) |
| **4** | **Local Offline CLI** | `whisper-cli` (whisper.cpp) or `whisper` | Auto-transcodes non-WAV audio to 16kHz mono `pcm_s16le` WAV via `ffmpeg` (`15s` transcode, `45s` inference) |

### Fail-Fast & Error Hygiene
- **401 / 403 Short-Circuit**: On HTTP `401` or `403`, `AudioTranscriber` breaks out of the model list for that provider immediately instead of retrying the same rejected key on a fallback model, advancing directly to the next provider.
- **Sanitized Error Extraction**: `extractSafeProviderErrorDetail` parses JSON `error.message` (bounded to `160` chars) or falls back to `HTTP <status>` without leaking raw response bodies or credentials.
- **Zero-Key Fallback**: If no cloud keys are configured and no local `whisper` / `whisper-cli` + model is installed, `AudioTranscriber` surfaces an actionable platform hint (`Fn×2` on macOS, `Win+H` on Windows).

## 3. Security Invariants

- **Secrets Isolation**: API keys are read strictly from `controller.storage.secrets` on the Extension Host and are never sent to the webview or placed in URL query strings (`x-goog-api-key` header for Gemini).
- **Outbound SSRF & Response Bounds**: Every cloud endpoint passes `getSecurityGuard().assertPublicHttpUrl(...)` and responses are bounded via `readBoundedText(response, 512 * 1024)`.
- **Multipart Filename Sanitization**: `buildMultipartAudioBody` strips unsafe characters and quotes from filenames (`bad___name.webm`).
- **Temp File Permissions**: Local Whisper temp files are written with `0o600` mode on POSIX inside an isolated `os.tmpdir()` directory cleaned up in `finally`.

## Related Documentation

- [Speech-to-Text Overview](README.md)
- [Host Capture, Silence Guards & Hardening](HOST-CAPTURE-AND-HARDENING.md)
- [KB-10: Speech-to-Text & Native Voice Capture](../knowledgebase/10-speech-to-text-and-native-voice-capture.md)
- [ADR-0007: Adaptive Speech-to-Text & Native Voice Capture](../adr/ADR-0007-adaptive-speech-to-text-and-native-voice-capture.md)
