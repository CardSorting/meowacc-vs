<!-- [LAYER: UI] -->
# Changelog — Unreleased

Active unreleased changes staged for `v0.1.10`. Run `node scripts/docs-roll.mjs --release <version>` to roll this file into a versioned release slice.

- **GALXAI-Style Documentation Architecture, Full Git Chronicle & Knowledgebase Pass (`v0.1.10`)** ([`docs/README.md`](../README.md), [`docs/history/COMPLETE-GIT-CHRONICLE.md`](../history/COMPLETE-GIT-CHRONICLE.md), [`docs/knowledgebase/README.md`](../knowledgebase/README.md), [`scripts/docs-check.mjs`](../../scripts/docs-check.mjs), [`scripts/docs-roll.mjs`](../../scripts/docs-roll.mjs)):
  - Curated the complete GALXAI-inspired documentation suite (`KB-01`–`KB-11`, `ADR-0001`–`0008`, `PB-001`–`006`, `PM-001`–`004`, Wiki, Governance, Constitution, Project/Code-to-Doc Maps, autorolling Roadmap/Changelog, and `v1.0.0` SVG visual plates in `docs/visuals/`).
  - Documented all 17 commits from `4505a6c` (`v0.1.0`) through `6a8c769` (`v0.1.9`) in [`docs/history/COMPLETE-GIT-CHRONICLE.md`](../history/COMPLETE-GIT-CHRONICLE.md) and modular release slices in `docs/changelog/`.
  - Added [`scripts/docs-check.mjs`](../../scripts/docs-check.mjs) and [`scripts/docs-roll.mjs`](../../scripts/docs-roll.mjs) (`npm run docs:check`, `npm run docs:roll`, `npm run docs:roll:check`), and remediated all `file:///` links in [`docs/speech-to-text/`](../speech-to-text/README.md).
