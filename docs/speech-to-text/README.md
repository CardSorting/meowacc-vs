<!-- [LAYER: UI] -->
# Speech-to-Text (Voice Input) Architecture

LUMI's chat composer includes an adaptive, 3-tier **Speech-to-Text (STT)** pipeline designed to work reliably inside VS Code's sandboxed Electron webview as well as headless/restricted environments.

![Plate 3 — Adaptive 3-Tier STT and Host Silence Guard](../visuals/03_voice_and_diff_resilience_v1.0.0.svg)

*Electron webview mic blocks fall back to OS Host Mic capture, while `inspectPcmWavAudio` blocks silent audio before Whisper.*

## Adaptive 3-Tier Capture & Transcription Flow

```mermaid
flowchart TD
    A["User clicks Mic or presses Alt+Shift+V"] --> B{"Webview getUserMedia + MediaRecorder?"}
    B -- "Allowed" --> C["Browser Capture + Web Audio RMS Meter + Optional SpeechRecognition Interim Preview"]
    B -- "Blocked / Unavailable" --> D["Host Mic Fallback (controlVoiceCapture start)"]
    D --> E["Cross-platform OS Recorder: rec / ffmpeg / pw-record / parecord / arecord / sox"]
    C --> F["Stop Recording -> Pre-upload Silence Guard"]
    E --> G["Stop Recording -> inspectPcmWavAudio Silence Guard"]
    F -- "Non-silent" --> H["ProtoBus: RuntimeService.transcribeAudio"]
    G -- "Non-silent" --> I["ProtoBus: controlVoiceCapture stop"]
    H --> J["AudioTranscriber: Groq -> OpenAI -> Gemini -> Local Whisper CLI"]
    I --> J
    J -- "Success" --> K["insertTranscriptAtCursor + 4s Confirmation Strip + Undo"]
    J -- "Transient Error" --> L["Retain Audio in Memory -> 1-Click Retry"]
```

## UX, Controls & Keyboard Shortcuts

| Action | Trigger | Behavior |
| :--- | :--- | :--- |
| **Start / Stop & Transcribe** | Mic button or `Alt+Shift+V` | Starts capture; pressing again finishes and transcribes into the composer |
| **Cancel Recording** | `Cancel` button or `Esc` (capture phase) | Aborts recording/transcription immediately, releases mic tracks/processes, discards audio |
| **Retry Failed Transcription** | `Retry` button on error bar | Re-submits the retained browser or `Host Mic` audio buffer without re-recording |
| **Undo Inserted Transcript** | `Undo` button on 4s confirmation strip | Restores the exact pre-insertion composer text and selection |

### Composer Integration Details
- **Cursor-Aware Insertion** ([speechToText.ts](../../webview-ui/src/utils/speechToText.ts)): `insertTranscriptAtCursor` normalizes whitespace and inserts at the active `selectionStart`/`selectionEnd` range with smart single-space joining so existing text, `@mentions`, and `/commands` stay intact.
- **Technical Vocabulary Prompting**: `buildTranscriptionContextPrompt` passes up to 200 characters of non-secret workspace context (active/mentioned filenames + core dev terms like `TypeScript`, `React`, `VS Code`, `ProtoBus`, `Vitest`) to Whisper/Gemini to improve identifier accuracy.
- **Live Feedback**:
  - **Browser mode**: 5-bar Web Audio `AnalyserNode` RMS level meter (`55ms` throttled rAF, disabled under `prefers-reduced-motion`) plus parallel `SpeechRecognition` interim preview when supported.
  - **Host mode**: `Host Mic` badge with backend tooltip (`ffmpeg`, `rec`, `arecord`, etc.) and animated cadence bars.
  - **Transcribing**: Indeterminate `.lumi-stream-bar` sweep with `Transcribing speech…` and `Cancel`.

## Module Index (5-Zone Architecture)

| Zone | File | Responsibility |
| :--- | :--- | :--- |
| `PLUMBING` | [audio.ts](../../src/plumbing/audio.ts) | MIME normalization, bounded base64 decode, RFC 7578 multipart builder, provider order, `avfoundation`/`dshow` device parsers, `inspectPcmWavAudio` |
| `PLUMBING` | [runtime.proto](../../proto/dietcode/runtime.proto) | `transcribeAudio` & `controlVoiceCapture` ProtoBus RPC definitions |
| `DOMAIN` | [interfaces/index.ts](../../src/domain/interfaces/index.ts) | `IAudioTranscriber` and `INativeVoiceCapture` contracts |
| `INFRASTRUCTURE` | [probe.ts](../../src/infrastructure/audio/probe.ts) | Cross-platform `PATH` executable probing (`findAudioExecutableOnPath`) |
| `INFRASTRUCTURE` | [transcriber.ts](../../src/infrastructure/audio/transcriber.ts) | Cloud STT cascade + local `whisper` / `whisper-cli` + `ffmpeg` WAV transcoding |
| `INFRASTRUCTURE` | [nativeCapture.ts](../../src/infrastructure/audio/nativeCapture.ts) | Host microphone capture, device discovery, startup epoch guard, retry buffer |
| `CORE` | [transcribeAudio.ts](../../src/core/controller/runtime/transcribeAudio.ts) | ProtoBus handler for browser-recorded audio uploads |
| `CORE` | [controlVoiceCapture.ts](../../src/core/controller/runtime/controlVoiceCapture.ts) | ProtoBus handler for `status`, `start`, `stop`, `retry`, and `cancel` host capture |
| `UI` | [speechToText.ts](../../webview-ui/src/utils/speechToText.ts) | Cursor insertion, chunked base64 encoder, RMS level calculation, context prompt builder |
| `UI` | [useSpeechToText.ts](../../webview-ui/src/components/chat/useSpeechToText.ts) | Monotonic `sessionEpochRef` state machine, browser + host fallback, retry, cleanup |
| `UI` | [VoiceInputBar.tsx](../../webview-ui/src/components/chat/VoiceInputBar.tsx) | Recording bar, `Host Mic` badge, waveform meter, error/retry bar, confirmation/undo bar |
| `UI` | [ChatTextArea.tsx](../../webview-ui/src/components/chat/ChatTextArea.tsx) | `Alt+Shift+V` / capture-phase `Esc` bindings and Undo integration |

## Related Documentation

- [Provider Routing & Fallback](PROVIDER-ROUTING-AND-FALLBACK.md)
- [Host Capture, Silence Guards & Hardening](HOST-CAPTURE-AND-HARDENING.md)
- [KB-10: Speech-to-Text & Native Voice Capture](../knowledgebase/10-speech-to-text-and-native-voice-capture.md)
- [ADR-0007: Adaptive Speech-to-Text & Native Voice Capture](../adr/ADR-0007-adaptive-speech-to-text-and-native-voice-capture.md)
