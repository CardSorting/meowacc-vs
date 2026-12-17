<!-- [LAYER: UI] -->
# The Sovereign Constitution of MEOWACC-VS

This document defines the immutable laws of structural integrity, spatial sovereignty, and governed execution for **MEOWACC-VS**. It serves as the final arbiter of architectural truth across the Extension Host, Protobuf contracts, and LUMI Webview.

---

## I. The Law of Purity (Domain & Plumbing Sovereignty)

The **`DOMAIN`** layer (`src/domain/`) is the pure system of truth; the **`PLUMBING`** layer (`src/plumbing/`) is its stateless foundation.

- **Rule**: Direct imports of concrete infrastructure, raw I/O, or `"vscode"` in `DOMAIN` or `PLUMBING` are strictly forbidden. `PLUMBING` modules have zero upward imports (`domain`, `core`, `infrastructure`, `ui`) and zero mutable module-scope state. `CORE` (`src/core/`) must also never import `"vscode"`.
- **Enforcement**: Verified automatically by `src/__tests__/architectureInvariants.test.ts` and `meow-joy check` (`SPI-205`, `SPI-206`).

## II. The Law of Contractual Identity (Dependency Inversion)

Modules depend upon abstractions, not concretions.

- **Rule**: When `CORE` orchestrators (`Controller`, RPC handlers, runtime bridges) depend on `INFRASTRUCTURE` capabilities, they bind exclusively to formal `I<ClassName>` contracts in [`src/domain/interfaces/index.ts`](../src/domain/interfaces/index.ts) (`ILogger`, `IHostProvider`, `IWebviewProvider`, `IKeyValueStore`, `IChatHistoryStore`, `IStorageContext`, `IHostBridgeRpcHandler`, `IHostServiceRegistry`, `IMeowAccDiffContentProvider`, `ISecurityGuard`, `IAudioTranscriber`, `INativeVoiceCapture`, `IHeav3nsRuntimeClient`).
- **Enforcement**: Cross-zone concrete coupling is flagged (`SPI-107`, `SPI-206`) and prevented by `architectureInvariants.test.ts`.

## III. The Law of Geographic Alignment & Module Bounds

Every source file declares its zone explicitly and stays bounded in size.

- **Rule**: Every `.ts`, `.tsx`, `.mjs`, `.proto`, `.yml`, and `.md` file starts with `[LAYER: <ZONE>]` matching its physical directory (`stability.config.json`). Non-generated source files in `src/` stay strictly under `800` lines (`SPI-203`), and relative parent imports use at most 3 `../` levels.
- **Enforcement**: Checked by `architectureInvariants.test.ts`, `scripts/docs-check.mjs`, and `meow-joy check`.

## IV. The Law of Structural & Cryptographic Truth

Local state, secrets, and external boundaries must uphold verifiable integrity.

- **Rule**: Secrets reside strictly in `secrets.json` (`0o600`), chat history shards and WAL records are CRC32-framed and written atomically via `.baklink` swaps, outbound HTTP/CDP fetches pass SSRF/DNS-rebinding guards, Git commands pass ref/path injection guards, and workspace paths are symlink-safe.
- **Enforcement**: Verified by `securityHardening.test.ts`, `chatHistoryStore.test.ts`, and `chatHistoryCoherence.test.ts`.

## V. The Law of Proof-Before-Mutation & Bounded Resilience

Autonomous execution and UI streaming must fail safely under faults.

- **Rule**: `Heav3nsRuntimeClient` enforces crash-loop circuit breaking and re-syncs posture/secrets on restart; `NativeVoiceCapture` enforces monotonic `captureEpoch` cancellation and pre-Whisper `inspectPcmWavAudio` silence guards; `useBufferedDiffPlayback` uses explicit buffer-activation state before completing reveal.
- **Enforcement**: Verified by `runtimeResilience.test.ts`, `transcribeAudio.test.ts`, `VoiceInputBar.test.tsx`, and `StreamingDiffCard.test.tsx`.
