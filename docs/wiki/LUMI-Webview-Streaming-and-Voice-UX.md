<!-- [LAYER: UI] -->
# LUMI Webview, Streaming Diffs and Voice UX

- **LUMI Calm-Comfort UX**: See [`webview-ui/docs/LUMI_UX.md`](../../webview-ui/docs/LUMI_UX.md) for session-comfort signals (`useLumiSessionComfort`), orb moods, and copy rules.
- **Buffered Streaming Diffs**: `diffPlaybackQueue.ts` + `useBufferedDiffPlayback.ts` coordinate edit reveal inside `StreamingDiffCard`, `StreamingDiffHeader`, and `StreamingDiffRows` with intra-line highlights (`intraLineDiff.ts`) and hunk folding.
- **Adaptive Voice Input**: `useSpeechToText.ts` + `VoiceInputBar.tsx` use browser `getUserMedia` when permitted, fall back seamlessly to OS `Host Mic` (`controlVoiceCapture`), guard against Whisper silence hallucinations (`inspectPcmWavAudio`), and support 1-click `Retry` and `Undo`.

See [KB-08](../knowledgebase/08-lumi-webview-and-streaming-diff-engine.md) and [KB-10](../knowledgebase/10-speech-to-text-and-native-voice-capture.md).
