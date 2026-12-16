/** [LAYER: INFRASTRUCTURE] */
import { Empty } from "@shared/proto/dietcode/common";
import * as vscode from "vscode";
let outputChannel;
export function registerOutputChannel(context, channelName = "RPC Framework") {
    if (!outputChannel) {
        const channel = vscode.window.createOutputChannel(channelName);
        outputChannel = channel;
        context.subscriptions.push({
            dispose: () => {
                if (outputChannel === channel) {
                    outputChannel = undefined;
                }
                channel.dispose();
            },
        });
    }
    return outputChannel;
}
export function disposeOutputChannel() {
    const channel = outputChannel;
    outputChannel = undefined;
    channel?.dispose();
}
export async function debugLog(request) {
    outputChannel?.appendLine(request.value);
    return Empty.create({});
}
//# sourceMappingURL=debugLog.js.map