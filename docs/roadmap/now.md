<!-- [LAYER: UI] -->
# Roadmap — Now

Active priorities currently in execution or immediate verification. Items marked `- **Status:** Completed` or `- [x]` are automatically rolled into [`archive.md`](archive.md) by `npm run docs:roll`.

### 1. GALXAI-Style Documentation, Git Chronicle & Visual Grounding (`v0.1.10`)

- **Status:** Active
- **Goal:** Maintain 100% relative-link hygiene, layer header compliance, autorolling roadmap/changelog sync, and versioned `docs/visuals/` plates via `npm run docs:check`.
- **Evidence:** [`scripts/docs-check.mjs`](../../scripts/docs-check.mjs), [`scripts/docs-roll.mjs`](../../scripts/docs-roll.mjs), [`docs/history/COMPLETE-GIT-CHRONICLE.md`](../history/COMPLETE-GIT-CHRONICLE.md).

### 2. Complexity Hotspot & Large Module Decomposition (`SPI-303`)

- **Status:** Active
- **Goal:** Refactor high-cognitive-complexity modules (`src/core/controller/index.ts`, `src/infrastructure/storage/chat-history-store.ts`, `webview-ui/src/components/chat/ChatRow.tsx`) while preserving the `< 800`-line Tier-1 cap.
- **Evidence:** [`src/__tests__/architectureInvariants.test.ts`](../../src/__tests__/architectureInvariants.test.ts), [`PB-004`](../playbooks/PB-004-joyzoning-audit-and-module-decomposition.md).

### 3. VSIX Packaging & CI Gate Integration

- **Status:** Active
- **Goal:** Integrate `npm run docs:check` and `npm run docs:roll:check` into [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) alongside `npm run build:all`, `npm test`, and `npm run test:webview`.
- **Evidence:** [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml), [`docs/CI_INTEGRATION.md`](../CI_INTEGRATION.md).
