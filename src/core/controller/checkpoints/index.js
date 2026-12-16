/** [LAYER: CORE] */
import { getHostProvider } from "@domain/interfaces/index";
import { Empty } from "@shared/proto/dietcode/common";
export async function checkpointDiff(controller, request) {
    const rt = await controller.ensureRuntime();
    if (!rt) {
        return Empty.create({});
    }
    const snapshotId = await controller.resolveCheckpointIdForTs(request.value);
    if (!snapshotId) {
        await getHostProvider().hostBridge.windowClient.openDiff({
            title: "Checkpoint Diff",
            content: "No checkpoint snapshot available for this turn.",
            language: "diff",
        });
        return Empty.create({});
    }
    const preview = await rt
        .request("checkpoint.preview", { id: snapshotId })
        .catch(() => undefined);
    const diffText = preview?.diff?.trim() ? preview.diff : "No file changes recorded since this checkpoint.";
    await getHostProvider().hostBridge.windowClient.openDiff({
        title: `Checkpoint Diff (${snapshotId})`,
        content: diffText,
        language: "diff",
    });
    return Empty.create({});
}
export async function checkpointRestore(controller, request) {
    const restoreType = request.restoreType || "taskAndWorkspace";
    const restoreWorkspace = restoreType === "workspace" || restoreType === "taskAndWorkspace";
    const restoreTask = restoreType === "task" || restoreType === "taskAndWorkspace";
    if (restoreWorkspace) {
        const rt = await controller.ensureRuntime();
        if (rt) {
            const snapshotId = await controller.resolveCheckpointIdForTs(request.number);
            if (snapshotId) {
                await rt.request("checkpoint.restore", { id: snapshotId });
            }
        }
    }
    if (restoreTask) {
        await controller.truncateMessagesAtTs(request.number);
    }
    else if (restoreWorkspace) {
        await controller.broadcastState();
    }
    return Empty.create({});
}
//# sourceMappingURL=index.js.map