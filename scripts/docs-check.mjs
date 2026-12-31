#!/usr/bin/env node
/** [LAYER: INFRASTRUCTURE] */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const jsonOutput = args.includes("--json");
const rootArg = args.find((arg) => !arg.startsWith("-")) ?? ".";
const root = path.resolve(rootArg);
const errors = [];

const requiredFiles = [
  "README.md",
  "AGENTS.md",
  "SOUL.md",
  "CONTRIBUTING.md",
  "CODE_OF_CONDUCT.md",
  "SECURITY.md",
  "SUPPORT.md",
  "CHANGELOG.md",
  "ROADMAP.md",
  "LICENSE",
  "docs/README.md",
  "docs/DOCS_GUIDE.md",
  "docs/CODE_TO_DOC_MAP.md",
  "docs/CODEBASE_STANDARDS.md",
  "docs/MAINTAINER.md",
  "docs/GETTING_STARTED.md",
  "docs/GLOSSARY.md",
  "docs/OPERATIONS.md",
  "docs/SECURITY_BEST_PRACTICES.md",
  "docs/RELEASING.md",
  "docs/CI_INTEGRATION.md",
  "docs/CONSTITUTION.md",
  "docs/PROJECT_MAP.md",
  "docs/adr/README.md",
  "docs/adr/0000-adr-template.md",
  "docs/playbooks/README.md",
  "docs/wiki/README.md",
  "docs/wiki/Home.md",
  "docs/knowledgebase/README.md",
  "docs/post-mortems/README.md",
  "docs/post-mortems/0000-postmortem-template.md",
  "docs/history/README.md",
  "docs/history/COMPLETE-GIT-CHRONICLE.md",
  "docs/roadmap/README.md",
  "docs/changelog/README.md",
  "docs/speech-to-text/README.md",
  "docs/visuals/VISUAL_GUIDE.md",
];

const skipDirs = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  ".meow-joy-archive",
]);

function walkMarkdown(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (
        skipDirs.has(entry.name) ||
        entry.name.startsWith(".meow-sweep-trash-") ||
        entry.name.startsWith(".heav3ns-sweep-trash-")
      ) {
        continue;
      }
      walkMarkdown(path.join(dir, entry.name), files);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

function relative(absolute) {
  return path.relative(root, absolute).split(path.sep).join("/");
}

function stripCodeMarkdown(markdown) {
  return markdown
    .replace(/(^|\n)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2[ \t]*(?=\n|$)/g, "\n")
    .replace(/`[^`\n]+`/g, "");
}

function headings(markdown) {
  return [...stripCodeMarkdown(markdown).matchAll(/^#{2,3}\s+(.+?)\s*#*\s*$/gm)].map((match) =>
    match[1].replace(/^\d+(?:\.\d+)*[.)]?\s+/, "").trim().toLowerCase(),
  );
}

function requireHeadings(rel, markdown, required) {
  const found = headings(markdown);
  for (const heading of required) {
    if (!found.includes(heading.toLowerCase())) {
      errors.push(`${rel} is missing required section: ## ${heading}`);
    }
  }
}

function parseLinkTarget(raw) {
  const trimmed = raw.trim();
  const wrapped = trimmed.match(/^<([^>]+)>/);
  return (wrapped ? wrapped[1] : trimmed.split(/\s+/, 1)[0]).replace(/\\([()])/g, "$1");
}

function checkLinks(file, markdown) {
  const rel = relative(file);
  const pattern = /!?\[[^\]]*\]\(([^)\n]+)\)/g;
  for (const match of stripCodeMarkdown(markdown).matchAll(pattern)) {
    const target = parseLinkTarget(match[1]);
    if (!target || target.startsWith("#") || /^(https?:|mailto:|tel:|data:)/i.test(target)) continue;
    if (/^file:/i.test(target) || path.isAbsolute(target)) {
      errors.push(`${rel} has a machine-specific or absolute link: ${target}`);
      continue;
    }
    const pathname = target.split(/[?#]/, 1)[0];
    if (!pathname) continue;
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      errors.push(`${rel} has an invalid escaped link: ${target}`);
      continue;
    }
    const resolved = path.resolve(path.dirname(file), decoded);
    if (!fs.existsSync(resolved)) errors.push(`${rel} links to missing path: ${target}`);
  }
}

let taxonomyIndexesChecked = 0;
function checkIndexedDirectory(directory, indexName, excluded = new Set()) {
  const dirPath = path.join(root, directory);
  const indexPath = path.join(dirPath, indexName);
  if (!fs.existsSync(indexPath)) return;
  taxonomyIndexesChecked += 1;
  const index = fs.readFileSync(indexPath, "utf8");
  for (const name of fs.readdirSync(dirPath).filter((entry) => entry.endsWith(".md"))) {
    if (name === indexName || excluded.has(name)) continue;
    if (!index.includes(name)) errors.push(`${directory}/${indexName} does not index ${name}`);
  }
}

