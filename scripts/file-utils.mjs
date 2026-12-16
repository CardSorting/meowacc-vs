/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs/promises"
import * as path from "node:path"

/**
 * Write `content` to `filePath`, creating parent directories automatically.
 */
export async function writeFileWithMkdirs(filePath, content) {
	await fs.mkdir(path.dirname(filePath), { recursive: true })
	await fs.writeFile(filePath, content, "utf8")
}

/**
 * Remove a file or directory recursively without throwing if missing.
 */
export async function rmrf(targetPath) {
	await fs.rm(targetPath, { force: true, recursive: true })
}

/**
 * Recursively collect all `.proto` files under `dir`, sorted deterministically.
 */
export async function findProtoFiles(dir) {
	const results = []
	async function walk(currentDir) {
		const entries = await fs.readdir(currentDir, { withFileTypes: true })
		for (const entry of entries) {
			const fullPath = path.join(currentDir, entry.name)
			if (entry.isDirectory()) {
				await walk(fullPath)
			} else if (entry.isFile() && entry.name.endsWith(".proto")) {
				results.push(fullPath)
			}
		}
	}
	await walk(dir)
	return results.sort()
}
