# Hybrid Contention, Deadlock & Saturation Patterns (`SEC-701..SEC-705`)

Concrete before/after remediations derived from multi-runtime production hardening.

## 1. Bounded Worker / Durable Object RPC (`SEC-701`)

- **Anti-pattern:** `await stub.fetch(req)` without `signal` or deadline. A single stalled actor hangs the caller isolate slot until platform eviction.
- **Hardened pattern:**
  ```ts
  const res = await stub.fetch(req, { signal: AbortSignal.timeout(2500) });
  ```
  For caller-side fallback when coalescing: race `Promise.race([leaderPromise, deadlinePromise])` so slow leaders never stall all coalesced callers.

## 2. Sharded Global Durable Objects (`SEC-702`)

- **Anti-pattern:** `env.COORD.idFromName("global-rate-limit")` serializes every request in the region through one SQLite queue.
- **Hardened pattern:** Hash the client/actor key with FNV-1a into `16` deterministic shards:
  ```ts
  const shard = fnv1a32(key) % 16;
  const id = env.COORD.idFromName(`global-rate-limit-shard-${shard}`);
  ```

## 3. In-Memory Alarm Coalescing (`SEC-703`)

- **Anti-pattern:** `if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(...)` inside every `fetch()` handler adds 1–2 SQLite round-trips per request.
- **Hardened pattern:** Track `private nextAlarmAtMs: number | null = null;` in memory; only call `setAlarm` when `nextAlarmAtMs === null || now >= nextAlarmAtMs`, and clear `nextAlarmAtMs = null` inside `alarm()`.

## 4. ABA-Safe Rust Global Registries (`SEC-704`)

- **Anti-pattern:** `HashMap<usize, Entry>` keyed by `Arc::as_ptr(&x) as usize`. When an `Arc` is freed and a new one is allocated at the same address, the stale entry collides (ABA) or leaks forever.
- **Hardened pattern:** Store `Weak<T>` alongside the entry and prune entries where `weak.strong_count() == 0` (or `weak.upgrade().is_none()`), plus a hard `MAX_ENTRIES` cap.

## 5. Bounded Single-Flight & Condvar Waits (`SEC-705`)

- **Rust:** Replace `condvar.wait(guard)` with `condvar.wait_timeout(guard, timeout)` and enforce `MAX_INFLIGHT` (e.g. `1024`) returning an explicit saturation error before waiting.
- **TypeScript:** Cap `inFlight.size < MAX_INFLIGHT` and bound coalesced waiters with `Promise.race` deadlines.
- **Testing:** Always use deterministic promise/condvar barriers (`leaderEntered`, `leaderGate`) instead of `setTimeout` timing assumptions.
