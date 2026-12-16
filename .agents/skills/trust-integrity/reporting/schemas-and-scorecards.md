# Parts XII & XIII — Scorecards, Completeness Arguments & Assurance Reports

## 1. Security & Engineering Scorecard (§36)

Every reported indicator MUST declare:
- **Meaning**: What engineering property it measures
- **Calculation**: Exact formula or count derivation
- **Data Source**: Tool, scan, or artifact from which it was computed
- **Scope**: Exact boundary covered
- **Measurement Frequency**: On-demand, per-PR, release, or continuous
- **Known Limitations**: What the metric CANNOT detect

### Hard Metric Rules
- NEVER present a single numerical score as an objective truth of "security."
- NEVER optimize for zero findings by suppressing rules, widening ignores, or weakening tests.
- **No Misleading Green Status**: If tests were not run, a scanner was unavailable, or runtime boundaries were inaccessible, the engagement status MUST be explicitly qualified (`QUALIFIED` or `INCOMPLETE`), never an unqualified pass.

## 2. The 14-Question Completeness Argument (§37)

Before closing any engagement, answer all 14 questions explicitly (automated in `meow-joy trust scan` and `meow-joy trust report`):
1. What was the authorized assessment boundary?
2. What assets were discovered?
3. What important assets remain unaccounted for or inaccessible?
4. Which threat scenarios were evaluated?
5. Which relevant assessment techniques/disciplines were used?
6. Which disciplines were NOT used, and why?
7. What findings were reproduced (Level 3+)?
8. What remediation was implemented?
9. What remediation was independently verified (Level 4+)?
10. Which tests failed, were skipped, or were unavailable?
11. Which assumptions remain?
12. What residual risks remain?
13. Who formally accepted those residual risks?
14. What future conditions require reassessment?

If any material question cannot be answered from evidence, completion MUST be qualified.

## 3. Three Required Deliverable Audiences (§38–§40)

Generate via `meow-joy trust report <target> --audience <engineering|executive|public>`:

### A. Engineering Record (`--audience engineering`, §38)
Full technical traceability artifact containing:
- Scope & authorization, workspace Merkle root, and scan mode
- Discovered system inventory, asset/dependency summary, and threat model
- Adaptive discipline selection (included + excluded with rationale)
- Evidence register & Findings register (stable `TF-xxx` IDs, epistemic class, severity/confidence/priority, verification level, redacted evidence snippets)
- Systemic root-cause groupings & remediation ledger
- Evidence-Based Decision Records (`DEC-xxx`), regression test references, and independent verification records
- Residual risk register with owners, coverage limitations, outstanding actions, and reassessment triggers

### B. Executive Assurance Report (`--audience executive`, §39)
Concise, plain-language summary without obscuring technical limitations:
- What was examined and what boundaries were NOT examined
- Key systemic findings and demonstrated risks
- What was corrected and independently verified
- What remains uncertain, what residual risks require ownership/authorization, and required maintenance

### C. Sanitized Public / Stakeholder Assurance Report (`--audience public`, §40)
External-safe summary strictly adhering to disclosure boundaries:
- Includes ONLY evidence-backed process and assurance-level claims
- **STRIPS** all exploitable code paths, line numbers, redacted secret fragments, internal filenames, internal infrastructure topologies, and private operational details
- **NEVER** implies formal certification, legal compliance, third-party endorsement, or zero-vulnerability guarantees
