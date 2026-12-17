<!-- [LAYER: UI] -->
# Roadmap — Completed Archive

Completed milestones automatically rolled off active horizons. Entries are appended newest-first by `npm run docs:roll` when horizon items transition to `Completed`.

## Baseline Milestones (Rolled 2026-12-16)

- **[v0.1.9] Adaptive 3-Tier Speech-to-Text & Native Host Voice Capture** — Implemented `transcribeAudio` & `controlVoiceCapture` RPCs, Groq/OpenAI/Gemini/Whisper CLI cascade, `NativeVoiceCapture`, `inspectPcmWavAudio` silence guard, and zero-loss `Retry` (`478d73c`, `6a1fd6a`, `6a8c769`).
- **[v0.1.8] Shell Integration & Task Cancellation Lifecycle** — Added `src/plumbing/shell.ts`, `terminalOutput.ts`, enhanced `eventTranslator.ts`, and task cancellation lifecycle cleanup (`6906871`, `f17e140`).
- **[v0.1.6–v0.1.7] Buffered Diff Playback Queue & Reveal Hardening** — Shipped `useBufferedDiffPlayback.ts`, `diffPlaybackQueue.ts`, `diffIntentSummary.ts`, `StreamingDiffHeader.tsx`, and reveal completion race fix (`bb88e35`, `2fefb8f`, `33a45d3`).
- **[v0.1.4–v0.1.5] File:Line Navigation, Apache-2.0 License & Diff Cadence UI** — Added `pathLine.ts`, Apache-2.0 `LICENSE`, `StreamingDiffRows.tsx` hunk folding, boolean runtime helpers, and cadence animations (`48d9250`, `72667e9`, `a6eed30`, `2b82917`).
- **[v0.1.2–v0.1.3] Build Hygiene & `LiveLoopBanner` Modularity** — Extracted `rpcHelpers.ts`, purged accidental `.js`/`.js.map` outputs in `src/`, introduced `LiveLoopBanner.tsx`, `intraLineDiff.ts`, and batched activity updates (`7852f60`, `bc28009`, `4a452bd`).
- **[v0.1.0] MEOWACC-VS Parity, Zenith Chat Storage & 5-Zone Joyzoning** — Delivered 13+3 Protobuf services (`198` RPCs), Zenith WAL/CAS `ChatHistoryStore`, `Heav3nsRuntimeClient`, LUMI React sidebar, and 4 canonical MEOW-JOY skills (`4505a6c`, `56d11aa`).
