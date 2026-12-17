/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { isWindowsExecutableName, parsePathEntries } from "@plumbing/shell"

interface BinaryResolverOptions {
	configuredPath?: string
	extensionFsPath?: string
	workspacePath?: string
	/** Must be true to allow resolving workspace-local binaries (prevents untrusted repo hijacking). */
	allowWorkspaceBinary?: boolean
}

function expandHome(rawPath: string): string {
	const trimmed = rawPath.trim()
	if (trimmed === "~") return os.homedir()
	if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
		return path.join(os.homedir(), trimmed.slice(2))
	}
	return trimmed
}

function isExecutableFile(candidate: string): boolean {
	try {
		const stat = fs.statSync(candidate)
		if (!stat.isFile()) {
			return false
		}
		if (process.platform === "win32") {
			return isWindowsExecutableName(candidate, process.env)
		}
		fs.accessSync(candidate, fs.constants.X_OK)
		return true
	} catch {
		return false
	}
}

function findOnPath(binaryName: string): string | null {
	const dirs = parsePathEntries(process.env, process.platform)
	for (const dir of dirs) {
		const candidate = path.join(dir, binaryName)
		if (isExecutableFile(candidate)) {
			return candidate
		}
	}
	return null
}

/**
 * Resolves the `heav3ns-micro` binary path using a deterministic priority order:
 * 1. Explicit `configuredPath` or `MEOWACC_RUNTIME_BIN` environment variable
 * 2. Bundled `<extensionFsPath>/bin/heav3ns-micro`
 * 3. Workspace `<workspacePath>/target/release/heav3ns-micro`
 * 4. Sibling `HEAV3NS-MICRO copy` or `HEAV3NS-MICRO` target/release binary
 * 5. `heav3ns-micro` on system `PATH`
 */
export function resolveHeav3nsBinary(options: BinaryResolverOptions = {}): string | null {
	const binaryName = process.platform === "win32" ? "heav3ns-micro.exe" : "heav3ns-micro"
	const candidates: string[] = []

	if (options.configuredPath?.trim()) {
		candidates.push(path.resolve(expandHome(options.configuredPath)))
	}
	if (process.env.MEOWACC_RUNTIME_BIN?.trim()) {
		candidates.push(path.resolve(expandHome(process.env.MEOWACC_RUNTIME_BIN)))
	}
	if (options.extensionFsPath) {
		candidates.push(path.join(options.extensionFsPath, "bin", binaryName))
	}
	if (options.workspacePath && options.allowWorkspaceBinary === true) {
		candidates.push(path.join(options.workspacePath, "target", "release", binaryName))
		candidates.push(path.join(options.workspacePath, "bin", binaryName))
	}
	if (options.extensionFsPath) {
		candidates.push(path.resolve(options.extensionFsPath, "..", "HEAV3NS-MICRO copy", "target", "release", binaryName))
		candidates.push(path.resolve(options.extensionFsPath, "..", "HEAV3NS-MICRO", "target", "release", binaryName))
	}

	for (const candidate of candidates) {
		if (isExecutableFile(candidate)) {
			return candidate
		}
	}

	return findOnPath(binaryName)
}
