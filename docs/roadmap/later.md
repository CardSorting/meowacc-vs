<!-- [LAYER: UI] -->
# Roadmap — Later

Longer-term architecture and scale investments.

### 1. Multi-Workspace Shared WAL Coordinator

- **Status:** Planned
- **Goal:** Evaluate cross-window lock contention and shared-object deduplication when multiple VS Code windows open the same workspace.

### 2. Webview Code-Splitting & Bundle Budget Gate

- **Status:** Planned
- **Goal:** Enforce chunk size budgets on `webview-ui/build` assets during `npm run build:webview`.
