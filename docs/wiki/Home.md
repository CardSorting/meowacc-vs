<!-- [LAYER: UI] -->
# MEOWACC-VS Wiki Home

Welcome to the **MEOWACC-VS Engineering Wiki**. This collection provides conceptual walkthroughs and practical developer guides complementing the formal [Knowledgebase](../knowledgebase/README.md) and [Complete Git Chronicle](../history/COMPLETE-GIT-CHRONICLE.md).

## How the Pieces Fit Together

- **Extension Host (`src/`)**: 5-zone TypeScript host running `Controller`, 13 ProtoBus service handlers, Zenith `ChatHistoryStore`, `Heav3nsRuntimeClient`, and `AudioTranscriber`/`NativeVoiceCapture`.
- **LUMI Webview (`webview-ui/`)**: React + Vite + Tailwind sidebar presenting conversational UX, buffered streaming diffs, 11-tab Sovereign Studio, and adaptive Voice Input.
- **`HEAV3NS-MICRO` (`bin/heav3ns-micro --stdio`)**: Rust runtime providing 40+ slash commands, REWIND checkpoints, Computer Use, Spatial Engine, Skill Forge, and Swarm streams.

## Where to Go Next

- [Getting Started & Developer Guide](Getting-Started-and-Developer-Guide.md)
- [ProtoBus, HostBridge & Runtime Guide](ProtoBus-HostBridge-and-Runtime-Guide.md)
- [Zenith Storage & Walkthrough Internals](Zenith-Storage-and-Walkthrough-Internals.md)
- [LUMI Webview, Streaming Diffs & Voice UX](LUMI-Webview-Streaming-and-Voice-UX.md)
- [FAQ & Troubleshooting](FAQ-and-Troubleshooting.md)
