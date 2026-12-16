/** [LAYER: INFRASTRUCTURE] */
import { Empty, type StringRequest } from "@shared/proto/dietcode/common"
import * as vscode from "vscode"

let outputChannel: vscode.OutputChannel | undefined

export function registerOutputChannel(
	context: vscode.ExtensionContext,
	channelName = "RPC Framework",
): vscode.OutputChannel {
	if (!outputChannel) {
		const channel = vscode.window.createOutputChannel(channelName)
		outputChannel = channel
		context.subscriptions.push({
			dispose: () => {
				if (outputChannel === channel) {
					outputChannel = undefined
				}
				channel.dispose()
			},
		})
	}
	return outputChannel
}

export function disposeOutputChannel(): void {
	const channel = outputChannel
	outputChannel = undefined
	channel?.dispose()
}

export async function debugLog(request: StringRequest): Promise<Empty> {
	outputChannel?.appendLine(request.value)
	return Empty.create({})
}
