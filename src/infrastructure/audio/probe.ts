// [LAYER: INFRASTRUCTURE]
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { buildRuntimeSpawnEnv, isWindowsExecutableName, parsePathEntries } from "@plumbing/shell"

/**
 * Probes cross-platform PATH (including macOS/Linux non-login Homebrew/local tool paths) for
 * the first runnable audio utility binary.
 */
export function findAudioExecutableOnPath(names: readonly string[]): { name: string; fullPath: string } | null {
	const env = buildRuntimeSpawnEnv(process.env, { homeDir: os.homedir() })
	const dirs = parsePathEntries(env, process.platform)
	for (const baseName of names) {
		const candidates = process.platform === "win32" ? [`${baseName}.exe`, `${baseName}.cmd`, `${baseName}.bat`] : [baseName]
		for (const dir of dirs) {
			for (const file of candidates) {
				const fullPath = path.join(dir, file)
				try {
					const stat = fs.statSync(fullPath)
					if (!stat.isFile()) continue
					if (process.platform === "win32") {
						if (!isWindowsExecutableName(fullPath, env)) continue
					} else {
						fs.accessSync(fullPath, fs.constants.X_OK)
					}
					return { name: baseName, fullPath }
				} catch {
					// continue probing
				}
			}
		}
	}
	return null
}
