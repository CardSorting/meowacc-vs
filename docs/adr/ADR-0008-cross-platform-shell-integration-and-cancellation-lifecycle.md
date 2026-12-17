<!-- [LAYER: UI] -->
# ADR-0008: Cross-Platform Shell Integration and Task Cancellation Lifecycle

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: MEOWACC-VS Core & Plumbing Engineering
- **Related work**: Commits `6906871`, `f17e140`; [KB-09](../knowledgebase/09-shell-command-execution-and-worktrees.md)

## Status

Accepted.

## Context

Windows and POSIX path normalization differences and incomplete task cancellation cleanup caused inconsistent worktree/command comparisons and dangling runtime state on user cancellation.

## Decision

Centralize pure shell quoting and cross-platform path comparison helpers in [`src/plumbing/shell.ts`](../../src/plumbing/shell.ts), normalize terminal output in [`terminalOutput.ts`](../../webview-ui/src/utils/terminalOutput.ts), and enforce explicit cancellation lifecycle cleanup in [`taskLifecycle.ts`](../../src/core/controller/taskLifecycle.ts) and [`eventTranslator.ts`](../../src/core/runtime/eventTranslator.ts).

### Options considered

- **Ad-hoc `path.sep` string splits in `CORE` handlers**: Rejected due to duplication and Windows case-sensitivity edge cases.

## Consequences

### Positive

- Deterministic cross-platform path matching and clean task abort/cancellation transitions.

### Negative / trade-offs

- None; stateless `PLUMBING` helpers are easy to unit test.

## Verification

- [`src/plumbing/__tests__/shell.test.ts`](../../src/plumbing/__tests__/shell.test.ts)
- [`src/core/__tests__/eventTranslator.test.ts`](../../src/core/__tests__/eventTranslator.test.ts)
- [`src/core/__tests__/runtimeEventHandler.test.ts`](../../src/core/__tests__/runtimeEventHandler.test.ts)
