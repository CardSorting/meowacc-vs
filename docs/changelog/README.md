<!-- [LAYER: UI] -->
# MEOWACC-VS Changelog Directory

This directory breaks down [`CHANGELOG.md`](../../CHANGELOG.md) into modular, autorolling release and commit-era slices. For the full forensic commit-by-commit log, see [`docs/history/COMPLETE-GIT-CHRONICLE.md`](../history/COMPLETE-GIT-CHRONICLE.md).

<!-- AUTOROLL:START -->
## Changelog Slices

| Slice | Scope | Entries |
|---|---|---:|
| [`unreleased.md`](unreleased.md) | Unreleased | 1 |
| [`0.1.9.md`](0.1.9.md) | v0.1.9 | 3 |
| [`0.1.8.md`](0.1.8.md) | v0.1.8 | 2 |
| [`0.1.6-0.1.7.md`](0.1.6-0.1.7.md) | v0.1.6 & v0.1.7 | 3 |
| [`0.1.4-0.1.5.md`](0.1.4-0.1.5.md) | v0.1.4 & v0.1.5 | 4 |
| [`0.1.2-0.1.3.md`](0.1.2-0.1.3.md) | v0.1.2 & v0.1.3 | 3 |
| [`0.1.0.md`](0.1.0.md) | v0.1.0 | 2 |
<!-- AUTOROLL:END -->

## Autorolling Workflow

- Add new changes to [`unreleased.md`](unreleased.md) under `### Security & Hardening`, `### Added`, `### Changed`, or `### Fixed`.
- Run `npm run docs:roll` to synchronize root [`CHANGELOG.md`](../../CHANGELOG.md) and [`README.md`](README.md).
- Run `node scripts/docs-roll.mjs --release <version>` to roll [`unreleased.md`](unreleased.md) into `docs/changelog/<version>.md` and reset `unreleased.md` for the next cycle.
- Run `npm run docs:roll:check` to verify zero drift.
