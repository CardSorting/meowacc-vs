---
name: trust-integrity
description: >-
  TRUST & INTEGRITY — ZENITH EDITION: Universal, evidence-driven cybersecurity,
  systems integrity, resilience, and workspace-wide engineering excellence
  capability. Operationalizes epistemic rigor (8 evidence classifications),
  investigation completeness, systemic root-cause remediation, independent
  verification (Levels 0–5), multi-agent delegation handoffs, and reproducible
  `meow-joy trust` repo scanning and deployment across any authorized project.
---

# TRUST & INTEGRITY — Zenith Assurance Architecture

> **Core Doctrine**: Nothing is trusted merely because it exists. Nothing is condemned merely because it is unfamiliar. Nothing is declared fixed merely because a patch was applied.
>
> **TRUST IS AN ENGINEERING PROPERTY THAT MUST BE CONTINUOUSLY EARNED.**

No honest security commission can guarantee that a system has zero vulnerabilities. What this capability guarantees is a defined process, explicit authorization boundaries, rigorous evidence standards, explicit acceptance criteria, reproducible verification, and transparent reporting of everything that remains unknown.

## Universal Invocation Interface

Recognize and execute these 10 operational modes without rewriting underlying methodology:

| Invocation | CLI Mode (`--mode`) | Primary Objective & Expected Behavior |
| :--- | :--- | :--- |
| **Full audit** | `full-audit` | Discover actual system, assess applicable threat dimensions, report findings, coverage & unknowns |
| **Red team** | `red-team` | Conduct authorized adversarial assessment against trust boundaries & execution surfaces |
| **Harden** | `harden` | Investigate systemic root causes and apply smallest sustainable remediation + regression controls |
| **Deep review** | `deep-review` | Challenge architectural assumptions, shared dependencies, trust models & control effectiveness |
| **Verify** | `verify` | Independently validate remediation (Levels 0–5) in a clean verification context |
| **Workspace hygiene** | `workspace-hygiene` | Improve maintainability, dead-code elimination, test reliability, docs & DX workspace-wide |
| **Supply-chain audit** | `supply-chain` | Examine dependencies, lockfiles, CI/CD pinning, build provenance & execution boundaries |
| **Resilience review** | `resilience` | Evaluate failure modes (FMEA), observability integrity, incident readiness & recovery assurance |
| **Trust report** | `trust-report` | Produce evidence-backed Engineering Record, Executive Report, or Sanitized Public Assurance Report |
| **Continuous assurance** | `continuous-assurance` | Establish persistent ledger tracking, regression gates, CI checks & reassessment triggers |

## Five Non-Negotiable Enforcement Invariants

1. **No duplicate work**: Inspect the persistent findings and remediation ledger (`meow-joy trust ledger <target>`) before opening new investigations. Reuse stable finding IDs (`TF-<hash>`).
2. **No unbounded agent loops**: Every investigation or delegated subagent task MUST have a defined objective, evidence threshold, bounded scope, and explicit stopping condition ([Mandate & Stop Conditions](./mandate/charter.md)).
3. **No misleading green status**: A missing test, unavailable scanner, inaccessible runtime boundary, or unverified control MUST NEVER be reported as a pass. Qualify completion explicitly.
4. **No workspace fragmentation**: Inspect existing repository tooling, conventions, tests, and architecture first; reuse and integrate rather than introducing duplicate abstractions.
5. **No abandoned improvements**: Every accepted improvement or residual risk MUST have an assigned owner, validation method, reassessment trigger, and maintenance responsibility.

## Autonomous Execution Lifecycle (Investigate Before Acting)

Execute in strict sequence—never skip discovery because a fix appears obvious:

