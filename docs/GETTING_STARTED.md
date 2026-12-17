<!-- [LAYER: UI] -->
# Getting Started

**MEOWACC-VS** combines a 5-zone TypeScript Extension Host (`src/`), the LUMI React Sidebar Webview (`webview-ui/`), and the `HEAV3NS-MICRO` Rust agent runtime (`bin/heav3ns-micro --stdio`).

## 1. Prerequisites

- **Node.js 20+** (Node 22 recommended; used by `.github/workflows/ci.yml`)
- **VS Code `^1.95.0`**
- **Git**

Install dependencies for both the Extension Host and the LUMI Webview:

```bash
npm install
npm --prefix webview-ui install
```

## 2. Choose Your Onboarding Track

### Track A: Build, Test & Verify Locally

```bash
npm run build:all          # Typecheck, bundle dist/extension.js, and build webview-ui
npm test                   # Extension Host Vitest suite (23 files, 131 tests)
npm run test:webview       # LUMI React Webview Vitest suite (35 files, 260 tests)
npm run docs:check         # Validate layer headers, relative links, templates & indexes
npm run docs:roll:check    # Verify ROADMAP.md & CHANGELOG.md match modular slices
```

### Track B: Launch in VS Code Extension Development Host

1. Run `npm run build:all`.
2. Open the repository root in VS Code.
3. Press **F5** (`Run MEOWACC VS Extension` in `.vscode/launch.json`).
4. Click the **MEOWACC** sparkle icon in the Activity Bar to open the LUMI sidebar.

### Track C: Protobuf Schema & Runtime Binary Updates

```bash
npm run protos             # Regenerate Extension Host ProtoBus & HostBridge stubs
npm run protos:webview     # Regenerate webview-ui ProtoBus client stubs
npm run sync:runtime       # Sync heav3ns-micro binary (pass -- --build to compile)
npm run package            # Package lean VSIX via vsce (.vscodeignore)
```

## 3. Follow the Code and Evidence

1. Read the [repository README](../README.md) for the high-level mental model and capabilities.
2. Use [KB-01: System Architecture](knowledgebase/01-system-architecture-and-joyzoning.md) and [Project Map](PROJECT_MAP.md) to locate zone ownership.
3. Check the [Code-to-Doc Map](CODE_TO_DOC_MAP.md) before editing code, then update matching docs, indexes, and tests.
4. Review the [Complete Git Chronicle](history/COMPLETE-GIT-CHRONICLE.md) to understand how every subsystem was built and hardened.
