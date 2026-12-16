/** [LAYER: INFRASTRUCTURE] */
import * as crypto from "node:crypto"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import type { ChatHistoryStoreOptions, IStorageContext } from "@domain/interfaces/index"
import { ChatHistoryStore } from "./chat-history-store"
import { FileStorage, type KeyValueStore } from "./file-storage"

/**
 * Unified storage context providing global, workspace-scoped, secret key-value stores,
 * and a sharded, WAL/snapshot-backed bounded-cache recent chat history store.
 * Replaces passing VS Code's `ExtensionContext` through domain services.
 */
export interface StorageContext extends IStorageContext {
	readonly globalState: KeyValueStore<unknown>
	readonly workspaceState: KeyValueStore<unknown>
	readonly secrets: KeyValueStore<string>
	readonly chatHistory: ChatHistoryStore
	readonly dataDir: string
	readonly workspaceStoragePath: string
	flushAll(): Promise<void>
}

interface StorageContextOptions {
	/** Override root data directory (defaults to APP_DATA_DIR env var or `~/.meowacc-vs`). */
	baseDir?: string
	/** Current workspace path used to derive a deterministic per-workspace storage folder. */
	workspacePath?: string
	/** Explicit override for the workspace storage directory. */
	workspaceStorageDir?: string
	/** Optional tuning overrides for the sharded ChatHistoryStore. */
	chatHistory?: ChatHistoryStoreOptions
}

function hashWorkspacePath(workspacePath: string): string {
	return crypto.createHash("sha256").update(workspacePath).digest("hex").slice(0, 12)
}

export function createStorageContext(options: StorageContextOptions = {}): StorageContext {
	const baseDir =
		options.baseDir ?? process.env.APP_DATA_DIR ?? path.join(os.homedir(), ".meowacc-vs")
	const dataDir = path.join(baseDir, "data")

	const workspaceStoragePath =
		options.workspaceStorageDir ??
		path.join(dataDir, "workspaces", hashWorkspacePath(options.workspacePath ?? process.cwd()))

	fs.mkdirSync(dataDir, { recursive: true })
	fs.mkdirSync(workspaceStoragePath, { recursive: true })

	const globalState = new FileStorage<unknown>(path.join(dataDir, "globalState.json"))
	const workspaceState = new FileStorage<unknown>(path.join(workspaceStoragePath, "workspaceState.json"))
	const secrets = new FileStorage<string>(path.join(dataDir, "secrets.json"), { fileMode: 0o600 })
	const chatHistory = new ChatHistoryStore(path.join(dataDir, "chats"), options.chatHistory)

	return {
		globalState,
		workspaceState,
		secrets,
		chatHistory,
		dataDir,
		workspaceStoragePath,
		async flushAll(): Promise<void> {
			await Promise.all([globalState.flush(), workspaceState.flush(), secrets.flush(), chatHistory.flush()])
		},
	}
}
