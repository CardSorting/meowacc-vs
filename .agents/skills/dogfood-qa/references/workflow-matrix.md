# MEOW-JOY Product Workflow & Edge-Case Matrix

Use this matrix during exploratory dogfooding to ensure complete user-journey coverage rather than isolated component checks.

## 1. CLI Startup, Arguments & Error Handling
- `--version`, `--help`, subcommand `--help`
- Global flags (`--no-cache`, `--cache-dir`, `--state-dir`) placed both before and after subcommands
- Invalid `--theme`, nonexistent target directory, **file passed as target** (must error, never exit 0)
- Empty directory target
- Syntactically invalid `stability.config.json` (must return parse error, never silently fall back)
- `--scope` matching valid files (with `./` prefix, multiple comma-separated paths, `--neighborhood 0|1|2`) vs unmatched `--scope` (must error, never silently pass)
- Exit code contract: `0` pass/clean, `1` blocking violations or runtime error, `2` usage / invalid input error

## 2. `check` Command — Audit, Repo Rot & StabilityDoctor
- All 4 themes (`strict`, `relaxed`, `safety`, `zenith`) and `--rot-local` downgrade behavior
- All 5 formats (`text`, `compact`, `json`, `sarif` 2.1.0 schema, `github` annotations) plus `--json` shorthand, `--rot`, and `--doctor`
- Every `SPI-xxx` rule (`100`, `101`, `102`, `103`, `105`, `106`, `109`, `112`, `113`, `114`, `115`, `116`, `201`, `203`, `205`, `206`, `207`, `303`)
- Bypass directives (`@joyzoning-bypass`, `@joyzoning-ignore SPI-xxx`) across BOTH architectural and Repo Rot rules with `bypassedCount` accounting
- Language coverage: JS, TS, TSX/JSX, NodeNext `.js`/`.mjs`/`.cjs`/`.jsx`, Rust (`mod.rs` trees, `#[cfg(test)]`, grouped/multiline `use crate::{...}`), Python, Go
- Barrel chains: `export * from`, `export { a as b } from`, `export * as ns from`
- Multi-byte UTF-8 (emoji, CJK), CRLF line endings, binary/invalid UTF-8 files, syntactically broken files

## 3. `heal` Command — Headers & Unused Imports
- Default mode (headers), `--headers`, `--rot`, `--headers --rot`, `--dry-run`, `--json`
- Header stamping on shebang scripts (with and without trailing newline), YAML frontmatter, existing misaligned headers, and files whose **executable code** contains `"[LAYER: ...]"`
- Unused import pruning on named, aliased, default, namespace (`* as ns`), `Default, * as ns`, `import type`, inline `type`, multiline imports with `//` and `/* */` comments, and CRLF files
- Post-heal `oxc_parser` validity, idempotency on repeat runs, and cache coherence on subsequent `check`

## 4. `zenith` Command — Bounded Convergence Loop
- `start`, `observe` (`--target`, `--tests-passed true|false`, `--summary`), `status`, `list`, `finish`
- Duplicate `start` on an active session (must error to prevent silent history loss)
- Invalid/path-traversal session IDs (`../evil`) and corrupted session JSON handling
- Verdicts: `STOP_ZENITH_REACHED`, `CONTINUE_ESCALATE`, `CONTINUE_REGRESSION`, `HALT_ROLLBACK` (consecutive unchanged regressions), `HALT_OSCILLATION` (`A -> B -> A` state revert), `HALT_STALLED`, `HALT_MAX_PASSES`, `STOP_GRAVITY_EXHAUSTED`
- `--deep` mode on already-clean repositories
- `MEOW_JOY_STATE_DIR` and `MEOW_JOY_CACHE_DIR` environment variables

## 5. `explain` Command & Incremental Cache
- All 19 documented codes (`SPI-100`..`SPI-303`, `ZENITH`), case-insensitivity, unknown code exit `2`
- Cold -> warm 100% cache hit -> file edit / `heal` / `stability.config.json` invalidation -> zero target repo pollution
