/** [LAYER: INFRASTRUCTURE] */
import * as path from "node:path"
import {
	type SaveOpenDocumentIfDirtyRequest,
	SaveOpenDocumentIfDirtyResponse,
} from "@shared/proto/host/workspace"
import * as vscode from "vscode"

function normalizePathForCompare(filePath: string): string {
	const resolved = path.resolve(filePath)
	return process.platform === "win32" || process.platform === "darwin" ? resolved.toLowerCase() : resolved
}

export async function saveOpenDocumentIfDirty(
	request: SaveOpenDocumentIfDirtyRequest,
): Promise<SaveOpenDocumentIfDirtyResponse> {
	if (!request.filePath?.trim()) {
		return SaveOpenDocumentIfDirtyResponse.create({ wasSaved: false })
	}

	const normalizedTarget = normalizePathForCompare(vscode.Uri.file(request.filePath).fsPath)
	const existing = vscode.workspace.textDocuments.find(
		(doc) => normalizePathForCompare(doc.uri.fsPath) === normalizedTarget,
	)
	if (existing?.isDirty) {
		await existing.save()
		return SaveOpenDocumentIfDirtyResponse.create({ wasSaved: true })
	}

	return SaveOpenDocumentIfDirtyResponse.create({ wasSaved: false })
}
