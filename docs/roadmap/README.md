<!-- [LAYER: UI] -->
# MEOWACC-VS Roadmap Directory

This directory breaks down [`ROADMAP.md`](../../ROADMAP.md) into modular, autorolling horizon files.

<!-- AUTOROLL:START -->
## Horizon Files

| File | Purpose | Active Items |
|---|---|---:|
| [`now.md`](now.md) | Immediate active engineering & verification priorities | 3 |
| [`next.md`](next.md) | Upcoming queued work ready for promotion | 3 |
| [`later.md`](later.md) | Longer-term architecture & scale investments | 2 |
| [`discovery.md`](discovery.md) | Open technical investigations & questions | 2 |
| [`decision-log.md`](decision-log.md) | Durable strategic & governance decisions | 2 |
| [`archive.md`](archive.md) | Rolled & completed milestones | 6 |
<!-- AUTOROLL:END -->

## Autorolling Workflow

- Mark any finished `### <Title>` item in `now.md`, `next.md`, `later.md`, or `discovery.md` with `- **Status:** Completed` (or `- [x]`).
- Run `npm run docs:roll` to synchronize root [`ROADMAP.md`](../../ROADMAP.md) and [`README.md`](README.md).
- Run `npm run docs:roll:check` to verify zero drift.
