/** [LAYER: INFRASTRUCTURE] */
import type { IMeowAccDiffContentProvider } from "@domain/interfaces/index"
import * as vscode from "vscode"

export const MEOWACC_DIFF_SCHEME = "meowacc-diff"

const MAX_CACHED_DOCUMENTS = 64

class MeowAccDiffContentProvider implements vscode.TextDocumentContentProvider, IMeowAccDiffContentProvider {
	private readonly documents = new Map<string, string>()
	private readonly emitter = new vscode.EventEmitter<vscode.Uri>()
	public readonly onDidChange = this.emitter.event

	public setDocument(uri: vscode.Uri, content: string): void {
		const key = uri.toString()
		if (this.documents.has(key)) {
			this.documents.delete(key)
		}
		this.documents.set(key, content)
		while (this.documents.size > MAX_CACHED_DOCUMENTS) {
			const oldest = this.documents.keys().next().value
			if (oldest !== undefined) {
				this.documents.delete(oldest)
			} else {
				break
			}
		}
		this.emitter.fire(uri)
	}

	public provideTextDocumentContent(uri: vscode.Uri): string {
		return this.documents.get(uri.toString()) ?? ""
	}

	public dispose(): void {
		this.documents.clear()
		this.emitter.dispose()
		if (sharedProvider === this) {
			sharedProvider = undefined
		}
	}
}

let sharedProvider: MeowAccDiffContentProvider | undefined

export function resetDiffContentProvider(): void {
	const current = sharedProvider
	sharedProvider = undefined
	current?.dispose()
}

export function getDiffContentProvider(): MeowAccDiffContentProvider {
	if (!sharedProvider) {
		sharedProvider = new MeowAccDiffContentProvider()
	}
	return sharedProvider
}

export function registerDiffContentProvider(context: vscode.ExtensionContext): MeowAccDiffContentProvider {
	const provider = getDiffContentProvider()
	context.subscriptions.push(
		vscode.workspace.registerTextDocumentContentProvider(MEOWACC_DIFF_SCHEME, provider),
		provider,
	)
	return provider
}
