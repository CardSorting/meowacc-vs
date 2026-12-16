/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index";
import { Empty } from "@shared/proto/dietcode/common";
export async function condense(controller, _request) {
    const rt = await controller.ensureRuntime();
    if (rt) {
        try {
            const res = await rt.request("context.compact", {});
            await controller.appendInfoMessage(res?.compacted
                ? `Context condensed (${res.before ?? 0} -> ${res.after ?? 0} messages).`
                : "Context is already compact.");
        }
        catch {
            // ignore runtime condense failure
        }
    }
    return Empty.create({});
}
export async function reportBug(_controller, _request) {
    await getHostProvider().hostBridge.envClient.openExternal({
        value: "https://github.com/CardSorting/HEAV3NS-MICRO/issues/new",
    });
    return Empty.create({});
}
//# sourceMappingURL=index.js.map