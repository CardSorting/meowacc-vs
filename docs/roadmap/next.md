<!-- [LAYER: UI] -->
# Roadmap — Next

Upcoming queued work ready for promotion into `now.md`.

### 1. ProtoBus & HostBridge Streaming Telemetry Diagnostics

- **Status:** Ready
- **Goal:** Surface live `ChatHistoryStore` compaction/cache hit metrics and `Heav3nsRuntimeClient` restart telemetry in `SovereignTelemetryTab`.

### 2. Cross-Platform Voice Capture Integration Matrix

- **Status:** Ready
- **Goal:** Expand automated fixture coverage for Windows `dshow`, macOS `avfoundation`, and Linux `pw-record`/`parecord` audio device probing.

### 3. Zero-Drift Runtime Binary Provenance

- **Status:** Planned
- **Goal:** Add SHA-256 manifest verification in [`scripts/sync-runtime.mjs`](../../scripts/sync-runtime.mjs) and [`binaryResolver.ts`](../../src/infrastructure/runtime/binaryResolver.ts) for bundled `bin/heav3ns-micro` binaries.
