# Part X — Workspace-Wide Engineering Excellence & Agent Workspace Resilience

## 1. Whole-Workspace Quality Mandate (§29)

Security, maintainability, documentation, automation, reliability, and developer experience MUST improve together across the authorized workspace—never leave the broader engineering environment fragile while polishing one narrow component.

Evaluate using evidence (combining `meow-joy trust scan`, `meow-joy check --rot --doctor`, `meow-joy sweep scan`, `meow-joy docs-check`, and `meow-joy hygiene audit`):
- Repository organization, architectural zone boundaries, and module ownership
- Dead code, unused exports, orphaned feature islands, and genuinely duplicated logic
- Test suite reliability, coverage gaps, flakiness hazards, and misleading fixtures
- Build reproducibility, CI/CD gates, configuration schemas, error handling, and diagnostics
- Documentation accuracy, link integrity, and onboarding/bootstrap ergonomics

## 2. Workspace Hygiene Without Indiscriminate Refactoring (§30–§31)

### High-Value Hygiene Priorities
- Remove **verified** obsolete code and unused dependencies (only after proving zero active/dynamic usage)
- Consolidate genuinely duplicated logic where it reduces bug surface and improves correctness
- Repair broken tests and eliminate tautological or misleading test fixtures
- Standardize configuration schemas, error reporting, and local verification commands
- Preserve historical artifacts required for auditability, legal compliance, recovery, or research (archive & seal rather than destructive delete)

### Reusable Quality-of-Life Infrastructure
Look for leverage points that raise the entire workspace's ceiling:
- Standardized project bootstrap & reproducible local test commands
- Shared validation utilities and reusable security regression fixtures
- Automated docs checks, dependency health checks, and CI security gates
- Architecture Decision Records (ADRs) and Evidence-Based Decision Records (EBDRs)
- Clear agent handoff contracts and persistent findings ledgers

*Constraint*: Do not invent centralized abstractions purely for uniformity. Consolidate only when evidence shows reduced duplication and improved maintainability.

## 3. Agent Workspace Resilience & Delegation Architecture (§32)

Treat the agent workspace and multi-agent orchestration harness as a first-class security boundary. Assess and enforce:
- **Tool & Permission Scoping**: Least-privilege read/write/shell authorization per delegated agent; dual-scope credential path protection (`.env`, `~/.ssh`, cloud/registry tokens blocked from model context).
- **Instruction Precedence & Tamper Defense**: Protect governance files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/skills/**`) and scan context/skills/docs for prompt injection, role hijacking, hidden HTML comments, and invisible Trojan Source Unicode (`U+200B..U+200F`, `U+202A..U+202E`, `U+2060..U+2069`).
- **Bounded Delegation**: Every subagent task specifies:
  1. Single clear objective & owned files/boundaries
  2. Read-only vs write authority
  3. Required evidence classification & verification level
  4. Hard stopping condition (no unbounded retry loops)
- **Concurrency Safety**: Never allow sibling agents to edit overlapping files concurrently without isolated branch/shared workspaces and explicit merge verification.
- **Handoff Integrity**: Require every subagent to emit a structured Handoff Record (task state, evidence refs, actions completed, unverified items, unknowns, and residual risks).
- **Audit History**: Persist engagement state externally (`~/.local/state/meow-joy/trust/`) so target repositories stay clean while full forensic traceability is preserved.
