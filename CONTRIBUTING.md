<!-- [LAYER: UI] -->
# Contributing to MEOWACC-VS

This guide defines the change, review, and verification path for **MEOWACC-VS**. Read the [Code of Conduct](CODE_OF_CONDUCT.md), [Security Policy](SECURITY.md), [Agent Instructions](AGENTS.md), [Soul](SOUL.md), and [Documentation Guide](docs/DOCS_GUIDE.md) before making a substantial change.

## Before editing

1. Read the owning module and its nearest tests and documentation.
2. Identify the architectural zone (`PLUMBING`, `DOMAIN`, `INFRASTRUCTURE`, `CORE`, `UI`) and any `I<ClassName>` contracts the change crosses. Use [Codebase Standards](docs/CODEBASE_STANDARDS.md) and the [Project Map](docs/PROJECT_MAP.md).
3. Record behavior changes in the relevant ADR, KB article, playbook, or changelog slice. Use the [Code-to-Doc Map](docs/CODE_TO_DOC_MAP.md).
4. Keep changes scoped. Do not weaken `stability.config.json` or silence a validator to make a check pass.

## Development setup

Prerequisites: **Node.js 20+** (Node 22 in CI) and **VS Code `^1.95.0`**.

```bash
git clone <repository-url>
cd MEOWACC-VS
npm install
npm --prefix webview-ui install
npm run build:all
```

For focused work, use the corresponding checks:

```bash
npm run check-types
npm test
npm run test:webview
npm run docs:check
npm run docs:roll:check
```

If you edit any `.proto` file under `proto/dietcode/` or `proto/host/`, regenerate both host and webview stubs before building:

```bash
npm run protos && npm run protos:webview
```

## Architecture and file rules

- Every `.ts`, `.tsx`, `.mjs`, and `.proto` source file starts with its mapped `// [LAYER: ZONE]` (or `/** [LAYER: ZONE] */` after `#!/usr/bin/env node`) header.
- Every Markdown document starts with `<!-- [LAYER: UI] -->` (YAML frontmatter is permitted only in `.agents/skills/**`).
- Keep `src/plumbing/`, `src/domain/`, and `src/core/` completely free of `"vscode"` imports.
- Route cross-zone `INFRASTRUCTURE` capabilities through formal `I<ClassName>` interfaces in [`src/domain/interfaces/index.ts`](src/domain/interfaces/index.ts).
- Keep non-generated source files strictly under `800` lines (`SPI-203`) and relative parent imports at most 3 levels (`../`).
- Never commit compiled `.js`/`.js.map` build outputs inside `src/` (use `esbuild.mjs` to bundle `dist/`).

## Documentation changes

Use the correct document type: normative governance in `docs/CONSTITUTION.md`, decisions in `docs/adr/`, recovery procedures in `docs/playbooks/`, incidents in `docs/post-mortems/`, stable technical reference in `docs/knowledgebase/`, conceptual explanation in `docs/wiki/`, and commit history in `docs/history/`. Use the templates in `docs/adr/0000-adr-template.md` and `docs/post-mortems/0000-postmortem-template.md`.

All internal links must be repository-relative. Never commit `file:///Users/...` or absolute machine paths. Keep directory indexes complete, update [`docs/PROJECT_MAP.md`](docs/PROJECT_MAP.md) and [`docs/CODE_TO_DOC_MAP.md`](docs/CODE_TO_DOC_MAP.md) when ownership changes, and update [`docs/changelog/unreleased.md`](docs/changelog/unreleased.md) + run `npm run docs:roll` when user-visible behavior changes.

## Pull request checklist

- [ ] The change follows 5-zone ownership, `I<ClassName>` boundaries, and `< 800`-line module caps.
- [ ] `npm run build:all` passes cleanly.
- [ ] `npm test` (including `architectureInvariants.test.ts`) and `npm run test:webview` pass.
- [ ] `npm run docs:check` and `npm run docs:roll:check` pass.
- [ ] Documentation, directory indexes, ADRs, and changelog are updated as applicable.
- [ ] No credentials, secrets, compiled `.js` build artifacts in `src/`, or local absolute paths are included.

## Licensing of contributions

Contributions to **MEOWACC-VS** are licensed under the **Apache License, Version 2.0** (see [LICENSE](LICENSE)).

### Developer Certificate of Origin (DCO)

All commits should be signed off (`git commit -s`) to attest to the [Developer Certificate of Origin (DCO v1.1)](https://developercertificate.org/).
