<!-- [LAYER: UI] -->
# Incident Post-Mortems

This directory contains blameless engineering **Post-Mortems** for **MEOWACC-VS**. `PM-001` through `PM-003` document real regressions observed and fixed in the git commit history; `PM-004` documents deterministic fault-injection scenarios verified in the Vitest suite.

---

## Post-Mortem Registry

| ID | Incident Title | Severity | Origin | Root Cause & Permanent Mitigation |
| :--- | :--- | :---: | :--- | :--- |
| [**PM-001**](PM-001-accidental-compiled-js-outputs-in-src.md) | Accidental Compiled `.js` / `.js.map` Outputs Committed in `src/` | **SEV-3** | Git (`7852f60` → `bc28009`) | `tsc` outputs emitted alongside `.ts` in `src/`; purged in `bc28009` and isolated via `esbuild.mjs` to `dist/`. |
| [**PM-002**](PM-002-premature-diff-reveal-completion-in-buffered-playback.md) | Premature Diff Reveal Completion in `useBufferedDiffPlayback` | **SEV-2** | Git (`bb88e35` → `2fefb8f`) | Reveal loop completed while awaiting buffer activation; fixed in `2fefb8f` and guarded by `diffPlaybackQueue.test.ts`. |
| [**PM-003**](PM-003-host-voice-capture-device-resolution-and-whisper-silence-hallucinations.md) | Host Device Resolution Failures & Whisper Silence Hallucinations | **SEV-2** | Git (`6a1fd6a` → `6a8c769`) | Hardcoded `:default`/`audio=default` and unguarded silent PCM; fixed in `6a8c769` via dynamic probing & `inspectPcmWavAudio`. |
| [**PM-004**](PM-004-fault-injection-wal-bitrot-and-runtime-crash-loops.md) | Fault-Injection Analysis: WAL Bit-Rot & Runtime Crash Loops | **SEV-1 (Sim)** | Fault-Injection Tests | Simulated CRC32 bit-rot, torn tails, and rapid `heav3ns-micro` exits; verified in `chatHistoryStore.test.ts` & `runtimeResilience.test.ts`. |

## Template

- [Post-mortem template](0000-postmortem-template.md) — summary, root cause, action items, lessons learned, and verification.
