<!-- [LAYER: UI] -->
# KB-01: System Architecture and 5-Zone Joyzoning

## Scope

**MEOWACC-VS** is a VS Code extension (`vscode ^1.95.0`, TypeScript `5.7`) built around a strict **5-Zone Joyzoning** architecture separating Extension Host orchestration (`src/`), the LUMI React sidebar (`webview-ui/`), and the external `HEAV3NS-MICRO` Rust runtime (`bin/heav3ns-micro --stdio`).

## Five-Zone Dependency Graph

```mermaid
flowchart LR
  UI["UI: src/ui/, webview-ui/src/, Composition Roots"] --> CORE["CORE: controller/, rpc/, runtime/, webview/"]
  CORE --> DOMAIN["DOMAIN: interfaces/index.ts, messages, policies"]
  INFRA["INFRASTRUCTURE: storage/, runtime/, hosts/, audio/, security"] --> DOMAIN
  CORE --> PLUMBING["PLUMBING: errors, audio, shell, lru-cache, pathLine"]
  INFRA --> PLUMBING
```

| Zone | Physical Folder | Rules & Constraints |
| :--- | :--- | :--- |
| **`PLUMBING`** | `src/plumbing/` | Stateless leaf helpers; zero upward imports; zero mutable module-scope state. |
| **`DOMAIN`** | `src/domain/` | Pure business rules, types, and `I<ClassName>` interfaces; 0% I/O; zero `"vscode"` imports. |
| **`INFRASTRUCTURE`** | `src/infrastructure/` | Concrete I/O adapters implementing `I<ClassName>`; never imports `core` or `ui`. |
| **`CORE`** | `src/core/` | Use-case orchestration (`Controller`, RPC router, event translator, telemetry); zero `"vscode"` imports. |
| **`UI`** | `src/ui/`, `webview-ui/src/`, `src/{extension,common}.ts` | VS Code webview/commands/diagnostics, React SPA, and composition roots. |

## Verification

- [`src/__tests__/architectureInvariants.test.ts`](../../src/__tests__/architectureInvariants.test.ts) verifies:
  - Zero `from "vscode"` imports in `src/plumbing`, `src/domain`, and `src/core`.
  - `[LAYER: <ZONE>]` header alignment across all 5 zones.
  - Zero stale `@shared/proto/app/` imports.
  - `< 800` line cap on every non-generated source file in `src/`.
  - All 13 `dietcode.*` ProtoBus services registered in `serviceHandlers`.
  - Valid `.vscodeignore` for lean VSIX packaging.
