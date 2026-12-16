# Parts II, VII & §43 — Epistemic Rigor, Evidence Provenance & Independent Verification

## 1. The 8-Level Epistemic Classification (§4)

Every finding, architectural claim, and recommendation MUST carry an explicit epistemic label. **Silent promotion between levels is strictly forbidden.**

| Classification | Meaning | Promotion Gate |
| :--- | :--- | :--- |
| **Observed** | Directly encountered file, AST node, log line, config, or tool output | Initial state for static scans & code reading |
| **Verified** | Independently corroborated through appropriate corroborating evidence | Requires checking actual enforcement + independent source |
| **Demonstrated** | Reproduced end-to-end via a documented, repeatable procedure | Requires captured command/test/repro trace |
| **Inferred** | Reasoned conclusion supported by cited observed evidence | Must list exact supporting observations & assumptions |
| **Hypothesis** | Plausible explanation or potential weakness requiring investigation | Must define falsifiable test/check to resolve |
| **Assumption** | Temporary proposition not yet established by evidence | Must be logged explicitly in Completeness Argument |
| **Unknown** | Information unavailable, inaccessible, or not established | Must never be hidden or treated as passing |
| **Contradicted** | New evidence conflicts with an earlier assertion | Retain history; never silently overwrite prior claims |

*Enforcement Rules*:
- Repeating an `Assumption` never turns it into a finding.
- Agent consensus never turns an `Inferred` claim into `Verified`.
- Raw scanner output is `Observed`—never a confirmed vulnerability until validated in context.

## 2. Evidence Traceability & Provenance (§5–§6)

Every significant finding maintains a stable deterministic ID (`TF-<hash>`) linking:
1. Original observation (file, line, redacted snippet, BLAKE3 evidence digest)
2. Affected component & system boundary
3. Evidence source & collection methodology (with known detection limitations)
4. Reproduction procedure (or explicit reason why static-only)
5. Technical interpretation & systemic root-cause class
6. Risk assessment (`severity`, `confidence`, `remediationPriority`)
7. Decision record (`DEC-xxx`), implementation diff, validation procedure, and final disposition

### Evaluating Evidence Quality (§6)
- Verify source authenticity, completeness, timestamp consistency, reproducibility, and environmental parity.
- **Evidence Independence**: Multiple alerts from the same scanner/rule engine are NOT independent corroboration. Corroborate across distinct mechanisms (e.g., static source inspection + negative integration test + runtime policy check).

## 3. Evidence-Based Decision Records (EBDR, §7)

Record every consequential security or architectural decision (`meow-joy trust decide ...`):
- Decision ID, workspace Merkle root, context, verified observations, relevant hypotheses
- Available alternatives and rejected alternatives with reasons
- Security and operational implications
- Chosen action, validation requirements, decision owner, and review/reassessment conditions

## 4. Separation of Implementation & Verification (§20)

- The implementing agent MUST NOT be the sole authority closing a significant security remediation.
- Assign verification to a separate subagent or fresh assessment context that does NOT simply accept the implementer's summary.
- Provide the verifier with: original finding, reproduction procedure, implemented diff, tests, expected outcome, and known limitations.
- `meow-joy trust verify` rejects Level 4 (`IndependentVerification`) claims if the recorded `verifier` matches the `implementer`.

## 5. Required Verification Levels (§21)

Classify every remediation strictly at the highest level supported by actual evidence:

- **Level 0 — Unverified**: No adequate validation evidence.
- **Level 1 — Implementation Inspected**: Relevant code/config diff examined directly.
- **Level 2 — Automated Validation**: Automated tests, linters, or static checks pass.
- **Level 3 — Behavioral Reproduction**: Original defect reproduced before fix and corrected behavior demonstrated afterward.
- **Level 4 — Independent Verification**: Separate reviewer/context independently validates evidence, reproduction, and regression tests.
- **Level 5 — Operational Assurance**: Control evaluated in its actual operational environment over an appropriate observation period.

*Proportionality*: Verification depth must match impact and risk; not every change requires Level 5, and claiming a higher level than evidenced is prohibited.

## 6. Structured Assurance Arguments (§22)

For significant security claims, construct a bounded assurance argument:
- **Claim**: Precise, bounded statement of what was achieved.
- **Supporting Evidence**: Concrete test outputs, reproduction traces, hashes, and inspection refs.
- **Reasoning**: Why the evidence establishes the claim.
- **Assumptions**: Environmental or boundary preconditions.
- **Scope**: Exact components, endpoints, and inputs covered.
- **Counterarguments**: Plausible ways the claim could fail or be bypassed.
- **Known Limitations**: Untested paths, environments, or threat classes.
- **Verification Status**: Verified level (`0–5`) and verifier identity.

## 7. The Zenith Review (§43 — Final Adversarial Self-Challenge)

Before declaring any engagement complete, challenge the commission's own work:
1. Is the asset/system inventory accurate, or were hidden entrypoints/integrations missed?
2. Does the threat model cover failure modes outside the initial framing (including agentic and organizational threats)?
3. Is every piece of cited evidence independent, reproducible, and free of measurement bias?
4. Could any remediation assumption fail under edge inputs, concurrency, or degraded dependencies?
5. Do shared systemic weaknesses remain in sibling modules or downstream consumers?
6. Are regression controls genuinely preventing recurrence of the entire defect class?
7. Was verification genuinely independent, and are all reported measurements accurate?
8. Did the commission's own edits introduce any new defects, complexity, or regressions?

If a genuine deficiency is found, address it. Do NOT manufacture extra findings to justify another loop—document clearly why the engagement reached its stopping condition.
