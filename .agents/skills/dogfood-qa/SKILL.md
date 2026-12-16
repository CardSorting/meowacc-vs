---
name: dogfood-qa
description: >-
  Principal QA, evidence-driven product dogfooding, and risk-based regression
  economics discipline for MEOW-JOY. Use when auditing product reliability,
  reproducing user-facing defects, validating changes by blast radius,
  eliminating redundant or flaky tests, or verifying fixes without speculative
  bug hunting.
---

# MEOW-JOY Dog Food, QA & Regression Economics Skill

Evidence-driven product reliability and regression-economics discipline translating `MEOW-JOY`'s proven Repo Rot, CSR blast-radius, and Zenith mechanisms into maximum defect protection per unit of engineering effort.

## Non-Negotiable Rules

1. **Evidence over confidence**: Never report a suspected bug from source reading alone. Execute the real CLI/library workflow, capture observed vs expected output, and reproduce before classifying.
2. **Tests must earn their existence**: Every test must protect a distinct behavioral guarantee. Never duplicate the same assertion across Rust and shell scripts or add tests solely to inflate counts.
3. **Risk-proportionate validation**: Select the validation layer (Layers 1–5) from the actual blast radius of modified files. Fail safe to Layer 4 whenever change impact is uncertain.
4. **Root cause before patching**: Trace every confirmed defect to its originating module, check sibling code paths, and add the smallest single-source regression test in the right layer.
5. **Zero target-repo pollution**: Store external QA artifacts under `${MEOW_JOY_QA_DIR:-$HOME/.local/state/meow-joy/qa}`.

## Layered Validation Workflow (Risk-Based)

Run the impact-aware validator during active development:

```bash
# Auto-select layer from modified files (fails safe to Layer 4 if no git diff)
bash .agents/skills/dogfood-qa/scripts/validate-impact.sh --files src/plumbing/rot_healer.rs

# Or run an explicit layer (1=check, 2=scoped tests, 3=all tests, 4=clippy+tests, 5=release+self-audit)
bash .agents/skills/dogfood-qa/scripts/validate-impact.sh --layer 4
```

| Layer | Scope | Trigger |
| :---: | :--- | :--- |
| **1** | `cargo check --all-targets` (or `bash -n` for shell-only) | Active inner-loop edits, pure doc/script edits |
| **2** | Scoped test binary (`--lib` + library suites OR `cli_contract_tests`) | Isolated domain/plumbing or leaf UI/CLI (`blast=0`) edits |
| **3** | Full `cargo test` (unit + integration + regressions + CLI contracts + self-audit) | Cross-zone `core` / `infrastructure` changes |
| **4** | `cargo clippy --all-targets -- -D warnings` + full `cargo test` | High-blast contracts (`models.rs`, `rot_healer.rs`, `path_utils.rs`, `code_types.rs`, `interfaces/mod.rs`, `Cargo.toml`) or uncertain impact |
| **5** | Layer 4 + `cargo build --release` + release Zenith self-audit | Release readiness (`main` / tags / pre-release sign-off) |

## Cross-Workspace Test Suite Sweeper & Consolidator

Audit one or more workspaces for test duplication, overlapping guarantees, flakiness hazards, and safe consolidation opportunities:

```bash
# Mode A (Dry-Run default — read-only across 1..N workspaces)
meow-joy sweep scan /path/to/repo1 /path/to/repo2

# Mode B (Controlled apply — requires explicit --proposal or --apply-safe; saves atomic rollback snapshot)
meow-joy sweep apply /path/to/repo --apply-safe --verify
meow-joy sweep rollback <snapshot_id>

# Record hash-validated exceptions in the Regression Knowledge Corpus
meow-joy sweep reject /path/to/repo --proposal <proposal_id> --reason "Distinct contract boundary"
meow-joy sweep history /path/to/repo

# Non-destructive Versioned Docs & Visuals Archive Sweeper (archives & seals, NEVER deletes)
meow-joy visual sweep /path/to/repo            # Dry-run preview
meow-joy visual sweep /path/to/repo --apply    # Archive into .meow-joy-archive + SEAL.json + read-only
meow-joy visual verify-archive /path/to/repo   # Verify BLAKE3 digests, Merkle root & read-only seal
```

## Full Dogfood & External Repo Verification

Run the portable zero-dependency dogfood runner for release sign-off or real-world external repository auditing:

```bash
bash .agents/skills/dogfood-qa/scripts/run-dogfood-suite.sh --release --extra-repo /path/to/repo
```

## Defect-to-Regression Protocol

When a real defect is discovered:
1. Reproduce via real execution and log in the QA Evidence Ledger ([evidence-ledger-template.md](./references/evidence-ledger-template.md)).
2. Isolate the root cause and fix it at the originating layer.
3. Add **one** minimal, deterministic regression test at the lowest layer that genuinely exercises the failing boundary (unit -> library regression -> CLI contract).
4. Record the defect mechanism and its single-source test in [regression-corpus.md](./references/regression-corpus.md).
5. Re-run the original reproduction and appropriate validation layer.

## References

- [Regression Knowledge Corpus](./references/regression-corpus.md)
- [ROT-to-QA Architecture Mapping](./references/rot-to-qa-architecture.md)
- [Product Workflow & Edge-Case Matrix](./references/workflow-matrix.md)
- [QA Evidence Ledger Schema & Severity Rubric](./references/evidence-ledger-template.md)
