<!-- [LAYER: UI] -->
# Releasing

This checklist applies to **MEOWACC-VS** source and multi-platform VSIX extension releases (VS Code Marketplace & Open VSX Registry).

## Prepare

1. Review the change set and update [`docs/changelog/unreleased.md`](changelog/unreleased.md) and [`docs/history/COMPLETE-GIT-CHRONICLE.md`](history/COMPLETE-GIT-CHRONICLE.md).
2. Update `version` in [`package.json`](../package.json) and `package-lock.json` together.
3. Roll the changelog into a versioned slice:
   ```bash
   node scripts/docs-roll.mjs --release <version>
   ```
4. Confirm [`README.md`](../README.md), [`docs/PROJECT_MAP.md`](PROJECT_MAP.md), [`LICENSE`](../LICENSE), and [`.vscodeignore`](../.vscodeignore) match the release.
5. Run the full verification gate:
   ```bash
   npm run build:prod
   npm test
   npm run test:webview
   npm run docs:check
   npm run docs:roll:check
   ```
6. Package the lean VSIX (`vsce package --no-dependencies --target <target>` or `npm run package`) and inspect the VSIX contents to verify `dist/extension.js`, `webview-ui/build/**`, `package.json`, `README.md`, and `LICENSE` are included while `**/*.test.*` and `dist/*.map` are excluded.

## Automated Multi-Platform Marketplace Publish

[`.github/workflows/release-marketplaces.yml`](../.github/workflows/release-marketplaces.yml) builds and publishes 6 platform-specific VSIXs (`darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `win32-x64`, `win32-arm64`):

- **Tag release**: Push a `v<MAJOR>.<MINOR>.<PATCH>` tag to run verification, compile `heav3ns-micro(.exe)` per target, attach VSIXs + `SHA256SUMS.txt` to a GitHub Release, and publish to both VS Code Marketplace (`VSCE_PAT`) and Open VSX (`OVSX_PAT`).
- **Manual trigger**: Run `gh workflow run release-marketplaces.yml` (or trigger from GitHub Actions UI) with optional flags for pre-release, dry-run packaging, or selective marketplace publishing.
