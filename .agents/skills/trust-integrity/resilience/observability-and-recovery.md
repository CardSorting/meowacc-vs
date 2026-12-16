# Part IX — Observability Integrity, Incident Readiness & Recovery Assurance

## 1. Observability Integrity (§26)

Monitoring and telemetry are themselves critical systems subject to blind spots and integrity failures. Assess:
- **Instrumentation correctness**: Are security-relevant events (auth failures, privilege changes, boundary denials, tool invocations, unhandled errors) actually emitted?
- **Completeness & loss**: Check for silent error swallowing (`catch {}` / `let _ = ...` on security-critical paths), dropped queues, aggressive sampling, or truncation.
- **Timestamp & correlation consistency**: Are events traceable across service/agent boundaries?
- **Alert quality**: Evaluate false positives (alert fatigue) and false negatives (missed failures).
- **Dashboard derivation**: Validate that dashboards reflect ground truth rather than lagging or misaggregated metrics.
- **Telemetry security & privacy**: Verify access controls, retention policies, and absence of secrets/PII/tokens in logs (enforce deterministic redaction).

*Hard Prohibition*: Never weaken alert thresholds, suppress errors, or alter dashboards merely to produce reassuring status indicators.

## 2. Incident Readiness (§27)

Evaluate and document operational readiness proportionate to system criticality:
- **Detection & Triage**: How are anomalous behaviors, compromises, or integrity violations surfaced and prioritized?
- **Containment**: What kill switches, credential revocation paths, token rotations, feature flags, or network isolations exist?
- **Evidence Preservation**: How are logs, forensic snapshots, audit ledgers, and artifact hashes preserved without tampering?
- **Escalation & Ownership**: Who holds decision authority for containment, shutdown, and stakeholder communication?
- **Eradication, Recovery & Post-Incident Learning**: How are root causes verified eliminated and fed back into regression tests and threat models?
- Where practical, validate procedures through tabletop exercises or controlled fault drills.

## 3. Recovery Assurance (§28)

**Never declare recovery capability based solely on the existence of backup files or configuration.** Verify:
- **Backup integrity**: Checksums, encryption, immutability, and absence of corruption.
- **Backup isolation & access controls**: Can a compromised production credential delete or encrypt backups?
- **Restoration procedures**: Are restore runbooks documented, current, and actually tested end-to-end?
- **Data consistency & dependencies**: Are schema migrations, secrets, KMS keys, and external dependencies available during cold recovery?
- **RTO / RPO alignment**: Are measured recovery time and recovery point objectives aligned with system criticality?
- If restoration has NOT been tested in the current assessment scope, classify recovery assurance explicitly as `Unknown` / `Unverified` in the Coverage Statement and Residual Risk Register.

## 4. Runtime Contention, Deadlock & Saturation Resilience (`SEC-701..SEC-705`)

Availability and integrity fail together under isolate saturation or actor deadlocks. Audit for:
- **`SEC-701` Unbounded RPC Fetch:** Durable Object / Worker `stub.fetch()` or `container.fetch()` without `AbortSignal.timeout`, `AbortController`, or `Promise.race` deadline.
- **`SEC-702` Unsharded Global DO Hot-Keys:** `idFromName("global-...")` routing high-QPS traffic through a single serialized SQLite queue instead of FNV-1a sharded buckets.
- **`SEC-703` Uncoalesced Alarm Storage Reads:** Per-request `storage.getAlarm()` calls without an in-memory `alarmArmed` / `nextAlarmAt` cache.
- **`SEC-704` Raw-Pointer ABA Registries:** Rust `HashMap<usize, ...>` keyed by `Arc::as_ptr(...) as usize` without a `Weak<T>` ownership witness to prevent ABA reuse and leaked entries.
- **`SEC-705` Unbounded Coalescing / Condvar Waits:** Rust `Condvar::wait()` without `wait_timeout`, or JS/TS `inFlight` single-flight maps without caller-side deadline racing and `MAX_INFLIGHT` saturation caps.
