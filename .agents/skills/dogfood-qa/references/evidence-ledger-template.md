# QA Evidence Ledger Schema & Severity Rubric

## Classification Categories (Strict Separation)

- **Confirmed Defect:** Observed failure reproduced via real execution against documented or implemented requirements.
- **Reproducible Intermittent Defect:** Observed failure triggered under documented race/timing/environmental conditions.
- **Verified Regression:** Previously passing behavior broken by a newer change.
- **Potential Reliability Risk (Unconfirmed):** Code-level concern not yet reproduced end-to-end; never promoted to Confirmed Defect without reproduction.
- **Informational / Scope Limitation:** Out-of-scope behavior or improvement opportunity.
- **Environmental Limitation:** Verification blocked by missing credentials, OS/platform, or external dependencies.

## Severity Classification

| Severity | Definition |
| :---: | :--- |
| **P0 — Critical** | Product-wide failure, source/data corruption or loss, or crash preventing essential operation. |
| **P1 — High** | Essential workflow broken, silent false-pass on misconfiguration, or major false-positive/false-negative defect. |
| **P2 — Moderate** | Significant functional degradation, inconsistent rule enforcement, or broken secondary workflow. |
| **P3 — Low** | Minor defect (formatting noise, edge-case false positive) that does not materially block operation. |
| **P4 — Informational** | Documented scope boundaries, observations, or unconfirmed risks. |

## Required Finding Entry Template

```markdown
### `MJ-QA-NNN` — <Concise Title>
- **Severity:** P0 | P1 | P2 | P3 | P4
- **Classification:** Confirmed Defect | Verified Regression | Informational | ...
- **Affected Feature:** <CLI command / library API / module>
- **Expected Behavior:** <Grounded in implementation or user contract>
- **Observed Behavior:** <Exact captured stdout, stderr, exit code, or file diff>
- **Reproduction Procedure:** <Minimal deterministic command/fixture>
- **Reproduction Status:** Deterministic | Intermittent | Not Reproduced
- **Supporting Evidence:** <Log path, JSON output, or command transcript>
- **Relevant Files:** <Clickable file links with line ranges>
- **Root-Cause Assessment:** <Verified originating mechanism; state explicitly if incomplete>
- **Correction Implemented / Recommended:** <Minimal principled fix>
- **Verification Performed:** <Re-run of original repro + dependent workflows>
- **Regression Results:** <Automated test names & pass output>
- **Remaining Uncertainty:** <Explicitly state `None` or remaining unverified surface>
```
