/** [LAYER: INFRASTRUCTURE] */
import { SelectedResources, type ShowOpenDialogRequest } from "@shared/proto/host/window"
import * as vscode from "vscode"

export async function showOpenDialog(request: ShowOpenDialogRequest): Promise<SelectedResources> {
	// VS Code requires file filter extensions without leading dots (e.g. "ts", not ".ts").
	const normalizedExtensions = request.fileExtensions
		.map((ext) => ext.trim().replace(/^\.+/, ""))
		.filter((ext) => ext.length > 0)

	const options: vscode.OpenDialogOptions = {
		canSelectMany: request.canSelectMany,
		openLabel: request.openLabel,
		filters: normalizedExtensions.length > 0 ? { Files: normalizedExtensions } : undefined,
	}

	const uris = await vscode.window.showOpenDialog(options)
	return SelectedResources.create({
		paths: uris?.map((uri) => uri.fsPath) ?? [],
	})
}
