---
name: zenith-long-horizon
description: Long-horizon multi-runtime agentic engineering doctrine distilled from empirical production hardening (Passes 1–6). Enforces fixed-floor architectural invariants, hybrid hot-path contention avoidance, bounded state & ABA-safe registries, deterministic concurrency barriers, and empirical 3-methodology benchmarking.
---

<!-- [LAYER: UI] -->
# ZENITH — Long-Horizon Agentic Engineering & Resilience Doctrine

Use this skill when executing multi-pass architectural refactors, performance/latency hardening, or long-lived multi-runtime workspace maintenance (Rust, TypeScript/Cloudflare Workers & Durable Objects, React/Vite, Python, T-SQL).

## 1. Fixed-Floor Invariant Strategy

Never trade one failure mode for another. Every pass must hold or improve **all** floor invariants simultaneously:
- **Complexity Ceiling:** `0` function complexity outliers (`arch baseline` `function_outlier_count == 0`).
- **Bounded State:** `0` unbounded mutable collections/caches (`state_unbounded_caches == 0`).
- **Layer & Hygiene Sovereignty:** `0` Joyzoning boundary violations, `0` hardcoded secrets, `0` skipped/relaxed assertions.
- **Public-Surface Coverage Preservation:** Measure QA subsystem coverage across public/exported entrypoints so extracting private helpers never creates false coverage regressions or discourages clean decomposition.

## 2. Hybrid Hot-Path Architecture (Avoiding Over-Decomposition Contention)

Decomposing monolithic functions improves static maintainability, **but naive helper fragmentation on hot paths can introduce worker contention, isolate stalls, and deadlocks**. Apply the **Hybrid Rule**: *decompose cold/setup logic cleanly, while keeping hot paths single-pass, bounded, and coalesced*:

1. **Single-Pass Finalizers & Zero-Hop Prefix Guards:** Replace multi-layer middleware wrappers with a single-pass response finalizer and canonical `pathname` prefix checks on edge routers (`worker.ts`).
2. **Sharded Stateful Actors (`SEC-702`):** Never route high-QPS traffic through a single global Durable Object (`idFromName("global-...")`). Shard hot-path rate-limit and coordination actors across `N` buckets (e.g., `16` shards via FNV-1a) so SQLite queues parallelize.
3. **In-Memory Alarm Coalescing (`SEC-703`):** Never call `storage.getAlarm()` on every request. Maintain an in-memory `alarmArmed` / `nextAlarmAt` flag and only arm Durable Object alarms when no future alarm is active.
4. **N->1 Single-Flight Coalescing + Bounded Deadlines (`SEC-701`, `SEC-705`):** Coalesce concurrent identical hydration/session lookups into one leader promise/work item, **always** paired with:
   - Caller-side deadline racing (`AbortSignal.timeout(...)` / `Promise.race` in JS/TS, `Condvar::wait_timeout` in Rust).
   - Explicit `MAX_INFLIGHT` saturation caps (e.g., `1024`) returning fail-closed `503`/backpressure instead of OOM or thread-pool starvation.
5. **Entry-Bundle & Payload Decoupling:** Keep web entry bundles thin (`React.lazy` + route/tab splitting + manual vendor chunking) so helper extraction and feature growth never inflate initial page load.

See [hybrid-contention-patterns.md](references/hybrid-contention-patterns.md) for concrete before/after implementations.

## 3. Bounded State & ABA-Safe Registries (`SEC-704`)

- **Immutable vs Mutable Separation:** Freeze read-only lookup tables (`Object.freeze`, `as const`, Rust `OnceLock<HashMap<...>>` without interior mutability).
- **Explicit Eviction on Every Mutable Container:** Every mutable `Map`, `Set`, `VecDeque`, or `HashMap` must enforce a `MAX_*` capacity bound + deterministic eviction (`.delete`, `.pop_front`, `.drain`, `.retain`, or TTL sweep).
- **ABA-Safe Pointer Registries (`SEC-704`):** Never key a global Rust `HashMap<usize, ...>` by raw pointer address (`Arc::as_ptr(...) as usize`) alone. Store a `Weak<T>` ownership witness (or generation ID + `Drop` cleanup) and verify liveness before reusing or evicting entries.

## 4. Deterministic Concurrency & Sweep Preservation

- **Ban `setTimeout` / `sleep` Race Tests:** Never verify single-flight coalescing, timeouts, or contention with wall-clock `setTimeout(250)` races. Always use deterministic Promise/Condvar barriers (`leaderEntered` / `leaderGate`) so tests never flake under CPU load.
- **Literal-Fingerprint Preservation in `sweep`:** Never auto-delete structurally similar tests that exercise different fixture paths, SQL files, or assertion constants (`literal_fingerprint` parity required before `safe_to_auto_apply`).

## 5. Five-Tier Verification Funnel & Empirical Documentation

Run the 5-tier funnel after every pass:
1. **Tier 1 (Static):** `meow-joy check . --no-cache`, `trust scan`, `docs-check`, `fmt`, `clippy --all-targets -- -D warnings`.
2. **Tier 2 (Deterministic Unit & Contract):** `cargo test`, `npm test`, `python -m unittest` (with explicit barriers, zero wall-clock sleeps).
3. **Tier 3 (Build & Bundle):** `cargo build --release`, `vite build` / `tsc --noEmit` (verify entry chunk budget).
4. **Tier 4 (Isolated Integration):** Local Worker/Container/DO smoke & burst probes.
5. **Tier 5 (Live Telemetry & 3-Methodology Docs):** Measure cold/warm percentiles and concurrency bursts; publish **Stakeholder Handoff**, **Technical Whitepaper**, and **Engineering Philosophy** with 6-point QA-verified visuals (`visual-docs`).

See [verification-economics-and-benchmarking.md](references/verification-economics-and-benchmarking.md) for measurement and reporting templates.
