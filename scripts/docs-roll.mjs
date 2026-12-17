#!/usr/bin/env node
/** [LAYER: INFRASTRUCTURE] */
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
function flagValue(name) {
  const idx = argv.indexOf(name);
  return idx >= 0 && idx + 1 < argv.length && !argv[idx + 1].startsWith("--") ? argv[idx + 1] : "";
}
const hasFlag = (name) => argv.includes(name);

const checkOnly = hasFlag("--check");
const dryRun = hasFlag("--dry-run");
const jsonOutput = hasFlag("--json");
const promote = hasFlag("--promote") || !checkOnly;
const releaseVersion = flagValue("--release").replace(/^v/, "").trim();
const explicitDate = flagValue("--date").trim();
const today = explicitDate || new Date().toISOString().slice(0, 10);
const root = path.resolve(flagValue("--root") || process.cwd());

const AUTOROLL_START = "<!-- AUTOROLL:START -->";
const AUTOROLL_END = "<!-- AUTOROLL:END -->";
const MAX_ROOT_LINES = 160;
const NOW_WIP_TARGET = 3;
const NEXT_WIP_TARGET = 3;
const VALID_STATUSES = new Set(["active", "ready", "planned", "investigating", "blocked", "completed", "done", "rolled"]);

const HORIZONS = [
  { key: "now", file: "now.md", title: "Now", desc: "Immediate active engineering & verification priorities", defaultStatus: "Active" },
  { key: "next", file: "next.md", title: "Next", desc: "Upcoming queued work ready for promotion", defaultStatus: "Ready" },
  { key: "later", file: "later.md", title: "Later", desc: "Longer-term architecture & scale investments", defaultStatus: "Planned" },
  { key: "discovery", file: "discovery.md", title: "Discovery", desc: "Open technical investigations & questions", defaultStatus: "Investigating" },
];

const cleanTitle = (raw) => raw.replace(/^\d+\.\s*/, "").trim();

