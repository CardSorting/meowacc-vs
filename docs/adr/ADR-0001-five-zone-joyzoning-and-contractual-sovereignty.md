<!-- [LAYER: UI] -->
# ADR-0001: 5-Zone Joyzoning and Contractual Sovereignty (`I<ClassName>`)

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: MEOWACC-VS Architecture
- **Related work**: Commits `4505a6c`, `56d11aa`; [Constitution](../CONSTITUTION.md); [KB-01](../knowledgebase/01-system-architecture-and-joyzoning.md)

## Status

Accepted and enforced by Vitest invariants and `meow-joy`.

## Context

VS Code extensions frequently tangle `vscode` host APIs, persistence, and React/webview messaging inside monolithic controllers, making unit testing without a full Electron host brittle and causing circular dependencies.

## Decision

Partition all TypeScript source code into five zones (`PLUMBING`, `DOMAIN`, `INFRASTRUCTURE`, `CORE`, `UI`), tag every file with `[LAYER: <ZONE>]`, keep `src/plumbing/`, `src/domain/`, and `src/core/` free of `"vscode"` imports, route cross-zone dependencies through `I<ClassName>` interfaces in [`src/domain/interfaces/index.ts`](../../src/domain/interfaces/index.ts), and keep non-generated source files under `800` lines.

### Options considered

- **Unlayered MVC**: Faster initial wiring, rejected due to `"vscode"` coupling and untestable `Controller` logic.

## Consequences

### Positive

- `CORE` and `DOMAIN` test cleanly in Vitest (`131` extension host tests) without launching VS Code.
- Clear blast-radius boundaries across commits (e.g., `56d11aa` interface expansion).

### Negative / trade-offs

- Requires explicit registration in composition roots (`src/extension.ts`, `src/common.ts`, `src/testing/harness.ts`).

## Verification

- [`src/__tests__/architectureInvariants.test.ts`](../../src/__tests__/architectureInvariants.test.ts)
- [`stability.config.json`](../../stability.config.json)
