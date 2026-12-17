<!-- [LAYER: UI] -->
# Releasing

This checklist applies to **MEOWACC-VS** source and VSIX extension releases.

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
6. Package the lean VSIX (`vsce package --no-dependencies --allow-missing-repository` via `npm run package`) and inspect the VSIX contents to verify `dist/extension.js`, `webview-ui/build/**`, `package.json`, `README.md`, and `LICENSE` are included while `**/*.test.*` and `dist/*.map` are excluded.

## Publish

Tag the reviewed commit using the repository's `v<MAJOR>.<MINOR>.<PATCH>` convention after maintainer approval, publish release notes from `docs/changelog/`, and record verification evidence.
