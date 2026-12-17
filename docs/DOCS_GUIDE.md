<!-- [LAYER: UI] -->
# Documentation Guide

This guide defines the documentation system for **MEOWACC-VS**. It follows the Diátaxis distinction between tutorials, how-to procedures, reference, and explanation, while preserving architectural decisions, operational recovery, incident learnings, and git history as separate records.

## Principles

1. **Documentation follows implementation.** Claims about behavior, RPC counts, test counts, and commit history link to the owning code, test, or verified git/tool output.
2. **Use the right document type.** Normative rules, procedures, reference, rationale, incidents, and commit history have distinct homes.
3. **Use repository-relative links.** Internal Markdown links must resolve within the repository and must never depend on a developer's local path (`file:///Users/...`).
4. **Keep evidence and interpretation separate.** Label verified test/tool outputs, git-history facts, and fault-injection simulations explicitly.
5. **Make indexes complete.** Every document in a maintained collection is linked from its directory `README.md` and the portal page.
6. **Treat documentation as a change surface.** Update affected pages, indexes, maps, and `docs/changelog/unreleased.md` with behavior or architecture changes.

## Where content belongs

| Need | Location | Content |
|---|---|---|
| Learn the system or make a first change | [Getting Started](GETTING_STARTED.md), [Engineering Wiki](wiki/README.md) | Tutorials and conceptual explanations |
| State a binding architectural rule | [Constitution](CONSTITUTION.md), [`AGENTS.md`](../AGENTS.md) | Normative invariants and 5-zone constraints |
| Record a durable design choice | [ADRs](adr/README.md) | Context, options, decision, consequences, verification |
| Explain an operational recovery procedure | [Playbooks](playbooks/README.md) | Triage signals, safety invariant, remediation steps, verification |
| Describe a regression or fault-injection lesson | [Post-mortems](post-mortems/README.md) | Summary, root cause, action items, lessons learned, verification |
| Define stable implementation behavior | [Knowledgebase](knowledgebase/README.md) | Architecture, RPCs, Zenith storage, runtime, UI, and STT reference |
| Trace commit-by-commit repository evolution | [Git History](history/README.md) | Complete chronicle from commit `4505a6c` (`v0.1.0`) to `HEAD` |
| Explain repository navigation and ownership | [Project Map](PROJECT_MAP.md), [Code-to-Doc Map](CODE_TO_DOC_MAP.md) | Paths, zones, and documentation ownership |

## Required style

- Start every Markdown file with `<!-- [LAYER: UI] -->` on line 1 (except `.agents/skills/**` which may lead with YAML `---` frontmatter).
- Use one H1 title, sentence-case section headings, short paragraphs, and tables for structured comparisons.
- Use fenced code blocks with a language identifier (`bash`, `typescript`, `mermaid`, `protobuf`, `text`).
- Use descriptive links with repository-relative targets. Never commit `file:///Users/...` or absolute filesystem links.
- Quote Mermaid node labels containing punctuation (`A["Label (Detail)"]`).

## Templates and required sections

- ADRs use [`adr/0000-adr-template.md`](adr/0000-adr-template.md) and require `## Status`, `## Context`, `## Decision`, `## Consequences`, and `## Verification`.
- Playbooks require `## Triage at a glance`, `## Remediation steps`, and `## Verification`.
- Post-mortems use [`post-mortems/0000-postmortem-template.md`](post-mortems/0000-postmortem-template.md) and require `## Summary`, `## Root cause`, `## Action items`, `## Lessons learned`, and `## Verification`.

## Change workflow

1. Find the owning page in [Code-to-Doc Map](CODE_TO_DOC_MAP.md).
2. Edit the content and every affected directory `README.md` index.
3. Check that the top layer tag is `<!-- [LAYER: UI] -->` and all links are repository-relative.
4. Run `npm run docs:check` and `npm run docs:roll:check`.
5. Run `npm run build:all && npm test && npm run test:webview` when code or configuration changes.

See [Maintainer Guide](MAINTAINER.md) for review and release checks.
