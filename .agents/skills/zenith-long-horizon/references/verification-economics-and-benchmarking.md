# Verification Economics & Empirical Benchmarking Protocol

## 1. The 5-Tier Verification Funnel

Order checks from fastest/cheapest to slowest/highest-cost, failing fast on cheap tiers:

| Tier | Scope | Target Latency | Exit Gate |
|---|---|---|---|
| 1 | Static (`meow-joy check`, `docs-check`, `trust scan`, `fmt`, `clippy`) | `< 5s` | 0 violations, 0 new findings |
| 2 | Deterministic Unit & Contract Tests (no wall-clock sleeps) | `< 30s` | 100% pass, 0 skipped assertions |
| 3 | Release Build & Bundle Audit (`cargo build --release`, `vite build`) | `< 90s` | Entry chunk within budget |
| 4 | Isolated Integration & Concurrency Burst Probes | `< 60s` | `N/N` HTTP 200, 0 deadlocks |
| 5 | Live Telemetry + 3-Methodology Docs & Visual QA | Per milestone | Empirical before/after deltas |

## 2. Empirical Benchmark Measurement Rules

- **Separate Cold vs Warm:** Always report cold-start/first-request latency separately from warm steady-state `p50` / `p95` / `max`.
- **Measure Concurrency Bursts:** Run parallel `10x` / `25x` request bursts against stateful endpoints to surface serialization, lock contention, or single-actor bottlenecks invisible to sequential pings.
- **Never Extrapolate:** Report only directly observed command outputs, byte sizes, and timings.

## 3. Three-Methodology Documentation & Visual QA

For major milestones, pair empirical data across three complementary audiences:
1. **Stakeholder Handoff:** Executive risk closure, live production status, cost/latency deltas.
2. **Technical Whitepaper:** Architecture diagrams, exact before/after metrics, failure-mode proofs, reproduction commands.
3. **Engineering Philosophy:** Generalizable doctrines, tradeoffs rejected, and invariants codified into automated gates.

Pair prose with "Show, Less Tell" visuals verified against the 6-point QA check (accurate numbers matching prose, zero text overlap, readable contrast, clear hierarchy, non-destructive archival of superseded versions via `meow-joy visual sweep --apply`).
