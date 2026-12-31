/** [LAYER: UI] */
import * as path from "node:path"
import type { SpiderCheckReport, SpiderFinding } from "@domain/runtime-types"
import type { VscodeWebviewProvider } from "@ui/vscode/VscodeWebviewProvider"
import * as vscode from "vscode"
import { ExtensionRegistryInfo } from "@plumbing/registry"

export const JOY_DIAGNOSTIC_SOURCE = "MEOW-JOY"
const SKIP_SAVE_SEGMENTS = new Set(["node_modules", ".git", "dist", "target", "build", ".venv", ".meow-joy-archive"])

function isSkippedSaveSegment(segment: string): boolean {
	return (
		SKIP_SAVE_SEGMENTS.has(segment) ||
		segment.startsWith(".meow-sweep-trash-") ||
		segment.startsWith(".heav3ns-sweep-trash-")
	)
}

function toDiagnosticSeverity(rawSeverity: string | undefined): vscode.DiagnosticSeverity {
	const sev = (rawSeverity ?? "").toLowerCase()
	if (sev === "error" || sev === "critical" || sev === "high" || sev === "blocking") {
		return vscode.DiagnosticSeverity.Error
	}
	if (sev === "warning" || sev === "medium" || sev === "warn") {
		return vscode.DiagnosticSeverity.Warning
	}
	return vscode.DiagnosticSeverity.Information
}

function extractJoyFindings(raw: unknown): SpiderFinding[] {
	if (!raw || typeof raw !== "object") return []
	const obj = raw as {
		findings?: SpiderFinding[]
		violations?: SpiderFinding[]
		issues?: SpiderFinding[]
	}
	if (Array.isArray(obj.findings)) return obj.findings
	if (Array.isArray(obj.violations)) return obj.violations
	if (Array.isArray(obj.issues)) return obj.issues
	return []
}

export function updateJoyDiagnostics(
	collection: vscode.DiagnosticCollection,
	workspacePath: string,
	report: SpiderCheckReport,
	scopedRelPaths?: string[],
): void {
	if (scopedRelPaths && scopedRelPaths.length > 0) {
		for (const rel of scopedRelPaths) {
			const abs = path.isAbsolute(rel) ? rel : path.resolve(workspacePath, rel)
			collection.delete(vscode.Uri.file(abs))
		}
	} else {
		collection.clear()
	}

	const byFile = new Map<string, vscode.Diagnostic[]>()
	for (const finding of extractJoyFindings(report)) {
		const rel = finding.file?.trim()
		if (!rel) continue
		const absPath = path.isAbsolute(rel) ? rel : path.resolve(workspacePath, rel)
		const line = Math.max(0, (finding.line ?? 1) - 1)
		const col = Math.max(0, (finding.column ?? 1) - 1)
		const range = new vscode.Range(line, col, line, col + 1)
		const code = finding.rule ?? finding.code ?? "MEOW-JOY"
		const diag = new vscode.Diagnostic(
			range,
			`[${code}] ${finding.message ?? "Architectural or integrity finding"}`,
			toDiagnosticSeverity(finding.severity),
		)
		diag.source = JOY_DIAGNOSTIC_SOURCE
		diag.code = code
		const existing = byFile.get(absPath) ?? []
		existing.push(diag)
		byFile.set(absPath, existing)
	}

	for (const [filePath, diags] of byFile.entries()) {
		collection.set(vscode.Uri.file(filePath), diags)
	}
}

export class JoyCodeActionProvider implements vscode.CodeActionProvider {
	public static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix]

	public provideCodeActions(
		_document: vscode.TextDocument,
		_range: vscode.Range | vscode.Selection,
		context: vscode.CodeActionContext,
	): vscode.CodeAction[] {
		const joyDiags = context.diagnostics.filter(
			(d) => d.source === JOY_DIAGNOSTIC_SOURCE || d.source === "MEOWACC Spider",
		)
		if (joyDiags.length === 0) {
			return []
		}

		const actions: vscode.CodeAction[] = []
		const primary = joyDiags[0]!
		const codeStr = typeof primary.code === "string" || typeof primary.code === "number" ? String(primary.code) : ""

		if (codeStr) {
			const explain = new vscode.CodeAction(
				`MEOW-JOY: Explain ${codeStr}`,
				vscode.CodeActionKind.QuickFix,
			)
			explain.command = {
				command: ExtensionRegistryInfo.commands.JoyExplainCode,
				title: `Explain ${codeStr}`,
				arguments: [codeStr],
			}
			explain.diagnostics = [primary]
			explain.isPreferred = true
			actions.push(explain)
		}

		const heal = new vscode.CodeAction("MEOW-JOY: Heal Layer Headers & Rot", vscode.CodeActionKind.QuickFix)
		heal.command = {
			command: ExtensionRegistryInfo.commands.JoyHealWorkspace,
			title: "Heal Layer Headers & Rot",
		}
		heal.diagnostics = joyDiags
		actions.push(heal)

		const trust = new vscode.CodeAction("MEOW-JOY: Run Trust Scan", vscode.CodeActionKind.QuickFix)
		trust.command = {
			command: ExtensionRegistryInfo.commands.JoyTrustScan,
			title: "Run Trust Scan",
		}
		trust.diagnostics = joyDiags
		actions.push(trust)

		return actions
	}
}

export function shouldCheckSavedDocument(doc: vscode.TextDocument, workspacePath: string): string | null {
	if (doc.uri.scheme !== "file") return null
	const rel = path.relative(workspacePath, doc.uri.fsPath)
	if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return null
	const segments = rel.split(path.sep)
	if (segments.some(isSkippedSaveSegment)) return null
	return rel.split(path.sep).join("/")
}

export function registerJoySaveWatcher(
	context: vscode.ExtensionContext,
	webview: VscodeWebviewProvider,
): void {
	let debounceTimer: ReturnType<typeof setTimeout> | undefined
	const pendingPaths = new Set<string>()

	const flush = async () => {
		if (pendingPaths.size === 0) return
		const paths = Array.from(pendingPaths)
		pendingPaths.clear()
		const rt = webview.controller.runtime
		if (!rt?.isRunning()) return
		try {
			const res = await rt.request<unknown>("joy.check", { scope: paths, rotLocal: true })
			const findings = extractJoyFindings(res)
			const report: SpiderCheckReport = {
				...(typeof res === "object" && res !== null ? (res as SpiderCheckReport) : {}),
				findings,
				scopedPaths: paths,
			}
			await webview.controller.emitSpiderReport(report)
		} catch {
			// Ignore background save-hook errors cleanly
		}
	}

	context.subscriptions.push(
		vscode.workspace.onDidSaveTextDocument((doc) => {
			const enabled = vscode.workspace.getConfiguration("meowacc").get<boolean>("joy.checkOnSave", true)
			if (!enabled) return
			const rt = webview.controller.runtime
			if (!rt?.isRunning()) return
			const rel = shouldCheckSavedDocument(doc, rt.getInfo().workspacePath)
			if (!rel) return
			pendingPaths.add(rel)
			if (debounceTimer) clearTimeout(debounceTimer)
			debounceTimer = setTimeout(() => {
				debounceTimer = undefined
				void flush()
			}, 400)
			debounceTimer.unref?.()
		}),
		{
			dispose: () => {
				if (debounceTimer) {
					clearTimeout(debounceTimer)
					debounceTimer = undefined
				}
				pendingPaths.clear()
			},
		},
	)
}
