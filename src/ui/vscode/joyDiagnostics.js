/** [LAYER: UI] */
import * as path from "node:path";
import * as vscode from "vscode";
import { ExtensionRegistryInfo } from "@plumbing/registry";
export const JOY_DIAGNOSTIC_SOURCE = "MEOW-JOY";
const SKIP_SAVE_SEGMENTS = new Set(["node_modules", ".git", "dist", "target", "build", ".venv"]);
function toDiagnosticSeverity(rawSeverity) {
    const sev = (rawSeverity ?? "").toLowerCase();
    if (sev === "error" || sev === "critical" || sev === "high" || sev === "blocking") {
        return vscode.DiagnosticSeverity.Error;
    }
    if (sev === "warning" || sev === "medium" || sev === "warn") {
        return vscode.DiagnosticSeverity.Warning;
    }
    return vscode.DiagnosticSeverity.Information;
}
function extractJoyFindings(raw) {
    if (!raw || typeof raw !== "object")
        return [];
    const obj = raw;
    if (Array.isArray(obj.findings))
        return obj.findings;
    if (Array.isArray(obj.violations))
        return obj.violations;
    if (Array.isArray(obj.issues))
        return obj.issues;
    return [];
}
export function updateJoyDiagnostics(collection, workspacePath, report, scopedRelPaths) {
    if (scopedRelPaths && scopedRelPaths.length > 0) {
        for (const rel of scopedRelPaths) {
            const abs = path.isAbsolute(rel) ? rel : path.resolve(workspacePath, rel);
            collection.delete(vscode.Uri.file(abs));
        }
    }
    else {
        collection.clear();
    }
    const byFile = new Map();
    for (const finding of extractJoyFindings(report)) {
        const rel = finding.file?.trim();
        if (!rel)
            continue;
        const absPath = path.isAbsolute(rel) ? rel : path.resolve(workspacePath, rel);
        const line = Math.max(0, (finding.line ?? 1) - 1);
        const col = Math.max(0, (finding.column ?? 1) - 1);
        const range = new vscode.Range(line, col, line, col + 1);
        const code = finding.rule ?? finding.code ?? "MEOW-JOY";
        const diag = new vscode.Diagnostic(range, `[${code}] ${finding.message ?? "Architectural or integrity finding"}`, toDiagnosticSeverity(finding.severity));
        diag.source = JOY_DIAGNOSTIC_SOURCE;
        diag.code = code;
        const existing = byFile.get(absPath) ?? [];
        existing.push(diag);
        byFile.set(absPath, existing);
    }
    for (const [filePath, diags] of byFile.entries()) {
        collection.set(vscode.Uri.file(filePath), diags);
    }
}
export class JoyCodeActionProvider {
    static providedCodeActionKinds = [vscode.CodeActionKind.QuickFix];
    provideCodeActions(_document, _range, context) {
        const joyDiags = context.diagnostics.filter((d) => d.source === JOY_DIAGNOSTIC_SOURCE || d.source === "MEOWACC Spider");
        if (joyDiags.length === 0) {
            return [];
        }
        const actions = [];
        const primary = joyDiags[0];
        const codeStr = typeof primary.code === "string" || typeof primary.code === "number" ? String(primary.code) : "";
        if (codeStr) {
            const explain = new vscode.CodeAction(`MEOW-JOY: Explain ${codeStr}`, vscode.CodeActionKind.QuickFix);
            explain.command = {
                command: ExtensionRegistryInfo.commands.JoyExplainCode,
                title: `Explain ${codeStr}`,
                arguments: [codeStr],
            };
            explain.diagnostics = [primary];
            explain.isPreferred = true;
            actions.push(explain);
        }
        const heal = new vscode.CodeAction("MEOW-JOY: Heal Layer Headers & Rot", vscode.CodeActionKind.QuickFix);
        heal.command = {
            command: ExtensionRegistryInfo.commands.JoyHealWorkspace,
            title: "Heal Layer Headers & Rot",
        };
        heal.diagnostics = joyDiags;
        actions.push(heal);
        const trust = new vscode.CodeAction("MEOW-JOY: Run Trust Scan", vscode.CodeActionKind.QuickFix);
        trust.command = {
            command: ExtensionRegistryInfo.commands.JoyTrustScan,
            title: "Run Trust Scan",
        };
        trust.diagnostics = joyDiags;
        actions.push(trust);
        return actions;
    }
}
export function shouldCheckSavedDocument(doc, workspacePath) {
    if (doc.uri.scheme !== "file")
        return null;
    const rel = path.relative(workspacePath, doc.uri.fsPath);
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel))
        return null;
    const segments = rel.split(path.sep);
    if (segments.some((s) => SKIP_SAVE_SEGMENTS.has(s)))
        return null;
    return rel.split(path.sep).join("/");
}
export function registerJoySaveWatcher(context, webview) {
    let debounceTimer;
    const pendingPaths = new Set();
    const flush = async () => {
        if (pendingPaths.size === 0)
            return;
        const paths = Array.from(pendingPaths);
        pendingPaths.clear();
        const rt = webview.controller.runtime;
        if (!rt?.isRunning())
            return;
        try {
            const res = await rt.request("joy.check", { scope: paths, rotLocal: true });
            const findings = extractJoyFindings(res);
            const report = {
                ...(typeof res === "object" && res !== null ? res : {}),
                findings,
                scopedPaths: paths,
            };
            await webview.controller.emitSpiderReport(report);
        }
        catch {
            // Ignore background save-hook errors cleanly
        }
    };
    context.subscriptions.push(vscode.workspace.onDidSaveTextDocument((doc) => {
        const enabled = vscode.workspace.getConfiguration("meowacc").get("joy.checkOnSave", true);
        if (!enabled)
            return;
        const rt = webview.controller.runtime;
        if (!rt?.isRunning())
            return;
        const rel = shouldCheckSavedDocument(doc, rt.getInfo().workspacePath);
        if (!rel)
            return;
        pendingPaths.add(rel);
        if (debounceTimer)
            clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            debounceTimer = undefined;
            void flush();
        }, 400);
        debounceTimer.unref?.();
    }), {
        dispose: () => {
            if (debounceTimer) {
                clearTimeout(debounceTimer);
                debounceTimer = undefined;
            }
            pendingPaths.clear();
        },
    });
}
//# sourceMappingURL=joyDiagnostics.js.map