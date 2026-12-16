<!-- [LAYER: UI] -->
# AGENTS.md — Operational Acquisition Protocol for Coding Agents (`MEOWACC-VS`)

This file is the direct operational entrypoint for any autonomous coding agent, pair-programming assistant, or automated workflow encountering **MEOWACC-VS**, the VS Code extension uniting **ProtoBus & HostBridge**, the **LUMI Sidebar React Webview**, and the **HEAV3NS-MICRO** Rust runtime.

<!-- joy:begin agents -->
## Joyzoning — architecture protocol (MEOW-JOY 0.1.0)

Every source file belongs to exactly one zone, tagged in its first 10,000 characters
(`// [LAYER: DOMAIN]`, `// [LAYER: CORE]`, `<!-- [LAYER: UI] -->` …) and matching its folder.

| Zone | Folder | Rule |
| :--- | :--- | :--- |
| `DOMAIN` | `src/domain/` | pure business rules, types, policies, and interfaces (`src/domain/interfaces/index.ts`); zero I/O; imports nothing from infrastructure or ui |
| `CORE` | `src/core/` | use-case orchestration (`controller/`, `rpc/`, `runtime/`, `webview/`); depends on domain interfaces & plumbing, never on ui or `vscode` |
| `INFRASTRUCTURE` | `src/infrastructure/` | concrete I/O adapters (`storage/`, `runtime/`, `hosts/`, `logger.ts`) implementing domain interfaces; never imports core or ui |
| `PLUMBING` | `src/plumbing/` | stateless leaf helpers (`errors.ts`, `security.ts`, `lru-cache.ts`, `protobus.ts`, `getNonce.ts`, `registry.ts`); imports no other zone; no mutable top-level state |
| `UI` | `src/ui/`, `webview-ui/src/` | VS Code UI surfaces (`commands.ts`, `VscodeWebviewProvider.ts`, `joyDiagnostics.ts`), webview RPC client, and LUMI React sidebar; reaches infrastructure only through core or composition roots |

Also: relative imports use at most 3 `../`; no runtime import cycles (`SPI-201`); core depends on `I<Name>` interfaces in `src/domain/interfaces/`;
non-generated source files stay strictly under 800 lines (`SPI-203`). Build producers (`plumbing` → `domain` → `infrastructure`) before consumers (`core` → `ui`).

### Loop (cheap in tokens)
1. Before editing: `meow-joy check . --phase pre-edit --scope <file> --format compact`
2. After editing: `meow-joy check . --phase post-edit --scope <file> --format compact`
3. Exit `0` = done (`[INFO]` is optional) · `1` = fix each blocking finding · `2` = you mis-invoked the tool (never treat as success).
4. Explain any code: `meow-joy explain SPI-206`. Fix headers: `meow-joy heal . --dry-run`, review, then apply.
5. Never weaken `stability.config.json` to make a check pass; report the finding instead. Stop after 3 failed attempts on one finding.
<!-- joy:end agents -->

---

## Phase 1: `MEOWACC-VS` 5-Zone TypeScript Architecture

1. **`PLUMBING` (`src/plumbing/`)** — Stateless leaf primitives (`// [LAYER: PLUMBING]`):
   - `errors.ts` (`RpcError`, `RpcErrorCode`, `toRpcError`), `security.ts` (SSRF/CDP/git/path guards), `lru-cache.ts` (`IntrusiveLru`), `protobus.ts`, `getNonce.ts`, `registry.ts`.
2. **`DOMAIN` (`src/domain/`)** — Pure types, policies, and formal `I<Name>` contracts (`// [LAYER: DOMAIN]`, **0% I/O**):
   - `interfaces/index.ts`: `IHostProvider`, `ILogger`, `IKeyValueStore`, `IStorageContext`, `IChatHistoryStore`, `IWebviewProvider`, `IHeav3nsRuntimeClient`, `IController`.
   - `messages.ts`, `messages-dietcode.ts`, `chat-history-policy.ts`, `host-provider-types.ts`, `rpc-types.ts`, `rpc-request-registry.ts`, `runtime-types.ts`.
