<!-- [LAYER: UI] -->
# KB-11: MEOW-JOY IDE Diagnostics and Agent Skills

## VS Code MEOW-JOY Integration

[`src/ui/vscode/joyDiagnostics.ts`](../../src/ui/vscode/joyDiagnostics.ts) and [`src/ui/vscode/commands.ts`](../../src/ui/vscode/commands.ts) integrate **MEOW-JOY** directly into VS Code:

- **Check-on-Save (`meowacc.joy.checkOnSave`)**: Runs scoped MEOW-JOY checks on file save and surfaces findings in the VS Code **Problems** panel.
- **Command Palette Actions**: `MEOW-JOY: Check Workspace` (`meowacc.joyCheckWorkspace`), `MEOW-JOY: Heal Headers & Rot` (`meowacc.joyHealWorkspace`), `MEOW-JOY: Run Trust Scan` (`meowacc.joyTrustScan`), `MEOW-JOY: Explain Rule Code` (`meowacc.joyExplainCode`), `MEOW-JOY: Initialize Workspace` (`meowacc.joyInitWorkspace`), and `MEOW-JOY: Open Studio Tab` (`meowacc.showJoyStudio`).

## Canonical Agent Skills (`.agents/skills/` — Added in `56d11aa`)

| Skill | Entrypoint | Purpose |
| :--- | :--- | :--- |
| **`trust-integrity`** | [`.agents/skills/trust-integrity/SKILL.md`](../../.agents/skills/trust-integrity/SKILL.md) | Evidence-driven security, systems integrity, Levels 0–5 verification, and `meow-joy trust` scanning. |
| **`dogfood-qa`** | [`.agents/skills/dogfood-qa/SKILL.md`](../../.agents/skills/dogfood-qa/SKILL.md) | Risk-based regression economics and blast-radius validation. |
| **`visual-docs`** | [`.agents/skills/visual-docs/SKILL.md`](../../.agents/skills/visual-docs/SKILL.md) | 4-tier visual plate generation (`image-generator` → `meow-joy visual render` SVG → `generative_ui` → Mermaid) & sealed archive sweeping. |
| **`zenith-long-horizon`** | [`.agents/skills/zenith-long-horizon/SKILL.md`](../../.agents/skills/zenith-long-horizon/SKILL.md) | Fixed-floor architectural invariants, bounded state, and deterministic concurrency barriers. |

## Verification

- [`src/ui/vscode/__tests__/joyDiagnostics.test.ts`](../../src/ui/vscode/__tests__/joyDiagnostics.test.ts)
- [`src/__tests__/architectureInvariants.test.ts`](../../src/__tests__/architectureInvariants.test.ts)
