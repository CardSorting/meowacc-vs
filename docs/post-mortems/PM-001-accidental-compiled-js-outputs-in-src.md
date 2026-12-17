<!-- [LAYER: UI] -->
# PM-001: Accidental Compiled `.js` and `.js.map` Outputs Committed in `src/`

- **Date**: 2026-12-16
- **Severity**: SEV-3
- **Status**: Resolved (`bc28009`)
- **Affected zones**: INFRASTRUCTURE | CORE | UI
- **Related ADR / playbook**: [Codebase Standards](../CODEBASE_STANDARDS.md)

## Summary

In commit `7852f60` (`2026-12-16 16:09:24 -0700`), compiled `.js` and `.js.map` outputs were committed alongside TypeScript sources across `src/` (`+18,295` lines across `267` files). Commit `bc28009` (`16:51:54 -0700`) removed all generated `.js`/`.js.map` files from `src/` (`-18,397` lines).

## Root cause

Running TypeScript compilation without `noEmit` or a separated `outDir` emitted build artifacts directly into `src/`, which were then staged into the commit.

## Action items

| Action | Owner role | Priority | Status | Verification |
|---|---|---|---|---|
| Purge `.js`/`.js.map` from `src/` | Maintainer | High | Done (`bc28009`) | `git show --stat bc28009` |
| Bundle extension strictly to `dist/extension.js` via `esbuild.mjs` | Build | High | Done | `npm run build:all` |

## Lessons learned

`src/` must remain strictly TypeScript source; `esbuild.mjs` and `tsc --noEmit` keep build outputs isolated in `dist/`.

## Verification

- `git log` confirms `bc28009` removed all `.js`/`.js.map` files from `src/`.
- `npm run build:all` and `npm test` pass cleanly.
