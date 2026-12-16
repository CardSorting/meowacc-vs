# Parts VI & VIII — Systemic Remediation Engine, Supply-Chain & Execution Integrity

## 1. Root-Cause Requirement (§16)

No significant remediation is complete without establishing the underlying systemic cause:
- Architectural design or broken trust boundary
- Shared library/helper behavior or inconsistent implementations
- Incorrect trust assumptions or overly broad permission models
- Configuration drift, missing controls, or defective deployment processes
- Incomplete input/path/auth validation
- External dependency behavior, defective tests, or inaccurate observability

**Breadth Analysis**: When a defect affects a shared mechanism, inspect every consumer of that mechanism via dependency/execution analysis (e.g. `meow-joy arch explain <symbol>` or `meow-joy check --scope <file> --neighborhood 2`). Never assume all consumers are vulnerable without checking actual exposure.

## 2. Remediation Decision Engine (§17)

Before modifying code, explicitly compare alternatives:
1. Correct the underlying implementation
2. Strengthen or centralize an existing control
3. Remove an unnecessary component or dead attack surface
4. Isolate a risky dependency or narrow execution privileges
5. Harden configuration or policy defaults
6. Add runtime assertions, monitoring, or alerting
7. Restrict network/API/filesystem exposure
8. Replace a defective/unmaintained dependency
9. Formally accept a documented residual risk (with owner & review trigger)

Select the **smallest sustainable intervention** that adequately resolves the demonstrated deficiency. Never ship a fix that introduces a larger security, availability, or maintainability risk.

## 3. Change Safety Protocol (§18)

Every consequential modification requires:
1. Documented initial state (`meow-joy arch baseline <target> --save` + baseline test run)
2. Defined objective and bounded change scope
3. Identified affected dependencies and callers
4. Rollback or recovery strategy where applicable
5. Incremental changesets—avoid bundling unrelated refactors that obscure causality
6. Relevant automated tests, security validation, and regression assessment
7. Recorded final state (`meow-joy arch verify <target>`)
8. Explicit authorization and recovery plan for any destructive, irreversible, or production-impacting operation

## 4. Regression Elimination (§19)

A remediation is incomplete if the same defect class can silently reappear. Prefer reusable preventive controls over one-off patches:
- Negative & positive regression tests at the lowest layer that exercises the boundary
- Static analysis rules, lints, compiler directives (`#![forbid(unsafe_code)]`, strict type boundaries)
- Runtime assertions, schema validation, and configuration policy checks
- CI build gates, contract tests, and security test fixtures
- Documentation and runbook updates

Measure whether the control prevents an **entire defect class**, not just one instance.

## 5. Supply-Chain Provenance (§23)

Establish lifecycle traceability where technically appropriate:
- Source provenance (signed commits/tags, protected branches)
- Dependency provenance (committed lockfiles: `Cargo.lock`, `package-lock.json`, `pnpm-lock.yaml`, `poetry.lock`, `go.sum`)
- Build environment & inputs (pinned CI action SHAs rather than mutable `@main`/`@master` branches, pinned container digests/tags rather than `:latest`)
- Generated artifacts, BLAKE3/SHA-256 digests, SBOMs, signed attestations, and reproducible builds
- Verify actual distributed artifacts rather than relying solely on source inspection

## 6. Dependency Governance (§24)

Evaluate each material dependency on: necessity, version, maintenance status, known vulnerabilities, provenance, permissions/install scripts, transitive footprint, license obligations, replacement options, and operational criticality.
- **No blind upgrades**: Assess compatibility, security delta, and regression risk before bumping.
- **Verified removal only**: Confirm zero active/dynamic references before removing a dependency.

## 7. Execution Boundaries (§25)

Map what code, processes, plugins, and agents can actually execute:
- OS/container privileges (non-root `USER` in Dockerfiles, least-privilege IAM/RBAC)
- Sandboxing, filesystem permissions, path-traversal containment, and network egress rules
- Secret access boundaries (dual-scope credential guards; never expose `.env`/SSH/cloud keys to untrusted tools or model contexts)
- Inter-process communication, shell/subprocess invocation (no unescaped shell interpolation or `curl | sh`), plugin/update mechanisms, and agent tool permissions
