# ROT-to-QA Architecture Mapping

This reference documents the exact, verified implementation mechanisms from `MEOW-JOY`'s Repo Rot (`rot_rules.rs`, `rot_healer.rs`, `oxc_analyzer.rs`) and Zenith (`zenith_loop.rs`, `zenith_ledger.rs`, `zenith_store.rs`) subsystems and how each maps directly into the Dog Food & QA skill.

| Verified ROT / Zenith Mechanism | Source Location | Transferred QA Discipline Mechanism |
| :--- | :--- | :--- |
| **Deterministic Finding IDs** (`blake3` over `code\|file\|line\|message`) | `src/domain/joy_rules.rs` | Stable check IDs (`DF-01`..`DF-11`) and unique defect IDs (`MJ-QA-NNN`) tied to reproducible fixtures. |
| **Zero Target-Repo Pollution** (external `~/.cache/meow-joy` and `~/.local/state/meow-joy/zenith`) | `src/infrastructure/disk_cache.rs`, `src/infrastructure/zenith_store.rs` | All temporary fixtures run inside `mktemp -d`; all QA evidence logs & `summary.json` write to `~/.local/state/meow-joy/qa/run-<id>/`. |
| **Crash & Corruption Isolation** (`#![forbid(unsafe_code)]`, `catch_unwind`, NUL/UTF-8 filtering, post-heal `oxc` syntax verification) | `src/plumbing/oxc_analyzer.rs`, `src/infrastructure/fs_scanner.rs`, `src/core/refactor_healer.rs` | Dogfood harness explicitly exercises malformed inputs, invalid UTF-8, file-as-target, code containing `[LAYER:`, comment-bearing multiline imports, and CRLF files. |
| **Bounded Self-Judging & Anti-Whack-a-Mole Circuit Breakers** (`Pass Gravity`, `HALT_OSCILLATION`, `HALT_ROLLBACK`, `STOP_ZENITH_REACHED`) | `src/domain/zenith_loop.rs` | QA stops cleanly when all workflows verify cleanly instead of inventing speculative bugs; regressions require targeted root-cause fixes + permanent regression tests. |
| **Dry-Run & Idempotency Guarantees** (`heal --dry-run` vs apply) | `src/core/refactor_healer.rs` | Every mutating workflow (`heal --headers`, `heal --rot`) is verified for dry-run non-mutation, post-apply syntax validity, and second-run zero-diff idempotency. |
| **Self-Dogfooding Conformance** (`stability.config.json` with `theme: zenith`, 5-zone architecture, Tier-1 `<= 800` lines) | `stability.config.json`, `src/core/spider_engine.rs` | Every QA run audits `MEOW-JOY` itself under `--theme zenith` and asserts `SOVEREIGN` (`0` violations, `100.0%` Rot Index). |
