/** [LAYER: INFRASTRUCTURE] */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { ChatHistoryStore } from "./chat-history-store";
import { FileStorage } from "./file-storage";
function hashWorkspacePath(workspacePath) {
    return crypto.createHash("sha256").update(workspacePath).digest("hex").slice(0, 12);
}
export function createStorageContext(options = {}) {
    const baseDir = options.baseDir ?? process.env.APP_DATA_DIR ?? path.join(os.homedir(), ".meowacc-vs");
    const dataDir = path.join(baseDir, "data");
    const workspaceStoragePath = options.workspaceStorageDir ??
        path.join(dataDir, "workspaces", hashWorkspacePath(options.workspacePath ?? process.cwd()));
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(workspaceStoragePath, { recursive: true });
    const globalState = new FileStorage(path.join(dataDir, "globalState.json"));
    const workspaceState = new FileStorage(path.join(workspaceStoragePath, "workspaceState.json"));
    const secrets = new FileStorage(path.join(dataDir, "secrets.json"), { fileMode: 0o600 });
    const chatHistory = new ChatHistoryStore(path.join(dataDir, "chats"), options.chatHistory);
    return {
        globalState,
        workspaceState,
        secrets,
        chatHistory,
        dataDir,
        workspaceStoragePath,
        async flushAll() {
            await Promise.all([globalState.flush(), workspaceState.flush(), secrets.flush(), chatHistory.flush()]);
        },
    };
}
//# sourceMappingURL=storage-context.js.map