---
name: visual-docs
description: >-
  Triggers versioned visual documentation generation upon completing
  documentation phases (after `meow-joy docs-check` passes, or after finishing
  READMEs, ADRs, benchmark reports, architecture guides, or walkthroughs) using
  a "Show, Less Tell" pedagogical visual strategy, a hardened 4-tier fallback
  ladder when AI image generation is unavailable (HTTP 503/headless), and a
  non-destructive archive-and-seal sweeper that moves superseded docs and
  visuals into a separate cryptographically sealed archive instead of deleting
  them.
---

# MEOW-JOY Visual Documentation Skill ("Show, Less Tell")

Turns completed prose documentation into cohesive, scannable visual plates—using AI image generation when available and falling back deterministically to zero-dependency 16:9 SVG plates, interactive widgets, or verified Mermaid diagrams when image generation is unavailable.

## When to Activate

Activate automatically whenever a documentation phase completes:
- `meow-joy docs-check` (or `docs.check` RPC) passes and reports `visualReadiness.visualTriggerReady == true` (or prints `[VISUAL-DOCS TRIGGER]`).
- You finish authoring or updating a `README.md`, benchmark report, ADR, architecture overview, postmortem, or walkthrough with dense prose and zero visual grounding.
- The user asks for visuals, diagrams, or a visual summary of work/benchmarks.

## Non-Negotiable Pedagogical Rules ("Show, Less Tell")

1. **1 Plate = 1 Mental Model**: Never cram an entire repository onto one busy canvas. Pick 1–4 focused archetypes from [Pedagogy & Design System](./references/pedagogy-and-design-system.md): `Arena` (scope + pipeline), `BeforeAfter` (bottleneck → fix), `DecisionGate` (branching invariant), or `Scoreboard` (measured delta).
2. **Empirical Data Grounding**: Every latency, count, ratio, and status badge on a plate MUST come verbatim from a verified command output, JSON report, or source symbol. Never fabricate or extrapolate metrics.
3. **3-Second Scannability Budget**: One clear title, one subtitle, 3–6 crisp visual nodes, short labels (`>= 12px` readable), zero prose paragraphs inside graphics.
4. **Cohesive Visual System**: Keep one unified design system across all plates in a document set (Midnight Slate `#0B1220` dark default or Editorial `#F8FAFC` light print) with consistent semantic color roles (`#F43F5E` coral = defect/before, `#38BDF8` cyan = mechanism/gate, `#10B981` emerald = verified/after, `#F59E0B` amber = heavy I/O / mutation).
5. **Single-Sentence Takeaway**: Pair each embedded plate with at most **one** crisp takeaway sentence—never repeat the diagram in three paragraphs of prose.

## Phase-Completion Trigger Workflow

### Step 1 — Verify Docs & Inspect the Native Visual Trigger

Run `docs-check` and generate a grounded visual plan (or use the helper script [trigger-visual-docs.sh](./scripts/trigger-visual-docs.sh)):

```bash
# 1. Verify documentation sovereignty + inspect visual readiness
meow-joy docs-check /path/to/repo --json

# 2. Synthesize grounded AI prompts + deterministic Tier-2 SVG / Tier-4 Mermaid specs
meow-joy visual plan /path/to/repo --json
```

Via the `meow-joy/v1` protocol (`meow-joy serve` or native `IJoyEngine`), invoke `"docs.check"` followed by `"visual.plan"`.

### Step 2 — Execute the 4-Tier Hardened Generation & Fallback Ladder

Always try the highest-fidelity tier available and fall through **immediately and cleanly** on unavailability, capacity exhaustion, or headless constraints—never stall or leave documentation visually blank:

| Tier | Mechanism | When to Use | Hardening & Circuit Breaker |
| :---: | :--- | :--- | :--- |
| **1** | **AI Image Generation** (`image-generator` subagent) | Interactive agent session with `image-generator` available | **Sequential Capacity Guard**: Launch **max 1–2** generations in flight (firing 4+ in parallel triggers `HTTP 503 No capacity available`). **Visual QA Gate**: Always `read_file` every output to verify spelling, exact numbers, and layout. On `503`/quota error: retry **once** after a short pause; if still unavailable, fall through immediately to Tier 2. |
| **2** | **Native Deterministic 16:9 SVG Renderer** (`meow-joy visual render`) | Primary fallback when `image-generator` is absent, returns `503`, or runs in headless CI | Zero-dependency Rust SVG engine (`dark` or `light` theme), strictly XML-escaped, accessible `<title>`/`<desc>`, atomic file writes, Git-diffable, renders natively in GitHub/VS Code/browsers. |
| **3** | **Interactive Generative UI** (`generative_ui` HTML/SVG widget) | Interactive Antigravity chat when sliders, toggles, or live inspection add pedagogical value | Keep inline widgets `<= 450px` tall using semantic theme variables; pair with Tier 1 or Tier 2 files for persistent repo docs. |
| **4** | **Verified Mermaid** (` ```mermaid `) | Plain-text inline Markdown environments where external image/SVG files are disallowed | Use only supported diagram types (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram`, `xychart-beta`) and quote every label containing punctuation. |

