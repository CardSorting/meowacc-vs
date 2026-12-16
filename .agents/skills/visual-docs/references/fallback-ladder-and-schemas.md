<!-- [LAYER: UI] -->
# 4-Tier Fallback Ladder, JSON Schemas & Protocol Contracts

## Fallback Decision Matrix

```mermaid
flowchart TD
  D["docs-check PASS & visualTriggerReady"] --> C1{"image-generator available?"}
  C1 -->|"Yes"| T1["Tier 1: Sequential image-generator (max 1-2 in-flight)"]
  T1 --> QA{"503 / Quota / Failed QA?"}
  QA -->|"Pass"| EMBED["Place clean assets & run docs-check"]
  QA -->|"Retry once -> Still Unavailable"| T2
  C1 -->|"No (CI / Headless / Offline)"| T2["Tier 2: meow-joy visual render (Deterministic 16:9 SVG)"]
  T2 -->|"Interactive Chat?"| T3["Optional Tier 3: generative_ui HTML/SVG Widget"]
  T2 -->|"Plain-Text Markdown Only?"| T4["Tier 4: Verified Quoted Mermaid Block"]
  T2 --> EMBED
  T3 --> EMBED
  T4 --> EMBED
```

### Hardening Rules for Capacity & Reliability
- **Never fire 4+ AI image generations concurrently.** Run sequentially (1 at a time, or at most 2) to avoid `HTTP 503 No capacity available` storms.
- **Bounded retry (max 1 retry on 503).** If Tier 1 returns `503` twice, immediately invoke Tier 2 (`meow-joy visual render`)—zero wasted turns, zero missing visuals.
- **Path confinement.** `meow-joy visual render` rejects filenames containing `..`, `/`, `\`, leading `.`, or NUL bytes (`sanitize_visual_filename`).
- **Strict XML escaping.** Every title, subtitle, metric, and takeaway in Tier-2 SVGs is XML-escaped (`&`, `<`, `>`, `"`, `'`) and UTF-8 char-boundary truncated to prevent text overflow or injection.

## `VisualPlateSpec` JSON Schema Examples

`meow-joy visual render --spec plates.json --out docs/visuals --theme dark --guide` accepts a JSON array of `VisualPlateSpec`, a single `VisualPlateSpec`, or the full JSON output of `meow-joy visual plan --json`.

