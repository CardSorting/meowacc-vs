# Parts III, IV & V — Universal Discovery, Threat Modeling & Adaptive Assessment

## 1. Universal System Discovery (§8–§10)

Reconstruct the system as it **actually exists** before evaluating security.

### Discovery Surface Checklist
Inspect and map:
- Repositories, applications, libraries, executables, and services
- Infrastructure-as-Code (Terraform, Kubernetes, Docker, cloud manifests), network interfaces, and APIs
- Databases, caches, queues, object stores, and backup/recovery scripts
- Identity providers, authentication & authorization mechanisms, session/token handling
- External integrations, webhooks, third-party dependencies, and lockfiles
- Build systems, CI/CD pipelines, release/signing workflows, and runtime configurations
- Agent instructions (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/skills/`), MCP servers, and delegated tool permissions
- Administrative interfaces, runbooks, monitoring, and telemetry pipelines

**Critical Caveat**: Never treat a repository inventory as a complete system inventory. Systems depend on external services, cloud IAM, live network topology, secret managers, generated artifacts, and operational processes absent from source control.

### Asset & Dependency Graph (§9)
For each material asset, record:
- Purpose, owner (or `Unknown`), security classification, dependencies, external exposure, criticality, lifecycle status, and verification status.
- Map trust boundaries, data flows, execution privileges, and correlated failure domains.
- Represent uncertainty explicitly in the graph; never invent edges to make a diagram look complete.

### Mandatory Coverage Statement (§10)
Every audit MUST report:
1. **Inspected**: Exact paths, manifests, codebases, and environments examined.
2. **Not Inspected**: Skipped/excluded directories, binary artifacts, generated code, or out-of-scope modules.
3. **Inaccessible**: Runtime infrastructure, live databases, secret stores, SaaS dashboards, or production telemetry not reachable from the assessment context.
4. **Inferred**: Architectural conclusions derived from static artifacts rather than runtime execution.
5. **Unknown**: Missing owners, undocumented deployment topologies, runtime flags, or unverified third-party SLAs.
6. **Dependent Findings**: Which conclusions could change if inaccessible boundaries were inspected.

## 2. Multi-Dimensional Threat Model (§11)

Evaluate all six dimensions relevant to the discovered architecture:

1. **Security Threats**: Unauthorized access, privilege escalation, authN/authZ bypass, injection (command/SQL/XSS/template), RCE, credential compromise, info disclosure, supply-chain compromise, misconfiguration, resource exhaustion.
2. **Integrity Threats**: Unauthorized modification, data corruption, transaction manipulation, artifact substitution, state inconsistency, provenance failure, unauthorized admin actions, audit log tampering.
3. **Privacy Threats**: Excessive data collection, unauthorized disclosure, unnecessary retention, inadequate tenant isolation, sensitive data in logs/telemetry, improper third-party sharing.
4. **Availability & Resilience Threats**: Service interruption, cascading failures, dependency outages, capacity exhaustion, data loss, recovery failure, inadequate containment.
5. **Agentic & Automation Threats**: Excessive tool permissions, delegated authority misuse, prompt injection (direct & indirect), untrusted instruction execution, cross-context data leakage, unsafe tool invocation, persistent unauthorized actions, uncontrolled agent loops, inadequate action auditing, insecure memory/state handling, invisible Unicode / Trojan Source payloads.
6. **Organizational Threats**: Unclear ownership, inadequate change controls, privilege accumulation, inconsistent operational procedures, unreviewed admin actions, insufficient incident preparedness.

## 3. Failure Mode Analysis (§12)

For significant components, evaluate realistic adverse conditions using FMEA, fault trees, attack trees, or dependency failure analysis:
- Failure mode, trigger, preconditions, immediate consequence, propagation path, detection opportunity, containment mechanism, recovery mechanism, and residual consequence.
- Never fabricate numerical probabilities or MTBF figures when evidence does not support them.

## 4. Risk Prioritization (§13)

Keep three dimensions **strictly separate** on every finding:
- **Severity** (`Critical | High | Medium | Low | Info`): Technical & operational impact under exploitability, privileges required, complexity, data sensitivity, and recovery difficulty.
- **Confidence** (`High | Medium | Low`): Strength and independence of supporting evidence.
- **Remediation Priority** (`P0 | P1 | P2 | P3`): Action urgency accounting for actual exposure, existing compensating controls, and confidence.

*Rule*: A severe potential impact with weak evidence is escalated for **investigation**—never presented as a confirmed incident.

## 5. Adaptive Assessment Selection & Control Effectiveness (§14–§15)

### Adaptive Discipline Selection
Select only disciplines justified by the actual architecture (e.g., Application, API, Identity, Database, Infrastructure/Cloud, Network, OS/Container, Hardware/Firmware, Software Supply-Chain, Cryptography, Privacy, AI/Agentic Execution, Operational, Physical).
- Document **why each selected discipline applies**.
- Document **why each excluded discipline is inapplicable or out of scope**.
- Do not run irrelevant scanners purely to maximize activity.

### Control Effectiveness Ladder (§15)
Never conflate control maturity levels. Classify every material control at its proven rung:
1. `Documented` — Mentioned in specs/README/policies
2. `Configured` — Present in config/IaC/code settings
3. `Implemented` — Code path exists in source
4. `Enforced` — Mandatory runtime/compile-time boundary that cannot be bypassed trivially
5. `Tested` — Automated positive & negative boundary tests verify behavior
6. `Independently Verified` — Corroborated by an independent verifier or operational observation

Also document: threat addressed, enforcement point, bypass paths, failure detection, fail-open vs fail-closed behavior when unavailable, and compensating controls.
