<!-- [LAYER: UI] -->
# CI Integration

The repository runs two GitHub Actions workflows:

- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml): runs on `push` and `pull_request` to `main` using Node.js 22 (`build:all`, `test`, `test:webview`, `docs:check`, `docs:roll:check`).
- [`.github/workflows/release-marketplaces.yml`](../.github/workflows/release-marketplaces.yml): builds platform-specific VSIXs across **macOS** (`darwin-arm64`, `darwin-x64`), **Linux** (`linux-x64`, `linux-arm64`), and **Windows** (`win32-x64`, `win32-arm64`), creates GitHub Releases on `v*` tags, and publishes to **VS Code Marketplace** (`@vscode/vsce`) and **Open VSX Registry** (`ovsx`).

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

## Required GitHub Secrets for Marketplace Publishing

Configure these repository secrets in **Settings → Secrets and variables → Actions**:

| Secret | Required For | Notes |
| :--- | :--- | :--- |
| `VSCE_PAT` | VS Code Marketplace (`@vscode/vsce publish`) | Azure DevOps PAT with **Marketplace (Manage)** scope |
| `OVSX_PAT` | Open VSX Registry (`ovsx publish`) | Open VSX token for the `meowacc` namespace (or enable OIDC trusted publishing) |
| `HEAV3NS_MICRO_TOKEN` | Bundling `bin/heav3ns-micro(.exe)` in CI | GitHub PAT with `Contents: Read` on `CardSorting/HEAV3NS-MICRO` |

## Pull request policy

Pull requests should target `main`, pass `build:all`, `test`, `test:webview`, `docs:check`, and `docs:roll:check`, and update documentation, directory indexes, and `docs/changelog/unreleased.md` for user-visible or architectural changes.
