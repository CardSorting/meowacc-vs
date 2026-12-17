<!-- [LAYER: UI] -->
# Maintainer Guide

This guide keeps implementation, 5-zone architecture maps, operational playbooks, and documentation synchronized in **MEOWACC-VS**.

## Before review

Check the diff for zone ownership, `I<ClassName>` interface boundaries, `< 800`-line module caps, security exposure, test coverage, and documentation impact. Use the [Code-to-Doc Map](CODE_TO_DOC_MAP.md) to locate required updates. Confirm no compiled `.js`/`.js.map` files were added under `src/` and no `file:///Users/...` links exist in Markdown.

## Verification commands

```bash
npm run build:all
npm test
npm run test:webview
npm run docs:check
npm run docs:roll:check
```

## Review checklist

- [ ] Behavior and failure paths are covered by Vitest tests (`src/` and/or `webview-ui/src/`).
- [ ] `src/plumbing/`, `src/domain/`, and `src/core/` contain zero `"vscode"` imports.
- [ ] `I<ClassName>` interfaces in `src/domain/interfaces/index.ts` remain the only `CORE`-to-`INFRASTRUCTURE` contract.
- [ ] Non-generated `src/` files remain `< 800` lines (`architectureInvariants.test.ts`).
- [ ] Changed Markdown files declare `<!-- [LAYER: UI] -->` and use repository-relative links.
- [ ] Directory indexes (`README.md`), `PROJECT_MAP.md`, and `CODE_TO_DOC_MAP.md` are current.
- [ ] ADRs capture lasting architectural decisions; playbooks capture operational recovery.
- [ ] `docs/changelog/unreleased.md` and `docs/history/COMPLETE-GIT-CHRONICLE.md` reflect changes.

## Documentation ownership

| Area | Owner document |
|---|---|
| Architecture and module locations | [PROJECT_MAP.md](PROJECT_MAP.md) |
| Source-to-doc update routes | [CODE_TO_DOC_MAP.md](CODE_TO_DOC_MAP.md) |
| Document types and editorial rules | [DOCS_GUIDE.md](DOCS_GUIDE.md) |
| Normative architecture | [CONSTITUTION.md](CONSTITUTION.md) |
| Operations and recovery | [OPERATIONS.md](OPERATIONS.md) and `playbooks/` |
| Security process | [`SECURITY.md`](../SECURITY.md) and [SECURITY_BEST_PRACTICES.md](SECURITY_BEST_PRACTICES.md) |
| Git evolution & releases | [history/README.md](history/README.md) and [RELEASING.md](RELEASING.md) |

## Releases and incidents

Follow [RELEASING.md](RELEASING.md) for VSIX packaging and release evidence. Record significant regressions or fault-injection findings using the [post-mortem template](post-mortems/0000-postmortem-template.md), then update the relevant playbook and regression tests.
