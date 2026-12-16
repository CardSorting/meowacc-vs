/** [LAYER: CORE] */
import { getHostProvider, getSecurityGuard } from "@domain/interfaces/index";
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";
import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { BooleanResponse, Empty, StringArrays } from "@shared/proto/dietcode/common";
import { FileSearchResults, FileInfo, GitCommit, GitCommits, RelativePaths, } from "@shared/proto/dietcode/file";
const execFileAsync = promisify(execFile);
async function getPrimaryWorkspaceRoot() {
    try {
        const ws = await getHostProvider().hostBridge.workspaceClient.getWorkspacePaths({});
        return ws.paths?.[0] || process.cwd();
    }
    catch {
        return process.cwd();
    }
}
export async function copyToClipboard(_controller, request) {
    await getHostProvider().hostBridge.envClient.clipboardWriteText(request);
    return Empty.create({});
}
export async function openFile(_controller, request) {
    await getHostProvider().hostBridge.windowClient.openFile({ filePath: request.value });
    return Empty.create({});
}
export async function openImage(_controller, request) {
    if (/^https?:/i.test(request.value)) {
        await getHostProvider().hostBridge.envClient.openExternal(request);
    }
    else {
        await getHostProvider().hostBridge.windowClient.openFile({ filePath: request.value });
    }
    return Empty.create({});
}
const IMAGE_MIME_BY_EXT = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
};
const MAX_IMAGE_DATA_URL_BYTES = 10 * 1024 * 1024;
export async function openMention(controller, request) {
    const value = request.value.trim();
    if (!value) {
        return Empty.create({});
    }
    if (/^https?:/i.test(value)) {
        await getHostProvider().hostBridge.envClient.openExternal({ value });
        return Empty.create({});
    }
    if (value === "git-changes") {
        const rt = await controller.ensureRuntime();
        if (rt) {
            const changes = await rt
                .request("changes.list", {})
                .catch(() => undefined);
            const files = changes?.entries ?? changes?.files ?? [];
            const diffs = [];
            for (const f of files.slice(0, 12)) {
                const d = await rt.request("changes.read", { path: f.path }).catch(() => undefined);
                diffs.push(`=== ${f.path} (${f.status ?? "modified"}) ===\n${d?.diff ?? d?.content ?? ""}`);
            }
            await getHostProvider().hostBridge.windowClient.openDiff({
                title: "Git Working Changes",
                content: diffs.length > 0 ? diffs.join("\n\n") : "No uncommitted changes.",
                language: "diff",
            });
        }
        return Empty.create({});
    }
    if (/^[0-9a-f]{7,40}$/i.test(value)) {
        const rt = await controller.ensureRuntime();
        if (rt) {
            const res = await rt.request("git.show", { commit: value }).catch(() => undefined);
            await getHostProvider().hostBridge.windowClient.openDiff({
                title: `Commit ${value.slice(0, 8)}`,
                content: res?.diff ?? res?.content ?? `Commit ${value}`,
                language: "diff",
            });
            return Empty.create({});
        }
    }
    return openFileRelativePath(controller, request);
}
export async function searchCommits(controller, request) {
    const root = await getPrimaryWorkspaceRoot();
    const query = request.value.trim().toLowerCase();
    if (controller.runtime?.isRunning()) {
        try {
            const res = await controller.runtime.request("git.log", {});
            const commits = (res?.commits ?? [])
                .filter((c) => !query || (c.subject ?? "").toLowerCase().includes(query) || (c.hash ?? "").includes(query))
                .slice(0, 30)
                .map((c) => GitCommit.create({
                hash: c.hash ?? "",
                shortHash: c.shortHash ?? (c.hash ?? "").slice(0, 7),
                subject: c.subject ?? "",
                author: c.author ?? "",
                date: c.date ?? "",
            }));
            return GitCommits.create({ commits });
        }
        catch {
            // fall through to git CLI
        }
    }
    try {
        const { stdout } = await execFileAsync("git", ["log", "-n", "30", "--format=%H%x09%h%x09%s%x09%an%x09%ad", "--date=short"], { cwd: root, timeout: 5000 });
        const commits = stdout
            .split(/\r?\n/)
            .filter(Boolean)
            .map((line) => {
            const [hash = "", shortHash = "", subject = "", author = "", date = ""] = line.split("\t");
            return GitCommit.create({ hash, shortHash, subject, author, date });
        })
            .filter((c) => !query || c.subject.toLowerCase().includes(query) || c.hash.toLowerCase().includes(query));
        return GitCommits.create({ commits });
    }
    catch {
        return GitCommits.create({ commits: [] });
    }
}
export async function selectFiles(_controller, request) {
    const res = await getHostProvider().hostBridge.windowClient.showOpenDialog({
        canSelectMany: true,
        fileExtensions: request.value ? ["png", "jpg", "jpeg", "webp", "gif", "svg"] : [],
    });
    const images = [];
    const files = [];
    for (const filePath of res.paths ?? []) {
        const ext = path.extname(filePath).toLowerCase();
        const mime = IMAGE_MIME_BY_EXT[ext];
        if (mime) {
            try {
                const stat = await fs.stat(filePath);
                if (stat.size <= MAX_IMAGE_DATA_URL_BYTES) {
                    const buf = await fs.readFile(filePath);
                    images.push(`data:${mime};base64,${buf.toString("base64")}`);
                    continue;
                }
            }
            catch {
                // Fall through to file path if unreadable
            }
        }
        files.push(filePath);
    }
    return StringArrays.create({
        values1: images,
        values2: files,
    });
}
export async function getRelativePaths(_controller, request) {
    const root = await getPrimaryWorkspaceRoot();
    const paths = (request.uris ?? []).map((uri) => {
        const clean = uri.startsWith("file://") ? decodeURIComponent(uri.replace(/^file:\/\//, "")) : uri;
        const rel = path.relative(root, clean);
        return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? rel : clean;
    });
    return RelativePaths.create({ paths });
}
async function walkWorkspaceFiles(root, query, limit) {
    const results = [];
    const lowerQ = query.toLowerCase();
    const queue = [root];
    while (queue.length > 0 && results.length < limit) {
        const dir = queue.shift();
        let entries;
        try {
            entries = await fs.readdir(dir, { withFileTypes: true });
        }
        catch {
            continue;
        }
        for (const entry of entries) {
            if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "target" || entry.name === "dist") {
                continue;
            }
            const full = path.join(dir, entry.name);
            const rel = path.relative(root, full);
            if (!lowerQ || rel.toLowerCase().includes(lowerQ)) {
                results.push(FileInfo.create({
                    path: rel,
                    type: entry.isDirectory() ? "folder" : "file",
                    label: entry.name,
                }));
                if (results.length >= limit)
                    break;
            }
            if (entry.isDirectory() && queue.length < 200) {
                queue.push(full);
            }
        }
    }
    return results;
}
export async function searchFiles(controller, request) {
    const limit = request.limit ?? 20;
    if (controller.runtime?.isRunning()) {
        try {
            const res = await controller.runtime.request("files.search", { query: request.query, limit });
            if (Array.isArray(res?.results)) {
                return FileSearchResults.create({
                    mentionsRequestId: request.mentionsRequestId,
                    results: res.results.slice(0, limit).map((r) => FileInfo.create({
                        path: r.path,
                        type: r.type ?? "file",
                        label: r.label ?? path.basename(r.path),
                    })),
                });
            }
        }
        catch {
            // fall through to fs walk
        }
    }
    const root = await getPrimaryWorkspaceRoot();
    const results = await walkWorkspaceFiles(root, request.query, limit);
    return FileSearchResults.create({
        mentionsRequestId: request.mentionsRequestId,
        results,
    });
}
export async function openDiskConversationHistory(controller, request) {
    await controller.selectTask(request.value);
    return Empty.create({});
}
export async function ifFileExistsRelativePath(_controller, request) {
    const root = await getPrimaryWorkspaceRoot();
    const safeTarget = await getSecurityGuard().resolveSafeWorkspacePath(root, request.value);
    if (!safeTarget) {
        return BooleanResponse.create({ value: false });
    }
    try {
        await fs.access(safeTarget);
        return BooleanResponse.create({ value: true });
    }
    catch {
        return BooleanResponse.create({ value: false });
    }
}
export async function openFileRelativePath(_controller, request) {
    const root = await getPrimaryWorkspaceRoot();
    let target = request.value;
    if (!path.isAbsolute(request.value)) {
        const safeTarget = await getSecurityGuard().resolveSafeWorkspacePath(root, request.value);
        if (!safeTarget) {
            throw new RpcError(RpcErrorCode.PERMISSION_DENIED, "Path escapes workspace boundary");
        }
        target = safeTarget;
    }
    await getHostProvider().hostBridge.windowClient.openFile({ filePath: target });
    return Empty.create({});
}
export async function openFocusChainFile(_controller, request) {
    return openFileRelativePath(_controller, request);
}
//# sourceMappingURL=index.js.map