class StagedFs {
  constructor() {
    this.staged = new Map();
  }
  read(rel) {
    if (this.staged.has(rel)) return this.staged.get(rel);
    return fs.readFileSync(path.join(root, rel), "utf8");
  }
  exists(rel) {
    return this.staged.has(rel) || fs.existsSync(path.join(root, rel));
  }
  stage(rel, nextContent, changes, diffs) {
    const prev = this.exists(rel) ? this.read(rel) : "";
    if (prev === nextContent) return false;
    diffs.push(rel);
    this.staged.set(rel, nextContent);
    changes.push(rel);
    return true;
  }
  commitAtomic() {
    for (const [rel, content] of this.staged.entries()) {
      const full = path.join(root, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      const tmp = `${full}.rolltmp-${process.pid}`;
      fs.writeFileSync(tmp, content, "utf8");
      fs.renameSync(tmp, full);
    }
  }
}

function replaceAutorollBlock(content, replacement, rel) {
  const s = content.indexOf(AUTOROLL_START);
  const e = content.indexOf(AUTOROLL_END);
  if (s < 0 || e < 0 || e < s) throw new Error(`${rel} is missing <!-- AUTOROLL:START --> / <!-- AUTOROLL:END --> markers`);
  return `${content.slice(0, s + AUTOROLL_START.length)}\n${replacement.trim()}\n${content.slice(e)}`;
}

function splitSections(md, headingPrefix) {
  const lines = md.split(/\r?\n/);
  const items = [];
  const prefix = [];
  let cur = null;
  for (const line of lines) {
    if (line.startsWith(headingPrefix)) {
      if (cur) items.push(cur);
      cur = { title: line.slice(headingPrefix.length).trim(), lines: [line] };
    } else if (cur) {
      cur.lines.push(line);
    } else {
      prefix.push(line);
    }
  }
  if (cur) items.push(cur);
  return { prefix: prefix.join("\n").trimEnd(), items };
}

function itemField(item, fieldName) {
  const m = item.lines.join("\n").match(new RegExp(`^-\\s*\\*\\*${fieldName}:\\*\\*\\s*(.+)$`, "im"));
  return m ? m[1].trim() : "";
}

function setItemStatus(item, nextStatus) {
  let replaced = false;
  item.lines = item.lines.map((l) => {
    if (/^-\s*\*\*Status:\*\*/i.test(l)) {
      replaced = true;
      return `- **Status:** ${nextStatus}`;
    }
    return l;
  });
  if (!replaced) item.lines.splice(1, 0, `- **Status:** ${nextStatus}`);
}

const isCompletedItem = (item) => {
  const st = itemField(item, "Status").toLowerCase();
  return st === "completed" || st === "done" || st === "rolled" || item.lines.some((l) => /^-\s*\[[xX]\]\s+/.test(l));
};

function rewriteRelativeLinks(text, fromDirRel, toDirRel) {
  return text.replace(/(\[[^\]]*\]\()([^)\n]+)(\))/g, (m, p1, target, p3) => {
    const t = target.trim();
    if (!t || t.startsWith("#") || /^(https?:|mailto:|tel:|data:)/i.test(t)) return m;
    const [pathname, suffix = ""] = t.split(/([?#].*)/, 2);
    const resolved = path.resolve(root, fromDirRel, pathname);
    let rel = path.relative(path.join(root, toDirRel), resolved).split(path.sep).join("/");
    if (!rel) rel = ".";
    return `${p1}${rel}${suffix}${p3}`;
  });
}

function formatH3Items(prefix, items) {
  const body = items.map((it) => it.lines.join("\n").trim()).filter(Boolean).join("\n\n");
  return body ? `${prefix}\n\n${body}\n` : `${prefix}\n`;
}

function renumberItems(items) {
  return items.map((it, idx) => {
    const t = `${idx + 1}. ${cleanTitle(it.title)}`;
    return { title: t, lines: [`### ${t}`, ...it.lines.slice(1)] };
  });
}

function rollRoadmap(sfs, changes, diffs) {
  const parsed = {};
  const completed = [];
  const seenTitles = new Map();

  for (const h of HORIZONS) {
    const rel = `docs/roadmap/${h.file}`;
    const raw = sfs.read(rel);
    if (!raw.startsWith("<!-- [LAYER: UI] -->")) diffs.push(`${rel} missing <!-- [LAYER: UI] --> header`);
    const sec = splitSections(raw, "### ");
    const active = [];
    for (const item of sec.items) {
      const cleaned = cleanTitle(item.title);
      const norm = cleaned.toLowerCase();
      if (seenTitles.has(norm)) diffs.push(`Duplicate roadmap item '${cleaned}' in ${rel}`);
      else seenTitles.set(norm, rel);
      const st = itemField(item, "Status").toLowerCase();
      if (st && !VALID_STATUSES.has(st)) diffs.push(`Invalid status '${st}' on '${cleaned}' in ${rel}`);
      if (isCompletedItem(item)) completed.push({ horizon: h.title, item });
      else active.push(item);
    }
    parsed[h.key] = { rel, prefix: sec.prefix, items: active };
  }
  if (completed.length > 0 && checkOnly) diffs.push("docs/roadmap/* contains unrolled Completed items; run npm run docs:roll");

  if (!checkOnly && completed.length > 0) {
    const archiveRel = "docs/roadmap/archive.md";
    const archiveRaw = sfs.read(archiveRel);
    const bullets = completed.map(({ horizon, item }) => {
      const goal = itemField(item, "Goal") || itemField(item, "Question") || "Completed.";
      return `- **[${horizon}] ${cleanTitle(item.title)}** — ${goal}`;
    }).join("\n");
    const idx = archiveRaw.indexOf("\n## ");
    const block = `## Rolled ${today}\n\n${bullets}\n\n`;
    const nextArchive = idx >= 0 ? `${archiveRaw.slice(0, idx + 1)}${block}${archiveRaw.slice(idx + 1)}` : `${archiveRaw.trimEnd()}\n\n${block}`;
    sfs.stage(archiveRel, nextArchive, changes, diffs);
  }

  let promotedCount = 0;
  if (!checkOnly && promote) {
    while (parsed.now.items.length < NOW_WIP_TARGET) {
      const rIdx = parsed.next.items.findIndex((it) => itemField(it, "Status").toLowerCase() === "ready");
      if (rIdx < 0) break;
      const [item] = parsed.next.items.splice(rIdx, 1);
      setItemStatus(item, "Active");
      parsed.now.items.push(item);
      promotedCount += 1;
    }
    while (parsed.next.items.length < NEXT_WIP_TARGET && parsed.later.items.length > 0) {
      const lIdx = parsed.later.items.findIndex((it) => ["ready", "planned"].includes(itemField(it, "Status").toLowerCase()));
      if (lIdx < 0) break;
      const [item] = parsed.later.items.splice(lIdx, 1);
      setItemStatus(item, "Ready");
      parsed.next.items.push(item);
      promotedCount += 1;
    }
  }

  for (const h of HORIZONS) {
    parsed[h.key].items = renumberItems(parsed[h.key].items);
    if (!checkOnly) sfs.stage(parsed[h.key].rel, formatH3Items(parsed[h.key].prefix, parsed[h.key].items), changes, diffs);
  }

  const decisions = splitSections(sfs.read("docs/roadmap/decision-log.md"), "### ").items;
  const archivedCount = [...sfs.read("docs/roadmap/archive.md").matchAll(/^- /gm)].length;
  const roadmapIndexBlock = [
    "## Horizon Files", "", "| File | Purpose | Active Items |", "|---|---|---:|",
    ...HORIZONS.map((h) => `| [\`${h.file}\`](${h.file}) | ${h.desc} | ${parsed[h.key].items.length} |`),
    `| [\`decision-log.md\`](decision-log.md) | Durable strategic & governance decisions | ${decisions.length} |`,
    `| [\`archive.md\`](archive.md) | Rolled & completed milestones | ${archivedCount} |`,
  ].join("\n");
  sfs.stage("docs/roadmap/README.md", replaceAutorollBlock(sfs.read("docs/roadmap/README.md"), roadmapIndexBlock, "docs/roadmap/README.md"), changes, diffs);

  const renderList = (items) => items.map((it) => {
    const st = itemField(it, "Status");
    const summary = rewriteRelativeLinks(itemField(it, "Goal") || itemField(it, "Question"), "docs/roadmap", ".");
    return `- **${cleanTitle(it.title)}**${st ? ` *(${st})*` : ""}: ${summary}`;
  }).join("\n");

  const currentRootRoadmap = sfs.read("ROADMAP.md");
  const existingSyncMatch = currentRootRoadmap.match(/## Horizon Index \(`docs\/roadmap\/` · Synced (\d{4}-\d{2}-\d{2})\)/);
  const effectiveSyncDate = checkOnly && !explicitDate && existingSyncMatch ? existingSyncMatch[1] : today;

  const rootRoadmapBlock = [
    `## Horizon Index (\`docs/roadmap/\` · Synced ${effectiveSyncDate})`, "", "| Horizon | Focus | Items | Source |", "|---|---|---:|---|",
    ...HORIZONS.map((h) => `| **${h.title}** | ${h.desc} | ${parsed[h.key].items.length} | [\`docs/roadmap/${h.file}\`](docs/roadmap/${h.file}) |`),
    `| **Decision Log** | Durable architectural & governance decisions | ${decisions.length} | [\`docs/roadmap/decision-log.md\`](docs/roadmap/decision-log.md) |`,
    `| **Completed Archive** | Rolled & completed milestones | ${archivedCount} | [\`docs/roadmap/archive.md\`](docs/roadmap/archive.md) |`, "",
    "## Now", "", renderList(parsed.now.items) || "- *Empty*", "",
    "## Next", "", renderList(parsed.next.items) || "- *Empty*", "",
    "## Later & Discovery", "",
    ...parsed.later.items.map((it) => `- **Later — ${cleanTitle(it.title)}:** ${rewriteRelativeLinks(itemField(it, "Goal"), "docs/roadmap", ".")}`),
    ...parsed.discovery.items.map((it) => `- **Discovery — ${cleanTitle(it.title)}:** ${rewriteRelativeLinks(itemField(it, "Question"), "docs/roadmap", ".")}`), "",
    "## Recent Decisions", "",
    ...decisions.slice(0, 3).map((d) => `- **${d.title}** — ${rewriteRelativeLinks(itemField(d, "Decision"), "docs/roadmap", ".")}`),
  ].join("\n");

  const nextRootRoadmap = replaceAutorollBlock(currentRootRoadmap, rootRoadmapBlock, "ROADMAP.md");
  if (nextRootRoadmap.split(/\r?\n/).length > MAX_ROOT_LINES) diffs.push(`ROADMAP.md exceeds ${MAX_ROOT_LINES} line cap`);
  sfs.stage("ROADMAP.md", nextRootRoadmap, changes, diffs);
  return { rolledRoadmapCount: completed.length, promotedCount };
}

function summarizeSliceText(rel, text) {
  if (!text.startsWith("<!-- [LAYER: UI] -->")) throw new Error(`${rel} missing <!-- [LAYER: UI] --> header`);
  const titleMatch = text.match(/^#\s+(.+)$/m);
  const title = titleMatch ? titleMatch[1].trim() : path.basename(rel);
  const bullets = [...text.matchAll(/^- \*\*([^*]+)\*\*(.*)$/gm)].map((m) => ({ heading: m[1].trim(), rest: m[2].trimEnd() }));
  return { title, bullets, text };
}

function performReleaseRoll(sfs, version, unreleasedText, changes, diffs) {
  if (!/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(version)) throw new Error(`Invalid --release version '${version}'`);
  if (!/^- /m.test(unreleasedText)) throw new Error("docs/changelog/unreleased.md has no bullet entries to release");
  const bodyIdx = unreleasedText.indexOf("### ");
  const body = bodyIdx >= 0 ? unreleasedText.slice(bodyIdx).trim() : unreleasedText.trim();
  const targetRel = `docs/changelog/${version}.md`;
  if (sfs.exists(targetRel)) throw new Error(`${targetRel} already exists`);
  sfs.stage(targetRel, `<!-- [LAYER: UI] -->\n# Changelog — v${version}\n\nReleased ${today}.\n\n${body}\n`, changes, diffs);
  sfs.stage("docs/changelog/unreleased.md", [
    "<!-- [LAYER: UI] -->", "# Changelog — Unreleased", "",
    "Active unreleased changes staged for the next release. Run `node scripts/docs-roll.mjs --release <version>` to roll this file into a versioned release slice.", "",
    "### Security & Hardening", "", "### Added", "", "### Changed", "", "### Fixed", "",
  ].join("\n"), changes, diffs);
}

function rollChangelog(sfs, changes, diffs) {
  const unreleasedRel = "docs/changelog/unreleased.md";
  let unreleasedText = sfs.read(unreleasedRel);
  if (!checkOnly && releaseVersion) {
    performReleaseRoll(sfs, releaseVersion, unreleasedText, changes, diffs);
    unreleasedText = sfs.read(unreleasedRel);
  }

  const diskFiles = fs.readdirSync(path.join(root, "docs/changelog")).filter((f) => f.endsWith(".md") && f !== "README.md");
  const stagedFiles = [...sfs.staged.keys()]
    .filter((k) => k.startsWith("docs/changelog/") && k.endsWith(".md") && k !== "docs/changelog/README.md")
    .map((k) => path.basename(k));
  const allFiles = [...new Set([...diskFiles, ...stagedFiles])].sort((a, b) => (a === "unreleased.md" ? -1 : b === "unreleased.md" ? 1 : b.localeCompare(a)));

  const rows = [];
  const rootArchiveRows = [];
  let unreleasedSummary = null;
  for (const name of allFiles) {
    const rel = `docs/changelog/${name}`;
    const info = summarizeSliceText(rel, sfs.read(rel));
    if (name === "unreleased.md") unreleasedSummary = info;
    const count = info.bullets.length || [...info.text.matchAll(/^- /gm)].length;
    const scope = info.title.replace(/^Changelog(?:\s+Archive)?\s+—\s+/i, "");
    rows.push(`| [\`${name}\`](${name}) | ${scope} | ${count} |`);
    rootArchiveRows.push(`| [\`docs/changelog/${name}\`](docs/changelog/${name}) | ${scope} | ${count} |`);
  }

  sfs.stage("docs/changelog/README.md", replaceAutorollBlock(sfs.read("docs/changelog/README.md"), ["## Changelog Slices", "", "| Slice | Scope | Entries |", "|---|---|---:|", ...rows].join("\n"), "docs/changelog/README.md"), changes, diffs);

  const highlights = unreleasedSummary && unreleasedSummary.bullets.length > 0
    ? unreleasedSummary.bullets.map((b) => `- **${b.heading}**${rewriteRelativeLinks(b.rest, "docs/changelog", ".")}`).join("\n")
    : "- No unreleased changes staged. See recent releases below.";
  const rootClBlock = [
    "## Unreleased Highlights", "", highlights, "",
    "See [`docs/changelog/unreleased.md`](docs/changelog/unreleased.md) for full detailed sub-bullets.", "",
    "## Changelog Archive Index (`docs/changelog/`)", "", "| Slice | Scope | Entries |", "|---|---|---:|", ...rootArchiveRows,
  ].join("\n");
  const nextRootCl = replaceAutorollBlock(sfs.read("CHANGELOG.md"), rootClBlock, "CHANGELOG.md");
  if (nextRootCl.split(/\r?\n/).length > MAX_ROOT_LINES) diffs.push(`CHANGELOG.md exceeds ${MAX_ROOT_LINES} line cap`);
  sfs.stage("CHANGELOG.md", nextRootCl, changes, diffs);
  return { slicesCount: allFiles.length, unreleasedCount: unreleasedSummary?.bullets.length ?? 0 };
}

const sfs = new StagedFs();
const changes = [];
const diffs = [];
const roadmapStats = rollRoadmap(sfs, changes, diffs);
const changelogStats = rollChangelog(sfs, changes, diffs);

if (!checkOnly && !dryRun && diffs.length > 0) {
  const hardErrors = diffs.filter((d) => !sfs.staged.has(d));
  if (hardErrors.length > 0) throw new Error(`Refusing non-atomic roll:\n${hardErrors.join("\n")}`);
  sfs.commitAtomic();
}

if (jsonOutput) console.log(JSON.stringify({ ok: !checkOnly || diffs.length === 0, checkOnly, dryRun, roadmapStats, changelogStats, changes, diffs }, null, 2));
if (checkOnly) {
  if (diffs.length > 0) {
    if (!jsonOutput) {
      console.error("docs:roll:check failed — run `npm run docs:roll` to synchronize:");
      for (const d of diffs) console.error(`- ${d}`);
    }
    process.exit(1);
  }
  if (!jsonOutput) console.log("docs:roll:check OK — ROADMAP.md, CHANGELOG.md, docs/roadmap/, and docs/changelog/ are synchronized");
} else if (!jsonOutput) {
  console.log(`docs:roll${dryRun ? " (dry-run)" : ""} OK — ${changes.length} file(s) updated; roadmap rolled=${roadmapStats.rolledRoadmapCount}, promoted=${roadmapStats.promotedCount}; changelog slices=${changelogStats.slicesCount}, unreleased=${changelogStats.unreleasedCount}`);
}