### Step 3 — Deterministic Tier-2 Fallback & Versioning

Always stamp explicit semantic versions (`vMAJOR.MINOR.PATCH`) on both documentation and visual assets:
- **Docs**: Add `<!-- [DOC-VERSION: v1.0.0] -->` directly below `<!-- [LAYER: UI] -->` (and use versioned filenames such as `BENCHMARK_REPORT_v2.0.0.md` for snapshot releases).
- **Visuals**: Include `_vX.Y.Z` in filenames (e.g., `01_arena_v2.0.0.jpg` or `01_arena_v2.0.0.svg`). Tier-2 SVGs automatically embed `data-visual-version="vX.Y.Z"` and a versioned footer.

When Tier 1 is unavailable or fails after 1 retry, render versioned 16:9 SVG plates directly into the target docs directory:

```bash
# Render versioned plates from custom grounded VisualPlateSpec JSON (or omit --spec to auto-plan)
meow-joy visual render --spec plates.json --out /path/to/repo/docs/visuals --version v1.0.0 --theme dark --guide

# Or run the all-in-one phase-completion trigger script with versioning, Tier-2 fallback, archive seal & re-check:
bash .agents/skills/visual-docs/scripts/trigger-visual-docs.sh \
  --target /path/to/repo \
  --fallback-render /path/to/repo/docs/visuals \
  --version v2.0.0 \
  --theme dark \
  --sweep-apply
```

Via `meow-joy/v1` protocol (`meow-joy serve`), invoke `"visual.render"` with `{ "root": "...", "outDir": "...", "version": "v2.0.0", "theme": "dark", "writeGuide": true, "specs": [...] }`.

### Step 4 — Non-Destructive Archive & Seal Sweeper (Never Delete Old Versions)

Whenever new doc or visual versions supersede older ones (or `docs-check` prints `[VISUAL-SWEEP READY]`), sweep old versions into a separate, tamper-evident sealed archive directory (default: `<repo>/.meow-joy-archive/docs-visuals/<seal_id>/`)—**never `rm` old docs or visuals directly**:

```bash
# 1. Mode A (Dry-run preview — shows superseded versions & active latest preserved)
meow-joy visual sweep /path/to/repo

# 2. Mode B (Archive, BLAKE3-verify, write SEAL.json + Merkle root, set read-only, then clean active tree)
meow-joy visual sweep /path/to/repo --apply --reason "release-v2.0.0-docs-refresh"

# Optional: also archive unreferenced orphan visuals in docs/visuals/results
meow-joy visual sweep /path/to/repo --apply --include-orphans

# 3. Cryptographically verify every sealed archive bundle (Merkle root + BLAKE3 + read-only bits)
meow-joy visual verify-archive /path/to/repo
```

**Zero-Deletion Invariant**: `meow-joy visual sweep` copies each superseded asset into the archive, verifies its `blake3` digest byte-for-byte, writes `SEAL.json` with a Merkle root, locks all archived files and `SEAL.json` read-only, and ONLY THEN removes the superseded copy from the active directory. The highest SemVer in every doc/visual family is always preserved.

### Step 5 — Embed, Tag & Re-Verify (Zero Broken Links)

1. Save active repo visuals with clean versioned filenames (no random timestamps) under `docs/visuals/` or `results/` (e.g., `01_architecture_arena_v2.0.0.svg`).
2. Keep artifact copies intact if embedding inside an Antigravity chat artifact carousel; use relative `./` paths inside repository Markdown files.
3. Ensure every image has descriptive alt-text (`![Plate 1 — ...](./01_...)`) and every Markdown guide starts with `<!-- [LAYER: UI] -->` and `<!-- [DOC-VERSION: vX.Y.Z] -->`.
4. Re-run `meow-joy docs-check /path/to/repo` and `meow-joy visual verify-archive /path/to/repo` to confirm **0 broken links, 0 missing headers, 0 empty alt-text, and 100% verified sealed archives**.

## References

- [Pedagogy, 4 Plate Archetypes, Design Tokens & Visual QA Checklist](./references/pedagogy-and-design-system.md)
- [4-Tier Fallback Decision Matrix, JSON Schemas & RPC Contracts](./references/fallback-ladder-and-schemas.md)
- [Executable Phase-Completion Trigger Script](./scripts/trigger-visual-docs.sh)