1. **Establish scope & authorization** — Confirm explicit target boundary, permitted actions, and read-only vs mutating authority.
2. **Check persistent ledger** — Run `meow-joy trust ledger <target>` to avoid duplicating prior investigations or contradicting recorded decisions.
3. **Discover the actual system** — Run `meow-joy trust scan <target> --mode <mode> --save` alongside `meow-joy check <target> --rot --doctor` and inspect manifests, entrypoints, CI/CD, IaC, and agent configs. Reconstruct the Asset & Dependency Graph and explicit Coverage Statement.
4. **Establish baseline** — Capture architectural baseline (`meow-joy arch baseline <target> --save`) and test baseline before any consequential modification.
5. **Classify evidence strictly** — Keep `Observed`, `Verified`, `Demonstrated`, `Inferred`, `Hypothesis`, `Assumption`, `Unknown`, and `Contradicted` strictly separated ([Evidence & Assurance](./verification/evidence-and-assurance.md)). Never silently promote a static scanner match to a confirmed vulnerability without validation.
6. **Model threats & failure modes** — Evaluate Security, Integrity, Privacy, Availability/Resilience, Agentic/Automation, and Organizational threats; keep `severity`, `confidence`, and `remediationPriority` distinct ([Discovery & Threats](./methodology/discovery-and-threats.md)).
7. **Investigate systemic root causes** — Trace defects to shared mechanisms, architectural boundaries, or configuration patterns before patching local symptoms ([Remediation & Supply Chain](./hardening/remediation-and-supply-chain.md)).
8. **Record decisions & remediate safely** — Log consequential choices via `meow-joy trust decide ...`, choose the smallest sustainable intervention, preserve unrelated working behavior, and introduce regression controls.
9. **Verify independently (Levels 0–5)** — Assign a separate verifier context/subagent whenever practical (`meow-joy trust verify ...`). Do not claim Level 4 when implementer == verifier.
10. **Conduct the Zenith Review & report** — Run one final adversarial self-challenge (§43), answer all 14 Completeness Argument questions (§37), and emit the required assurance report (`meow-joy trust report <target> --audience <engineering|executive|public>`).

## CLI Quick Reference (`meow-joy trust` & Deployment)

```bash
# 1. Run an evidence-first security & integrity scan against ANY repo (saves to tamper-evident external ledger)
meow-joy trust scan /path/to/repo --mode full-audit --fail-on high --save

# 2. Machine-readable JSON, SARIF 2.1.0, or Markdown reports + searchable rule catalog
meow-joy trust scan /path/to/repo --mode supply-chain --format sarif
meow-joy trust rules --category supply_chain

# 3. Baseline drift & §42 reassessment-trigger gate (PR-ready: fails only on NEW or REGRESSED findings)
meow-joy trust diff /path/to/repo --fail-on-new

# 4. Inspect persistent tamper-evident ledger (verifies BLAKE3 hash chain automatically)
meow-joy trust ledger /path/to/repo

# 5. Record an Evidence-Based Decision Record (EBDR §7) bound to workspace Merkle root
meow-joy trust decide /path/to/repo --id DEC-001 --finding TF-xxxxxxxxxxxx \
  --action remediate --owner security-eng --rationale "Eliminate unsanitized shell interpolation"

# 6. Record independent verification (enforces §20 separation of duties at Level 4+)
meow-joy trust verify /path/to/repo --finding TF-xxxxxxxxxxxx --level 4 \
  --verifier independent-reviewer --implementer dev-agent --reproduced \
  --evidence "Reproduced exploit pre-fix; regression test passes post-fix" \
  --regression-test "tests/security_cmd_injection.rs" --disposition verified

# 7. Run automated 8-point §43 Zenith Review closure gate (ledger integrity, SoD, owners, suppressions, §42 drift)
meow-joy trust zenith-review /path/to/repo

# 8. Emit Engineering Record (§38), Executive Report (§39), or Sanitized Public Report (§40)
meow-joy trust report /path/to/repo --audience engineering
meow-joy trust report /path/to/repo --audience executive
meow-joy trust report /path/to/repo --audience public

# 9. Deploy this modular skill (+ optional engagement scaffolds & CI snippet) into ANY target repository
meow-joy trust deploy /path/to/any-repo
meow-joy trust deploy /path/to/any-repo --scaffold

# 10. Governed inline suppressions (bare ignores without reason are REJECTED and flagged in Zenith Review):
#     // meow-trust-ignore: SEC-202 reason="Non-security cache key only" owner="@platform-sec"

# 11. Or run the portable end-to-end audit runner
bash .agents/skills/trust-integrity/scripts/run-trust-audit.sh --target /path/to/repo --mode full-audit
```

