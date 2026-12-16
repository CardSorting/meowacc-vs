/** [LAYER: CORE] */
import { randomUUID } from "node:crypto";
import { createUserTaskMessage } from "@core/runtime/eventTranslator";
import { composeTaskSubmitText } from "./promptComposer";
import { saveTaskMessagesInStorage } from "./taskHistory";
async function dispatchRuntimeTurnLifecycle(host, composedText, posture, conversation) {
    const rt = await host.ensureRuntime();
    if (!rt) {
        host.getMessages().push({
            ts: Date.now(),
            type: "say",
            say: "error",
            text: "heav3ns-micro runtime is not available. Configure meowacc.runtimePath or run npm run sync:runtime.",
        });
        await host.broadcastState();
        return;
    }
    try {
        if (conversation) {
            await rt.request("conversation.create", conversation).catch(() => undefined);
        }
        const res = await rt.request("task.submit", {
            text: composedText,
            posture,
            interactiveApproval: true,
        });
        if (res?.run?.id) {
            host.setActiveRunId(res.run.id);
        }
    }
    catch (error) {
        host.getMessages().push({
            ts: Date.now(),
            type: "say",
            say: "error",
            text: error instanceof Error ? error.message : String(error),
        });
        await host.broadcastState();
    }
}
export async function startTaskLifecycle(host, request) {
    const taskId = `task_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const now = Date.now();
    const posture = host.resolveCurrentPosture();
    const composedText = composeTaskSubmitText(request.text, request.files, request.images);
    host.clearActivityMap();
    host.setPendingApprovalId(undefined);
    host.setActiveApiReq(now + 1, request.text);
    const initialMessages = [
        createUserTaskMessage(request.text, request.images, request.files, now),
        {
            ts: now + 1,
            type: "say",
            say: "api_req_started",
            text: JSON.stringify({ request: request.text }),
        },
    ];
    host.setMessages(initialMessages);
    const storedBytes = await saveTaskMessagesInStorage(host.storage, taskId, [...initialMessages], {
        skipWalSizeSync: true,
    });
    const taskItem = {
        id: taskId,
        ts: now,
        task: request.text,
        tokensIn: 0,
        tokensOut: 0,
        totalCost: 0,
        size: storedBytes,
    };
    host.setCurrentTask(taskItem);
    await host.persistTaskHistoryItem(taskItem);
    await host.broadcastState();
    await dispatchRuntimeTurnLifecycle(host, composedText, posture, {
        id: taskId,
        title: request.text.trim().slice(0, 80) || "Session",
    });
    return taskId;
}
async function continueActiveTaskLifecycle(host, request) {
    const now = Date.now();
    const text = request.text ?? "";
    const posture = host.resolveCurrentPosture();
    const composedText = composeTaskSubmitText(text, request.files, request.images);
    host.clearActivityMap();
    host.setPendingApprovalId(undefined);
    host.setActiveApiReq(now + 1, text);
    const msgs = host.getMessages();
    msgs.push({
        ts: now,
        type: "say",
        say: "user_feedback",
        text,
        images: request.images ?? [],
        files: request.files ?? [],
    }, {
        ts: now + 1,
        type: "say",
        say: "api_req_started",
        text: JSON.stringify({ request: text }),
    });
    const currentTask = host.getCurrentTask();
    if (currentTask) {
        await saveTaskMessagesInStorage(host.storage, currentTask.id, [...msgs]);
    }
    await host.broadcastState();
    await dispatchRuntimeTurnLifecycle(host, composedText, posture);
}
export async function handleAskResponseLifecycle(host, request) {
    const rt = await host.ensureRuntime();
    if (!rt)
        return;
    const approvalId = host.getPendingApprovalId();
    if (approvalId) {
        host.setPendingApprovalId(undefined);
        const decision = request.responseType === "noButtonClicked"
            ? "deny"
            : request.text?.trim() === "allow_session"
                ? "allow_session"
                : "allow_once";
        if (decision === "deny" && request.text?.trim()) {
            const msgs = host.getMessages();
            msgs.push({
                ts: Date.now(),
                type: "say",
                say: "user_feedback",
                text: request.text.trim(),
                images: request.images ?? [],
                files: request.files ?? [],
            });
            const currentTask = host.getCurrentTask();
            if (currentTask) {
                await saveTaskMessagesInStorage(host.storage, currentTask.id, [...msgs]);
            }
        }
        await rt.request("approval.resolve", { id: approvalId, operation: approvalId, decision });
        await host.broadcastState();
        return;
    }
    if (request.text?.trim() || (request.files?.length ?? 0) > 0 || (request.images?.length ?? 0) > 0) {
        if (host.getCurrentTask()) {
            await continueActiveTaskLifecycle(host, request);
        }
        else {
            await startTaskLifecycle(host, {
                text: request.text ?? "",
                images: request.images ?? [],
                files: request.files ?? [],
                metadata: request.metadata,
                taskSettings: undefined,
            });
        }
    }
}
//# sourceMappingURL=taskLifecycle.js.map