for (const rel of requiredFiles) {
  if (!fs.existsSync(path.join(root, rel))) errors.push(`required document is missing: ${rel}`);
}

const markdownFiles = walkMarkdown(root).sort();
for (const file of markdownFiles) {
  const rel = relative(file);
  const markdown = fs.readFileSync(file, "utf8");
  if (!rel.startsWith(".agents/")) {
    const header = markdown
      .slice(0, 10_000)
      .match(/^(?:---\r?\n[\s\S]*?\r?\n---\r?\n)?<!--\s*\[LAYER:\s*(DOMAIN|CORE|INFRASTRUCTURE|PLUMBING|UI)\s*\]\s*-->/);
    if (!header) errors.push(`${rel} must start with <!-- [LAYER: UI] -->`);
    else if (header[1] !== "UI") errors.push(`${rel} is tagged ${header[1]}, expected UI`);
  }
  checkLinks(file, markdown);
}

const adrDir = path.join(root, "docs/adr");
if (fs.existsSync(adrDir)) {
  for (const file of fs.readdirSync(adrDir).filter((name) => /^ADR-\d+.*\.md$/i.test(name))) {
    const rel = `docs/adr/${file}`;
    requireHeadings(rel, fs.readFileSync(path.join(root, rel), "utf8"), [
      "Status",
      "Context",
      "Decision",
      "Consequences",
      "Verification",
    ]);
  }
}

const playbooksDir = path.join(root, "docs/playbooks");
if (fs.existsSync(playbooksDir)) {
  for (const file of fs.readdirSync(playbooksDir).filter((name) => /^PB-\d+.*\.md$/i.test(name))) {
    const rel = `docs/playbooks/${file}`;
    requireHeadings(rel, fs.readFileSync(path.join(root, rel), "utf8"), [
      "Triage at a glance",
      "Remediation steps",
      "Verification",
    ]);
  }
}

const postMortemsDir = path.join(root, "docs/post-mortems");
if (fs.existsSync(postMortemsDir)) {
  for (const file of fs.readdirSync(postMortemsDir).filter((name) => /^PM-\d+.*\.md$/i.test(name))) {
    const rel = `docs/post-mortems/${file}`;
    requireHeadings(rel, fs.readFileSync(path.join(root, rel), "utf8"), [
      "Summary",
      "Root cause",
      "Action items",
      "Lessons learned",
      "Verification",
    ]);
  }
}

checkIndexedDirectory("docs/adr", "README.md", new Set(["0000-adr-template.md"]));
checkIndexedDirectory("docs", "README.md");
checkIndexedDirectory("docs/playbooks", "README.md");
checkIndexedDirectory("docs/wiki", "README.md");
checkIndexedDirectory("docs/knowledgebase", "README.md");
checkIndexedDirectory("docs/post-mortems", "README.md", new Set(["0000-postmortem-template.md"]));
checkIndexedDirectory("docs/history", "README.md");
checkIndexedDirectory("docs/roadmap", "README.md");
checkIndexedDirectory("docs/changelog", "README.md");
checkIndexedDirectory("docs/speech-to-text", "README.md");

const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
if (!packageJson.scripts?.["docs:check"]) errors.push("package.json scripts must include docs:check");
if (!packageJson.scripts?.["docs:roll:check"]) errors.push("package.json scripts must include docs:roll:check");
if (packageJson.license !== "Apache-2.0") errors.push("package.json license must be Apache-2.0");

const licensePath = path.join(root, "LICENSE");
if (fs.existsSync(licensePath)) {
  const licenseText = fs.readFileSync(licensePath, "utf8");
  if (!licenseText.includes("Apache License") || !licenseText.includes("Version 2.0")) {
    errors.push("LICENSE must contain Apache License, Version 2.0");
  }
}

const report = {
  ok: errors.length === 0,
  root,
  markdownCount: markdownFiles.length,
  requiredCount: requiredFiles.length,
  taxonomyIndexesChecked,
  errors,
};

if (jsonOutput) {
  console.log(JSON.stringify(report, null, 2));
} else if (errors.length === 0) {
  console.log(`docs:check OK — ${markdownFiles.length} markdown files, ${requiredFiles.length} required docs, ${taxonomyIndexesChecked} indexes verified`);
} else {
  console.error(`docs:check FAILED (${errors.length} error(s)):`);
  for (const err of errors) console.error(`- ${err}`);
}

process.exit(errors.length === 0 ? 0 : 1);
