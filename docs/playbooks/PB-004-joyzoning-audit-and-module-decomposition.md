<!-- [LAYER: UI] -->
# PB-004: Joyzoning Audit and Module Decomposition

- **Playbook ID**: PB-004
- **Related ADR / KB**: [ADR-0001](../adr/ADR-0001-five-zone-joyzoning-and-contractual-sovereignty.md), [KB-11](../knowledgebase/11-meow-joy-ide-diagnostics-and-skills.md)

## Triage at a glance

| Signal | Required safety invariant |
|---|---|
| `architectureInvariants.test.ts` fails, `"vscode"` is imported in `core`/`domain`/`plumbing`, or a file exceeds `800` lines (`SPI-203`). | Never weaken `stability.config.json` or bypass `[LAYER: <ZONE>]` tags to silence a finding. |

## Remediation steps

1. Run `/Users/bozoegg/Desktop/MEOW-JOY/target/release/meow-joy check . --phase post-edit --scope <file> --format compact`.
2. If `"vscode"` leaked into `CORE`, route the capability through `HostBridge` or an `I<ClassName>` interface in `src/domain/interfaces/index.ts`.
3. If a module approaches or exceeds `800` lines, split cohesive responsibilities into a sibling module in the same zone (as done in `56d11aa` for `walkthroughActivityNormalizer.ts` and `chat-wal-codec.ts`).

## Verification

```bash
npm test -- src/__tests__/architectureInvariants.test.ts
/Users/bozoegg/Desktop/MEOW-JOY/target/release/meow-joy doctor .
```
