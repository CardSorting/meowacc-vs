<!-- [LAYER: UI] -->
# Getting Started and Developer Guide

1. Install root and webview dependencies: `npm install && npm --prefix webview-ui install`.
2. Build everything: `npm run build:all` (runs `protos`, `tsc --noEmit`, `esbuild.mjs`, and `webview-ui` Vite build).
3. Run all `391` tests across `58` files: `npm test && npm run test:webview`.
4. Press **F5** in VS Code (`Run MEOWACC VS Extension`) to launch the Extension Development Host.
5. Before committing, run `npm run docs:check && npm run docs:roll:check`.

See [Getting Started](../GETTING_STARTED.md) and [Codebase Standards](../CODEBASE_STANDARDS.md) for full details.
