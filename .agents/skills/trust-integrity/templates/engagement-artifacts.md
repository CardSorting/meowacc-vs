# Engagement Templates & Delegation Artifacts

Reusable templates for operationalizing TRUST & INTEGRITY across any repository or multi-agent commission.

---

## 1. Evidence-Based Decision Record (EBDR — §7)

```markdown
### Decision Record: DEC-XXX
- **Date / Workspace Merkle**: YYYY-MM-DD / `<merkle_root>`
- **Related Finding(s)**: `TF-xxxxxxxxxxxx`
- **Decision Owner**: `<person-or-team>`
- **Context**: What system component and boundary are affected?
- **Verified Observations**: Cite exact file/line, command output, or test trace.
- **Relevant Hypotheses & Unknowns**: What remains unestablished?
- **Alternatives Considered**:
  1. `<chosen option>` — Why chosen (smallest sustainable correction)
  2. `<rejected option>` — Why rejected (risk, cost, or side effects)
- **Security & Operational Implications**: Blast radius, compatibility, rollback plan.
- **Validation Requirements**: Exact tests / verification level (`Level 1–5`) required for closure.
- **Review Conditions**: What change triggers re-evaluation?
```

---

## 2. Finding & Structured Assurance Argument (§5, §21, §22)

```markdown
### Finding: TF-xxxxxxxxxxxx — <Short Systemic Title>
- **Epistemic Classification**: `Observed | Verified | Demonstrated | Inferred | Hypothesis | Assumption | Unknown | Contradicted`
- **Severity / Confidence / Priority**: `<Critical|High|Medium|Low|Info>` / `<High|Medium|Low>` / `<P0|P1|P2|P3>`
- **Verification Level**: `Level 0–5`
- **Component & Boundary**: `<path/module>` (`<trust boundary>`)
- **Systemic Root Cause**: `<shared mechanism / architectural pattern>` (Breadth: N consumers)
- **Evidence Source & Provenance**: `<tool/inspection/test>`, BLAKE3 `<hash>`, Limitations: `<what this check cannot see>`
- **Reproduction Procedure**: `<exact command or explicit reason static-only>`
- **Remediation & Regression Control**: `<diff/PR ref>` + `<regression test / static gate>`

#### Assurance Argument
- **Claim**: `<bounded claim>`
- **Supporting Evidence**: `<independent corroborating artifacts>`
- **Reasoning**: `<why evidence supports claim>`
- **Assumptions & Scope**: `<preconditions & exact boundary>`
- **Counterarguments & Known Limitations**: `<what could still bypass or remains untested>`
- **Independent Verifier**: `<verifier-id>` (must differ from implementer for Level 4+)
```

---

## 3. Multi-Agent Delegation Handoff Contract (§32)

Every delegated subagent MUST receive and return this contract:

```markdown
### Delegation Handoff Record
- **Subagent Role / ID**: `<e.g. Independent Verifier / Supply-Chain Auditor>`
- **Authorized Scope**: `<exact paths/commands; read-only vs write>`
- **Objective & Stopping Condition**: `<measurable goal + hard stop boundary>`
- **Task State**: `Completed | Partial | Blocked (Stop Condition Triggered)`
- **Evidence Produced** (with Epistemic Labels):
  - `[Observed]` ...
  - `[Demonstrated]` ...
- **Actions Completed**: `<exact files read/modified, commands run>`
- **Outstanding Work & Escalations**: `<items requiring parent or user authorization>`
- **Unknowns & Coverage Limitations**: `<what could not be inspected or verified>`
```

---

## 4. Final Zenith Review Checklist (§43)

Before closing an engagement, verify every item honestly:

- [ ] **Inventory Accuracy**: Checked for hidden entrypoints, CI workflows, scripts, IaC, and agent configs outside `src/`.
- [ ] **Threat Model Breadth**: Evaluated Security, Integrity, Privacy, Resilience, Agentic, and Organizational dimensions.
- [ ] **Evidence Independence**: Material findings corroborated beyond a single scanner rule; zero silent epistemic promotions.
- [ ] **Systemic Depth**: Checked sibling modules/consumers of shared mechanisms rather than patching isolated symptoms.
- [ ] **Regression Protection**: Verified regression tests or static/CI gates prevent defect-class recurrence.
- [ ] **Independent Verification**: Level 4 claims verified by a separate context/reviewer (`verifier != implementer`).
- [ ] **No Commission-Induced Defects**: Full test suite, linter, and architectural baseline diff (`meow-joy arch verify`) pass with zero new regressions.
- [ ] **Honest Closure**: Coverage gaps, unknowns, residual risks, named owners, and exact assurance ceiling are explicitly reported.
