/** [LAYER: UI] */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { RpcHandler } from "@core/rpc/handler";
import { RpcRequestRegistry } from "@plumbing/rpc-request-registry";
import { serviceHandlers } from "@generated/protobus/services";
import { HostProvider } from "@infrastructure/hosts/host-provider";
import { VscodeWebviewProvider } from "@ui/vscode/VscodeWebviewProvider";
import { ExtensionRegistryInfo } from "@plumbing/registry";
import { createStorageContext } from "@infrastructure/storage/storage-context";
import { createMockHostBridge } from "@testing/harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mockExecuteCommand = vi.fn();
vi.mock("vscode", () => ({
    ExtensionMode: { Production: 1, Development: 2, Test: 3 },
    Uri: {
        file: (p) => ({ fsPath: p, toString: () => `file://${p}` }),
    },
    commands: {
        executeCommand: (...args) => mockExecuteCommand(...args),
    },
}));
function createMockWebviewView() {
    let messageListener;
    let disposeListener;
    const posted = [];
    const view = {
        visible: true,
        webview: {
            options: {},
            html: "",
            cspSource: "https://mock-csp",
            asWebviewUri: (uri) => ({ toString: () => `vscode-webview://${uri.fsPath}` }),
            postMessage: vi.fn(async (msg) => {
                posted.push(msg);
                return true;
            }),
            onDidReceiveMessage: vi.fn((cb, _thisArg, disposables) => {
                messageListener = cb;
                const d = { dispose: vi.fn(() => { messageListener = undefined; }) };
                disposables?.push(d);
                return d;
            }),
        },
        onDidDispose: vi.fn((cb, _thisArg, disposables) => {
            disposeListener = cb;
            const d = { dispose: vi.fn(() => { disposeListener = undefined; }) };
            disposables?.push(d);
            return d;
        }),
    };
    return {
        view,
        posted,
        emitMessage: (msg) => messageListener?.(msg),
        triggerDispose: () => disposeListener?.(),
    };
}
describe("VscodeWebviewProvider lifecycle & security", () => {
    let tempDir;
    let provider;
    let rpcHandler;
    let showMessageSpy;
    beforeEach(() => {
        mockExecuteCommand.mockReset();
        showMessageSpy = vi.fn(async () => ({ selectedOption: undefined }));
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rpc-framework-webview-"));
        const storage = createStorageContext({ baseDir: tempDir, workspacePath: tempDir });
        const registry = new RpcRequestRegistry();
        rpcHandler = new RpcHandler({ serviceHandlers, registry });
        HostProvider.reset();
        HostProvider.initialize({
            createWebviewProvider: () => provider,
            logToChannel: () => { },
            extensionFsPath: tempDir,
            globalStorageFsPath: tempDir,
            hostBridge: createMockHostBridge({
                windowClient: { showMessage: showMessageSpy },
            }),
        });
        provider = new VscodeWebviewProvider({ extensionMode: 1 }, storage, rpcHandler);
    });
    afterEach(async () => {
        await provider.dispose();
        rpcHandler.dispose();
        HostProvider.reset();
        fs.rmSync(tempDir, { recursive: true, force: true });
    });
    it("survives view dispose & re-resolve, cancelling view1 streams without leaking responses into view2", async () => {
        const view1 = createMockWebviewView();
        await provider.resolveWebviewView(view1.view);
        // Start a persistent subscription in view1
        view1.emitMessage({
            type: "grpc_request",
            grpc_request: {
                service: "dietcode.StateService",
                method: "subscribeToState",
                message: {},
                request_id: "view1-sub",
                is_streaming: true,
            },
        });
        await new Promise((r) => setTimeout(r, 20));
        expect(view1.posted).toHaveLength(1);
        expect(provider.controller.stateSubscriptions.size).toBe(1);
        // Replace view1 with view2 (e.g. user moved sidebar view)
        const view2 = createMockWebviewView();
        await provider.resolveWebviewView(view2.view);
        // view1's subscription must be cancelled, while Controller stays alive and usable!
        expect(provider.controller.stateSubscriptions.size).toBe(0);
        expect(rpcHandler.getRegistry().size).toBe(0);
        // Trigger state update — must NOT leak into view1 or view2
        await provider.controller.updatePersistedSettings({ preferredLanguage: "Japanese" });
        expect(view1.posted).toHaveLength(1);
        expect(view2.posted).toHaveLength(0);
        // view2 can issue RPCs cleanly against the surviving Controller
        view2.emitMessage({
            type: "grpc_request",
            grpc_request: {
                service: "dietcode.StateService",
                method: "subscribeToState",
                message: {},
                request_id: "view2-sub",
                is_streaming: true,
            },
        });
        await new Promise((r) => setTimeout(r, 20));
        expect(view2.posted).toHaveLength(1);
        expect(JSON.stringify(view2.posted[0])).toContain("Japanese");
    });
    it("ignores malformed messages and enforces command allowlist on execute_command", async () => {
        const view = createMockWebviewView();
        await provider.resolveWebviewView(view.view);
        // Malformed messages must not throw
        await expect(provider.handleWebviewMessage(null)).resolves.toBeUndefined();
        await expect(provider.handleWebviewMessage("bad")).resolves.toBeUndefined();
        await expect(provider.handleWebviewMessage({ type: "grpc_request" })).resolves.toBeUndefined();
        // Non-allowlisted command is blocked
        await provider.handleWebviewMessage({
            type: "execute_command",
            execute_command: { command: "workbench.action.quit" },
        });
        expect(mockExecuteCommand).not.toHaveBeenCalled();
        expect(showMessageSpy).toHaveBeenCalledTimes(1);
        // Allowlisted command executes
        await provider.handleWebviewMessage({
            type: "execute_command",
            execute_command: { command: ExtensionRegistryInfo.commands.ResetState },
        });
        expect(mockExecuteCommand).toHaveBeenCalledWith(ExtensionRegistryInfo.commands.ResetState);
        // Asset URL helper blocks directory traversal outside extension root
        expect(() => provider.getExtensionUrl("..", "..", "etc", "passwd")).toThrow(/escapes extension root/);
    });
});
//# sourceMappingURL=VscodeWebviewProvider.test.js.map