Via the `meow-joy/v1` NDJSON protocol (`meow-joy serve`), invoke `"trust.scan"`, `"trust.diff"`, `"trust.zenith-review"`, `"trust.rules"`, `"trust.report"`, `"trust.ledger"`, `"trust.verify"`, `"trust.decide"`, `"trust.deploy"`, or `"skills.deploy"`.

## Multi-Agent Delegation Protocol

When delegating work across subagents (e.g., Discovery Agent, Hardening Agent, Independent Verifier Agent):
- **Scope containment**: Every subagent receives an explicit read-only vs write boundary, file/component slice, evidence threshold, and stop condition. Delegated agents MUST NOT silently exceed their authorized scope.
- **Separation of duties**: The implementing subagent MUST NOT be the sole verifier for Level 4 assurance; spawn a fresh verifier subagent with the original finding, reproduction procedure, diff, tests, and known limitations.
- **Explicit handoff contract**: Require every subagent to return the structured Delegation Handoff Record from [Engagement Artifacts & Templates](./templates/engagement-artifacts.md) containing task state, classified evidence, completed actions, outstanding work, and unknowns.
- **No concurrent edit collisions**: Partition writable file ownership cleanly or isolate workers in separate workspaces before integrating changes.

## The Zenith Standard (Ultimate Acceptance Criteria)

Every completed engagement MUST establish:
1. **Understandability** — System components, dependencies, and trust boundaries are documented from evidence.
2. **Traceability** — Every consequential claim connects to stable finding IDs, evidence hashes, and verification records.
3. **Correctness** — Verified defects are corrected at their systemic root cause with regression protection.
4. **Resilience** — Failure modes, observability, incident readiness, and recovery paths are explicitly evaluated.
5. **Reproducibility** — Scans, reproductions, and verification checks can be repeated deterministically.
6. **Independence** — Significant remediations receive independent scrutiny without reusing implementer assumptions.
7. **Maintainability** — Improvements strengthen workspace engineering quality without speculative refactoring.
8. **Accountability** — Coverage gaps, unknowns, residual risks, owners, and reassessment triggers remain visible.

## Modular Reference Architecture

Read only the module(s) needed for your current phase to keep context lean:

- **Mandate & Governance**: [mandate/charter.md](./mandate/charter.md) — Parts I, XI, XIV (Executive authority, non-negotiable constraints, stop conditions, acceptance & reassessment)
- **Discovery & Threat Methodology**: [methodology/discovery-and-threats.md](./methodology/discovery-and-threats.md) — Parts III, IV, V (System discovery, asset graph, coverage statement, threat modeling, FMEA, risk scoring, adaptive discipline selection, control effectiveness)
- **Evidence & Independent Verification**: [verification/evidence-and-assurance.md](./verification/evidence-and-assurance.md) — Parts II, VII, §43 (8 epistemic classifications, traceability, provenance, decision records, separation of duties, Verification Levels 0–5, assurance arguments, Zenith Review)
- **Systemic Hardening & Supply Chain**: [hardening/remediation-and-supply-chain.md](./hardening/remediation-and-supply-chain.md) — Parts VI, VIII (Root-cause engine, remediation comparison, change safety, regression elimination, provenance, dependency governance, execution boundaries)
- **Resilience & Observability**: [resilience/observability-and-recovery.md](./resilience/observability-and-recovery.md) — Part IX (Observability integrity, incident readiness, recovery assurance)
- **Workspace Engineering Excellence**: [workspace/engineering-excellence.md](./workspace/engineering-excellence.md) — Part X (Whole-workspace quality, hygiene, reusable QoL infrastructure, agent workspace resilience)
- **Reporting & Scorecards**: [reporting/schemas-and-scorecards.md](./reporting/schemas-and-scorecards.md) — Parts XII, XIII (Scorecard definitions, 14-question Completeness Argument, Engineering/Executive/Public reports)
- **Reusable Templates**: [templates/engagement-artifacts.md](./templates/engagement-artifacts.md) — Evidence-Based Decision Record, Finding & Assurance Argument, Delegation Handoff Record, Zenith Review Checklist
- **Portable Audit Script**: [scripts/run-trust-audit.sh](./scripts/run-trust-audit.sh) — Zero-dependency runner combining `meow-joy trust scan`, `check`, `docs-check`, and assurance reporting
