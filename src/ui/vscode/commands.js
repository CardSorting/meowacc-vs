// [LAYER: UI]
import { accountLoginClicked } from "@core/controller/account/index";
import { resolveExecutionPosture } from "@core/controller/index";
import { formatSpiderCheckMarkdown, formatTurnReceiptsMarkdown } from "@core/runtime/eventTranslator";
import { ExtensionRegistryInfo } from "@plumbing/registry";
import { Empty, String as ProtoString } from "@shared/proto/dietcode/common";
import { RuntimeEventMessage } from "@shared/proto/dietcode/runtime";
import * as vscode from "vscode";
export function registerMeowAccCommands(context, webview, createRuntimeClient, postureLabels, hostBridge) {
    const host = {
        workspace: hostBridge.workspaceClient,
        window: hostBridge.windowClient,
        env: hostBridge.envClient,
    };
    context.subscriptions.push(vscode.commands.registerCommand(ExtensionRegistryInfo.commands.OpenSidebar, async () => {
        await host.workspace.openSidebarPanel({});
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.PlusButtonClicked, async () => {
        await webview.controller.clearActiveTask();
        await webview.controller.chatButtonClickedSubscriptions.broadcast(Empty.create({}));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.HistoryButtonClicked, async () => {
        await webview.controller.historyButtonClickedSubscriptions.broadcast(Empty.create({}));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.McpButtonClicked, async () => {
        await webview.controller.mcpButtonClickedSubscriptions.broadcast(Empty.create({}));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.WorktreesButtonClicked, async () => {
        await webview.controller.worktreesButtonClickedSubscriptions.broadcast(Empty.create({}));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.AccountButtonClicked, async () => {
        await webview.controller.accountButtonClickedSubscriptions.broadcast(Empty.create({}));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.SettingsButtonClicked, async () => {
        await webview.controller.settingsButtonClickedSubscriptions.broadcast(Empty.create({}));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.AddToChat, async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor)
            return;
        const selection = editor.document.getText(editor.selection).trim();
        if (!selection)
            return;
        const relPath = vscode.workspace.asRelativePath(editor.document.uri);
        const snippet = `\`\`\`${editor.document.languageId}\n// ${relPath}\n${selection}\n\`\`\``;
        await host.workspace.openSidebarPanel({});
        await webview.controller.addToInputSubscriptions.broadcast(ProtoString.create({ value: snippet }));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.ResetState, async () => {
        await webview.controller.resetState();
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.CyclePosture, async () => {
        const next = await webview.controller.stepActivePosture();
        void vscode.window.setStatusBarMessage(`MEOWACC Posture: ${postureLabels[next]}`, 2500);
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.UndoLastTurn, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt) {
            void vscode.window.showWarningMessage("MEOWACC runtime is not running.");
            return;
        }
        const res = await rt.request("turn.undo", {});
        await webview.controller.broadcastState();
        void vscode.window.showInformationMessage(res?.message ?? `Undid last turn (restored ${res?.restoredCount ?? 0} file(s)).`);
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.RunSpiderCheck, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt) {
            void vscode.window.showWarningMessage("MEOWACC runtime is not running.");
            return;
        }
        const activeFile = vscode.window.activeTextEditor?.document.uri.fsPath;
        const rel = activeFile ? vscode.workspace.asRelativePath(activeFile) : undefined;
        const report = await rt.request("spider.check", rel ? { paths: [rel] } : {});
        await webview.controller.emitSpiderReport(report);
        await host.window.openDiff({
            title: "MEOWACC Spider Check",
            content: formatSpiderCheckMarkdown(report),
            language: "markdown",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.RunDoctor, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt) {
            void vscode.window.showWarningMessage("MEOWACC runtime is not running.");
            return;
        }
        const res = await rt.request("joy.doctor", {});
        await host.window.openDiff({
            title: "MEOWACC Runtime Doctor",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.RunHygieneSweep, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("hygiene.sweep", {});
        await host.window.openDiff({
            title: "MEOWACC Hygiene Sweep",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.InspectContext, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("context.inspect", {});
        await host.window.openDiff({
            title: "MEOWACC Context Inspection",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.SideQuery, async () => {
        const question = await vscode.window.showInputBox({
            title: "MEOWACC Side Query",
            prompt: "Ask a read-only side question without interrupting the main session",
        });
        if (!question?.trim())
            return;
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("side.query", { question });
        await host.window.openDiff({
            title: "MEOWACC Side Query Answer",
            content: `# Question\n\n${question}\n\n# Answer\n\n${res?.response ?? ""}`,
            language: "markdown",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.StartProject, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        await rt.request("project.start", {});
        void vscode.window.showInformationMessage("MEOWACC Project Runner started.");
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.StopProject, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        await rt.request("project.stop", {});
        void vscode.window.showInformationMessage("MEOWACC Project Runner stopped.");
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.ShowTurnReceipts, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("receipts.list", {});
        await host.window.openDiff({
            title: "MEOWACC Turn Receipts",
            content: formatTurnReceiptsMarkdown(res?.receipts ?? res),
            language: "markdown",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.SignInMeowAcc, async () => {
        const res = await accountLoginClicked(webview.controller, {});
        if (res.value) {
            void vscode.window.showInformationMessage(`Opened MEOWACC login: ${res.value}`);
        }
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.RestartRuntime, async () => {
        webview.controller.runtime?.resetCircuitBreaker?.();
        const next = createRuntimeClient(context);
        await webview.controller.replaceRuntime(next.runtime);
        if (next.runtime?.isRunning()) {
            void vscode.window.showInformationMessage("MEOWACC runtime restarted.");
        }
        else {
            void vscode.window.showWarningMessage("MEOWACC runtime binary not found or failed to start.");
        }
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.OpenStudio, async () => {
        await host.workspace.openSidebarPanel({});
        await webview.controller.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
            eventType: "studio.open",
            payloadJson: JSON.stringify({ tab: "overview" }),
            seq: 0,
        }));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.SwitchProfile, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("profile.list", {});
        const items = (res?.profiles ?? []).map((p) => ({ label: p.label ?? p.id, id: p.id }));
        const picked = await vscode.window.showQuickPick(items, { placeHolder: "Select MEOWACC Agent Profile" });
        if (!picked)
            return;
        const setRes = await rt.request("profile.set", { id: picked.id });
        if (setRes?.posture) {
            await webview.controller.syncPostureFromRuntime(resolveExecutionPosture("act", false, false, setRes.posture));
        }
        void vscode.window.showInformationMessage(`MEOWACC Profile: ${picked.label}`);
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.ManageCheckpoints, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("checkpoint.list", {});
        const items = (res?.checkpoints ?? []).map((c) => ({ label: c.label ?? c.id, description: c.id, id: c.id }));
        if (items.length === 0) {
            void vscode.window.showInformationMessage("No REWIND checkpoints recorded yet.");
            return;
        }
        const picked = await vscode.window.showQuickPick(items, { placeHolder: "Select REWIND Checkpoint" });
        if (!picked)
            return;
        const action = await vscode.window.showQuickPick(["Preview Diff", "Restore Workspace"], {
            placeHolder: `Action for ${picked.id}`,
        });
        if (action === "Preview Diff") {
            const preview = await rt.request("checkpoint.preview", { id: picked.id });
            await host.window.openDiff({
                title: `Checkpoint ${picked.id}`,
                content: preview?.diff?.trim() || "No changes recorded.",
                language: "diff",
            });
        }
        else if (action === "Restore Workspace") {
            await rt.request("checkpoint.restore", { id: picked.id });
            await webview.controller.broadcastState();
            void vscode.window.showInformationMessage(`Restored checkpoint ${picked.id}`);
        }
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.RunSwarmFormation, async () => {
        const objective = await vscode.window.showInputBox({
            title: "Launch Synthetic Swarm Formation",
            prompt: "Enter the multi-agent swarm objective",
        });
        if (!objective?.trim())
            return;
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("agentSwarm.form", { objective: objective.trim() });
        await host.window.openDiff({
            title: "MEOWACC Swarm Formation",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.RunCiGate, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("ci_gate.run", {});
        await host.window.openDiff({
            title: "MEOWACC JOY CI Gate",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.GenerateCommitMessage, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("git.generateCommitMessage", {});
        const message = res?.message?.trim() || "chore: update workspace";
        await host.env.clipboardWriteText({ value: message });
        if (message.includes("\n")) {
            await host.window.openDiff({
                title: "Generated Commit Message",
                content: message,
                language: "markdown",
            });
        }
        else {
            void vscode.window.showInformationMessage(`Copied commit message: ${message}`);
        }
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.OpenOnboarding, async () => {
        await host.workspace.openSidebarPanel({});
        await webview.controller.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
            eventType: "onboarding.open",
            payloadJson: "{}",
            seq: 0,
        }));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.ShowTelemetry, async () => {
        await host.workspace.openSidebarPanel({});
        await webview.controller.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
            eventType: "studio.open",
            payloadJson: JSON.stringify({ tab: "telemetry" }),
            seq: 0,
        }));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.JoyCheckWorkspace, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("joy.check", {
            rot: true,
            theme: "zenith",
        });
        await webview.controller.emitSpiderReport({
            ...res,
            findings: res?.findings ?? res?.violations ?? [],
        });
        await host.window.openDiff({
            title: "MEOW-JOY Workspace Check",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.JoyHealWorkspace, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("joy.heal", { headers: true, rot: true, dryRun: false });
        void vscode.window.showInformationMessage("MEOW-JOY healed layer headers and rot.");
        await host.window.openDiff({
            title: "MEOW-JOY Heal Report",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.JoyTrustScan, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("joy.trust", { action: "scan", mode: "full-audit" });
        await webview.controller.emitSpiderReport(res);
        await host.window.openDiff({
            title: "MEOW-JOY Trust Scan",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.JoyExplainCode, async (initialCode) => {
        const code = typeof initialCode === "string" && initialCode.trim()
            ? initialCode.trim()
            : await vscode.window.showInputBox({
                title: "MEOW-JOY Explain Rule",
                prompt: "Enter a rule or protocol code (e.g. SPI-206, SEC-001, TRUST, ZENITH)",
            });
        if (!code?.trim())
            return;
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("joy.explain", { code: code.trim() });
        await host.window.openDiff({
            title: `MEOW-JOY Explain: ${code.trim()}`,
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.JoyInitWorkspace, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("joy.init", {});
        void vscode.window.showInformationMessage("MEOW-JOY initialized workspace.");
        await host.window.openDiff({
            title: "MEOW-JOY Workspace Init",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.ShowJoyStudio, async () => {
        await host.workspace.openSidebarPanel({});
        await webview.controller.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
            eventType: "studio.open",
            payloadJson: JSON.stringify({ tab: "joy" }),
            seq: 0,
        }));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.OpenAutomationStudio, async () => {
        await host.workspace.openSidebarPanel({});
        await webview.controller.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
            eventType: "studio.open",
            payloadJson: JSON.stringify({ tab: "automation" }),
            seq: 0,
        }));
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.RunFlightTest, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("flight", {});
        await host.window.openDiff({
            title: "MEOWACC Agent Flight Self-Test",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.ForgeSkill, async () => {
        const prompt = await vscode.window.showInputBox({
            title: "Forge Custom Skill",
            prompt: "Describe the custom skill to synthesize into the Skill Tree DAG",
        });
        if (!prompt?.trim())
            return;
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("skills.forge", { prompt: prompt.trim() });
        await host.window.openDiff({
            title: "MEOWACC Forged Skill",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.InspectRuntimeState, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        const res = await rt.request("state.inspect", {});
        await host.window.openDiff({
            title: "MEOWACC Runtime State Integrity",
            content: JSON.stringify(res, null, 2),
            language: "json",
        });
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.RepairProject, async () => {
        const rt = await webview.controller.ensureRuntime();
        if (!rt)
            return;
        await rt.request("task.submit", {
            text: "",
            posture: webview.controller.getActivePosture(),
            interactiveApproval: true,
            repairProject: { launch: "latest" },
        });
        await host.workspace.openSidebarPanel({});
        void vscode.window.showInformationMessage("MEOWACC autonomous project repair started.");
    }), vscode.commands.registerCommand(ExtensionRegistryInfo.commands.PublishGitHub, async () => {
        await host.workspace.openSidebarPanel({});
        await webview.controller.runtimeEventsSubscriptions.broadcast(RuntimeEventMessage.create({
            eventType: "studio.open",
            payloadJson: JSON.stringify({ tab: "git" }),
            seq: 0,
        }));
    }));
}
//# sourceMappingURL=commands.js.map