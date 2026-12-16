/** [LAYER: INFRASTRUCTURE] */
import {
	SelectedResponse,
	type ShowMessageRequest,
	ShowMessageType,
} from "@shared/proto/host/window"
import * as vscode from "vscode"

export async function showMessage(request: ShowMessageRequest): Promise<SelectedResponse> {
	const items = request.options?.items ?? []
	const option: vscode.MessageOptions = {
		modal: request.options?.modal ?? false,
		detail: request.options?.detail,
	}

	let selectedOption: string | undefined
	switch (request.type) {
		case ShowMessageType.ERROR:
			selectedOption = await vscode.window.showErrorMessage(request.message, option, ...items)
			break
		case ShowMessageType.WARNING:
			selectedOption = await vscode.window.showWarningMessage(request.message, option, ...items)
			break
		default:
			selectedOption = await vscode.window.showInformationMessage(request.message, option, ...items)
			break
	}

	return SelectedResponse.create({ selectedOption })
}
