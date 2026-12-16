/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index"
import type { IController } from "@core/controller/types"
import { Empty, type StringRequest } from "@shared/proto/dietcode/common"

export async function condense(controller: IController, _request: StringRequest): Promise<Empty> {
	const rt = await controller.ensureRuntime()
	if (rt) {
		try {
			const res = await rt.request<{ compacted?: boolean; before?: number; after?: number }>("context.compact", {})
			await controller.appendInfoMessage(
				res?.compacted
					? `Context condensed (${res.before ?? 0} -> ${res.after ?? 0} messages).`
					: "Context is already compact.",
			)
		} catch {
			// ignore runtime condense failure
		}
	}
	return Empty.create({})
}

export async function reportBug(_controller: IController, _request: StringRequest): Promise<Empty> {
	await getHostProvider().hostBridge.envClient.openExternal({
		value: "https://github.com/CardSorting/HEAV3NS-MICRO/issues/new",
	})
	return Empty.create({})
}
