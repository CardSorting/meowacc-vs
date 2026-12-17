<!-- [LAYER: UI] -->
# Codebase Standards

This is the concise contributor reference for the **MEOWACC-VS** repository. The binding zone map lives in [`stability.config.json`](../stability.config.json); the agent workflow is in [`AGENTS.md`](../AGENTS.md).

## Repository layout

| Path | Zone | Responsibility |
|---|---|---|
| `src/plumbing/` | `PLUMBING` | Stateless leaf helpers with zero upward imports |
| `src/domain/` | `DOMAIN` | Pure business rules, types, policies, and `I<ClassName>` contracts (0% I/O) |
| `src/infrastructure/` | `INFRASTRUCTURE` | Concrete I/O adapters implementing domain interfaces |
| `src/core/` | `CORE` | Use-case orchestration (`Controller`, RPC router, runtime translator, telemetry); 0 `vscode` imports |
| `src/ui/`, `webview-ui/src/` | `UI` | VS Code UI surfaces, webview RPC client, and LUMI React sidebar |
| `src/extension.ts`, `src/common.ts`, `src/testing/harness.ts` | `UI` | Composition roots |
| `scripts/` | `INFRASTRUCTURE` | Protobuf codegen, runtime binary sync, and docs governance scripts |
| `docs/` and root Markdown | `UI` | Human-facing documentation, ADRs, playbooks, post-mortems, and history |

## Dependency rules

- `PLUMBING` stays stateless and imports no higher-level zone.
- `DOMAIN` has no I/O, runtime executor, `"vscode"`, or `INFRASTRUCTURE`/`CORE`/`UI` dependencies.
- `CORE` uses `DOMAIN` interfaces (`I<ClassName>`) and never imports `"vscode"` or `UI`.
- `INFRASTRUCTURE` implements contracts owned by `src/domain/interfaces/index.ts` and never imports `CORE` or `UI`.
- `UI` routes intent through `CORE`; direct `INFRASTRUCTURE` wiring is restricted to explicit composition roots.
- Relative parent imports are at most 3 levels (`../../../`). Runtime dependency cycles (`SPI-201`) are forbidden.
- Non-generated source files in `src/` stay strictly under `800` lines (`SPI-203`).

## TypeScript, Protobuf & Build discipline

- Never commit compiled `.js` or `.js.map` outputs inside `src/` (see [PM-001](post-mortems/PM-001-accidental-compiled-js-outputs-in-src.md)). Use `npm run build` / `esbuild.mjs` to bundle `dist/extension.js`.
- Run `npm run protos && npm run protos:webview` after editing any `.proto` file under `proto/`.
- Keep `src/__tests__/architectureInvariants.test.ts` green on every change.

## Documentation and evidence

Markdown zone tags (`<!-- [LAYER: UI] -->`), repository-relative links, templates, directory indexes, and required documents are enforced by `npm run docs:check` and `meow-joy docs-check`. See [Documentation Guide](DOCS_GUIDE.md) and [Code-to-Doc Map](CODE_TO_DOC_MAP.md).