3. **`INFRASTRUCTURE` (`src/infrastructure/`)** — Concrete I/O adapters (`// [LAYER: INFRASTRUCTURE]`):
   - `logger.ts`, `storage/` (`FileStorage`, `StorageContext`, `ChatHistoryStore`, `ChatIndexWal`, `ChatShardIo`, `ChatHistoryDoctor`, `CrossProcessLock`, `StorageCoherence`), `runtime/` (`Heav3nsRuntimeClient`, `binaryResolver`), `hosts/` (`HostProvider`, `vscode/diffProvider.ts`, `vscode/hostbridge/`).
4. **`CORE` (`src/core/`)** — Application use-case orchestration (`// [LAYER: CORE]`, **0 `vscode` imports**):
   - `controller/` (`Controller` + 13 ProtoBus service handlers + `taskHistory`, `taskLifecycle`, `stateBuilder`, `runtimeEventHandler`, `runtimeSync`, `meowaccSync`, `promptComposer`, `providerMapping`), `rpc/`, `runtime/` (`eventTranslator`, `executionTelemetry`, `executionTelemetryTracker`, `meowaccSession`, `walkthroughProjection`), `webview/WebviewProvider.ts`.
5. **`UI` (`src/ui/`, `webview-ui/src/`, Composition Roots)** — Presentation & Composition Roots (`// [LAYER: UI]`):
   - `src/ui/vscode/` (`VscodeWebviewProvider`, `commands`, `joyDiagnostics`), `src/ui/client/` (`ProtoBusClient`), `webview-ui/src/` (LUMI React sidebar), and Composition Roots (`src/extension.ts`, `src/common.ts`, `src/testing/harness.ts`).

---

## Phase 2: The Five Mandatory Coding Rules

1. **Rule 1 (`[LAYER: <ZONE>]` Header Tag)**: Every `.ts`, `.tsx`, `.mjs`, and `.proto` file starts with `// [LAYER: <ZONE>]` on line 1 (or line 2 after `#!/usr/bin/env node`); every `.md` file starts with `<!-- [LAYER: <ZONE>] -->`; `.yaml` files start with `# [LAYER: <ZONE>]`.
2. **Rule 2 (Principle of Geographic Alignment)**: A file's physical path (`src/<zone>/...` or `webview-ui/src/...`) must match its `[LAYER: <ZONE>]` header (`SPI-208`).
3. **Rule 3 (Protobuf-First & Single-Line Import Discipline)**: Run `npm run protos && npm run protos:webview` after editing any `.proto` file; never introduce circular dependencies (`SPI-201`).
4. **Rule 4 (Contractual Sovereignty `I<ClassName>` & HostBridge Purity)**: Every concrete adapter in `src/infrastructure/` consumed across zones has a corresponding `I<ClassName>` in `src/domain/interfaces/index.ts` (`SPI-107`). `src/plumbing/`, `src/domain/`, and `src/core/` must NEVER import `"vscode"` directly.
5. **Rule 5 (Module Size & Security Hygiene)**: Non-generated source files in `src/` stay strictly `< 800` lines (`SPI-203`); secrets stay strictly in `secrets.json` (`0o600`); outbound web/CDP fetches pass `assertPublicHttpUrl` / `assertSafeBrowserCdpUrl`; DOM updates never assign unsanitized `innerHTML` (`SPI-402`).

---

## Phase 3: Pre-Commit Verification Checklist

```bash
# 1. Regenerate ProtoBus/HostBridge (when .proto changes) & full TypeScript + webview build
npm run build:all

# 2. Extension host test suite (including Joyzoning architectureInvariants)
npm test

# 3. LUMI React webview test suite
npm run test:webview

# 4. Unified 5-pillar MEOW-JOY audit & doctor (must exit 0)
/Users/bozoegg/Desktop/MEOW-JOY/target/release/meow-joy doctor .
/Users/bozoegg/Desktop/MEOW-JOY/target/release/meow-joy check . --rot --theme zenith
```
