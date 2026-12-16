<!-- [LAYER: UI] -->
# Pedagogy, Design System & Visual QA Reference

## The 4 Canonical Plate Archetypes

Choose the smallest set of plates (typically 1–4) that teaches the complete story without repeating prose:

| Archetype | `archetype` Key | Pedagogical Purpose | Best Used For |
| :--- | :--- | :--- | :--- |
| **1. Arena** | `"arena"` | Show *scope + lifecycle* in one frame: up to 6 bounded subsystems/suites feeding a linear verification pipeline. | Project `README.md`, benchmark suites, subsystem overviews |
| **2. Before → After** | `"before-after"` | Contrast a concrete structural bottleneck (coral) directly against the architectural fix (emerald) with a hero speedup/delta badge. | Concurrency/latency wins, refactors, ADRs, incident postmortems |
| **3. Decision Gate** | `"decision-gate"` | Teach an invariant trade-off: top coral "naive trap" strip above a cyan decision diamond splitting into fast path vs. recovery path. | Cache coherence, security gates, fallback ladders, auth flows |
| **4. Scoreboard** | `"scoreboard"` | Deliver empirical proof at a glance: proportional paired horizontal Baseline vs. Zenith bars + speedup pills + 3 KPI cards. | Benchmarks, release sign-off, optimization passes |

## Unified Visual Design Tokens

Keep every plate in a series locked to one palette so sequential slides read as a single monograph:

| Semantic Role | Dark Slate (`dark`, Default) | Light Print (`light`) | Meaning |
| :--- | :--- | :--- | :--- |
| Canvas Background | `#0B1220` | `#F8FAFC` | Studio canvas + subtle 40px blueprint grid |
| Surface / Card | `#111B2E` (border `#23324D`) | `#FFFFFF` (border `#CBD5E1`) | Bounded module cards & containers |
| Primary / Muted Text | `#F8FAFC` / `#94A3B8` | `#0F172A` / `#475569` | High-contrast labels & telemetry |
| Mechanism / Gate | `#38BDF8` (Cyan) | `#0284C7` | Control lanes, freshness gates, architecture flow |
| Verified / Zenith | `#10B981` (Emerald) | `#059669` | Passing checks, optimized latency, fast-path hits |
| Defect / Baseline | `#F43F5E` (Coral) | `#E11D48` | Baseline bottlenecks, bugs, stale failures |
| Heavy I/O / Mutation | `#F59E0B` (Amber) | `#D97706` | Slow work blocks, eviction/invalidation triggers |

## Tier-1 Prompt Structure (`image-generator` / Nano Banana)

When generating via `image-generator`, include these 5 blocks in the brief (also auto-synthesized by `meow-joy visual plan --json`):
1. **Canvas & Aspect Ratio**: `16:9 widescreen technical infographic illustration`, exact palette hex tokens, flat-isometric vector aesthetic, generous whitespace.
2. **Pedagogical Goal**: Single-sentence "Show, Less Tell" goal (what the viewer understands in 3 seconds).
3. **Structured Composition**: Exact header, badge, panels/cards, arrows, and bottom metric readouts.
4. **Exact Grounded Data**: Copy verbatim numbers/labels from verified JSON or CLI output—never use placeholders like `XX ms`.
5. **Legibility Guard**: `Verify every label and number is accurately spelled, large enough to read effortlessly, with zero overlapping text and zero prose paragraphs.`

## Mandatory 6-Point Visual QA Gate (Before Embedding)

Inspect every Tier-1 generated image via `read_file` before presenting or saving to the repository:
1. **Zero typos**: Every technical identifier, command, and rule code (`SPI-201`, `ci_gate`, `P95`) is spelled accurately.
2. **Exact numbers**: Every metric matches the verified source JSON/report verbatim.
3. **No overlapping or clipped text**: All labels sit comfortably inside cards/bars with clean margins.
4. **Proportional geometry**: Bar lengths, arrows, and panel hierarchy match the data honestly (no misleading scales).
5. **Color consistency**: Coral = before/defect, Cyan = mechanism/gate, Emerald = after/verified across all plates.
6. **3-second comprehension**: A reader grasps the core lesson immediately without reading a paragraph.

If a generated image fails QA (garbled text or wrong number), regenerate once with tighter label constraints—or fall back cleanly to Tier 2 (`meow-joy visual render`), whose SVG typography and bar proportions are mathematically exact.