```json
[
  {
    "id": "01-arena",
    "filename": "01_arena.svg",
    "title": "MEOW-BENCH",
    "subtitle": "6 Polyglot Game-Dev Suites — One Empirical Harness",
    "badge": "6 / 6 PASS",
    "takeaway": "Six polyglot suites prove baseline failure, defect detection, healing, cache coherence, and CI gate pass.",
    "archetype": "arena",
    "cards": [
      { "index": "01", "title": "Rust ECS Physics", "detail": "Fixed-timestep AABB + SPI-100/105", "status": "PASS" },
      { "index": "02", "title": "TS Pathfinding AI", "detail": "Octile A* + SPI-103/112", "status": "PASS" }
    ],
    "pipelineSteps": ["Clone", "Fail Baseline", "Catch Defects", "Auto-Heal", "Verify Cache", "CI Gate Pass"]
  },
  {
    "id": "02-lanes",
    "filename": "02_burst_lanes.svg",
    "title": "ELIMINATING HEAD-OF-LINE BLOCKING",
    "subtitle": "12 Interleaved RPCs · External Daemon Burst",
    "badge": "92.6x FASTER",
    "badgeSublabel": "Control P95: 44.47 ms -> 0.48 ms",
    "takeaway": "Splitting control_daemon and io_daemon isolates fast Control RPCs from heavy WorkspaceIo audits.",
    "archetype": "before-after",
    "before": {
      "header": "Single Shared Mutex",
      "laneTitle": "1 Daemon Mutex",
      "items": ["Heavy WorkspaceIo blocks lane", "Control (hello / explain) stuck queued"],
      "metricPrimary": "Control P95: 44.47 ms",
      "metricSecondary": "Burst: 89.12 ms"
    },
    "after": {
      "header": "Split Control & WorkspaceIo Lanes",
      "laneTitle": "control_daemon + io_daemon",
      "items": ["Express Control Lane runs unblocked", "WorkspaceIo Lane runs heavy audits in parallel"],
      "metricPrimary": "Control P95: 0.48 ms",
      "metricSecondary": "Burst: 45.85 ms · 12/12 OK"
    }
  },
  {
    "id": "03-scoreboard",
    "filename": "03_scoreboard.svg",
    "title": "EMPIRICAL SCOREBOARD: BASELINE vs. ZENITH",
    "subtitle": "Release Binaries · 337-File Workspace · 10 Warm Iterations",
    "takeaway": "Zenith delivers 7.6x-92.6x speedups with 6/6 suites passing and zero stale findings.",
    "archetype": "scoreboard",
    "baselineLegend": "Baseline",
    "zenithLegend": "Zenith (Lower is Better)",
    "rows": [
      { "label": "hygiene.audit (P50)", "baselineValue": 385.8, "zenithValue": 16.0, "unit": "ms", "speedupBadge": "24.2x" },
      { "label": "External Burst Ctrl (P95)", "baselineValue": 44.5, "zenithValue": 0.48, "unit": "ms", "speedupBadge": "92.6x" }
    ],
    "kpiCards": [
      { "label": "Game-Dev Suites", "value": "2/6 -> 6/6", "detail": "100% Pass" },
      { "label": "Hardening Probes", "value": "4 / 4", "detail": "Path + JSON + Error" }
    ]
  }
]
```

## `meow-joy/v1` Protocol RPC Contracts

Agents connected via `meow-joy serve` or `IJoyEngine` can drive versioning, visual rendering, and archive sealing natively:

```json
{"v":1,"id":"1","method":"docs.check","params":{"root":"/path/to/repo"}}
{"v":1,"id":"2","method":"visual.plan","params":{"root":"/path/to/repo"}}
{"v":1,"id":"3","method":"visual.render","params":{"root":"/path/to/repo","outDir":"/path/to/repo/docs/visuals","version":"v2.0.0","theme":"dark","writeGuide":true}}
{"v":1,"id":"4","method":"visual.sweep","params":{"root":"/path/to/repo","apply":true,"includeOrphans":false,"reason":"v2-release-refresh"}}
{"v":1,"id":"5","method":"visual.verify-archive","params":{"root":"/path/to/repo"}}
```

## Versioning & Sealed Archive (`SEAL.json`) Contract

- **Markdown version header**: `<!-- [DOC-VERSION: vX.Y.Z] -->` within the first 12 lines.
- **Versioned filename families**: `<stem>_vX.Y.Z.<ext>`, `<stem>-vX.Y.Z.<ext>`, or `<stem>.vX.<ext>` (for `.md`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.webp`). Numeric SemVer ordering guarantees `v10.0.0 > v2.0.0`.
- **Sealed Archive Directory Layout** (separate from active workspace docs):

```text
.meow-joy-archive/docs-visuals/
└── seal-<epoch>-<merkle10>/
    ├── SEAL.json        # read-only manifest (schemaVersion, merkleRoot, entries[].blake3, supersededBy)
    └── files/
        ├── docs/BENCHMARK_v1.0.0.md         # read-only archived doc
        └── docs/visuals/01_arena_v1.0.0.svg # read-only archived visual
```

## Tier-4 Mermaid Guardrails

- Allowed diagram types only: `flowchart TD/LR`, `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram`, `xychart-beta`.
- Always quote node labels containing parentheses, brackets, arrows, or colons: `A["Control P95 (0.48 ms)"]`.
- Never embed raw HTML tags (`<br/>`, `<b>`) inside Mermaid node labels.
