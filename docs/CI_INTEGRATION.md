<!-- [LAYER: UI] -->
# CI Integration

The repository's CI workflow is [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). It runs on `push` and `pull_request` to `main` using Node.js 22.

## CI steps & local equivalents

```bash
npm ci
npm --prefix webview-ui ci
npm run build:all
npm test
npm run test:webview
```

For documentation and governance verification locally (and before opening a PR):

```bash
npm run docs:check
npm run docs:roll:check
/Users/bozoegg/Desktop/MEOW-JOY/target/release/meow-joy docs-check . --json
/Users/bozoegg/Desktop/MEOW-JOY/target/release/meow-joy doctor .
```

## Pull request policy

Pull requests should target `main`, pass `build:all`, `test`, `test:webview`, `docs:check`, and `docs:roll:check`, and update documentation, directory indexes, and `docs/changelog/unreleased.md` for user-visible or architectural changes.
