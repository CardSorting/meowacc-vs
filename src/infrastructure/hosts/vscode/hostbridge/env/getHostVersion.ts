/** [LAYER: INFRASTRUCTURE] */
import { ExtensionRegistryInfo } from "@plumbing/registry"
import type { EmptyRequest } from "@shared/proto/dietcode/common"
import { GetHostVersionResponse } from "@shared/proto/host/env"
import * as vscode from "vscode"

export async function getHostVersion(_request: EmptyRequest): Promise<GetHostVersionResponse> {
	return GetHostVersionResponse.create({
		platform: vscode.env.appName,
		version: vscode.version,
		hostType: "VSCode Extension",
		extensionVersion: ExtensionRegistryInfo.version,
	})
}
