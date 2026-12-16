/** [LAYER: INFRASTRUCTURE] */
import { type EmptyRequest, String as ProtoString } from "@shared/proto/dietcode/common"
import * as vscode from "vscode"

export async function clipboardReadText(_request: EmptyRequest): Promise<ProtoString> {
	const value = await vscode.env.clipboard.readText()
	return ProtoString.create({ value })
}
