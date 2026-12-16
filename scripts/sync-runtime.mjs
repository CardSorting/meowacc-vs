#!/usr/bin/env node
/** [LAYER: INFRASTRUCTURE] */

import { execFileSync } from "node:child_process"
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, "..")
const BIN_DIR = path.join(ROOT_DIR, "bin")
const TARGET_BIN = path.join(BIN_DIR, process.platform === "win32" ? "heav3ns-micro.exe" : "heav3ns-micro")

const shouldBuild = process.argv.includes("--build")

function findHeav3nsMicroDir() {
	const candidates = [
		process.env.HEAV3NS_MICRO_DIR,
		path.resolve(ROOT_DIR, "../HEAV3NS-MICRO copy"),
		path.resolve(ROOT_DIR, "../HEAV3NS-MICRO"),
	].filter(Boolean)

	for (const candidate of candidates) {
		const cargoToml = path.join(candidate, "Cargo.toml")
		if (fs.existsSync(cargoToml)) {
			return candidate
		}
	}
	return null
}

function main() {
	const repoDir = findHeav3nsMicroDir()
	if (!repoDir) {
		throw new Error(
			"Could not locate HEAV3NS-MICRO repository. Set HEAV3NS_MICRO_DIR or place it alongside MEOWACC-VS.",
		)
	}

	if (shouldBuild) {
		console.log(`Building heav3ns-micro in ${repoDir}...`)
		execFileSync("cargo", ["build", "--release"], { cwd: repoDir, stdio: "inherit" })
	}

	const binaryName = process.platform === "win32" ? "heav3ns-micro.exe" : "heav3ns-micro"
	const releasePath = path.join(repoDir, "target", "release", binaryName)
	const debugPath = path.join(repoDir, "target", "debug", binaryName)
	const sourceBin = fs.existsSync(releasePath) ? releasePath : fs.existsSync(debugPath) ? debugPath : null

	if (!sourceBin) {
		throw new Error(
			`No compiled heav3ns-micro binary found in ${repoDir}/target/{release,debug}. Run with --build first.`,
		)
	}

	fs.mkdirSync(BIN_DIR, { recursive: true })
	fs.copyFileSync(sourceBin, TARGET_BIN)
	if (process.platform !== "win32") {
		fs.chmodSync(TARGET_BIN, 0o755)
	}

	console.log(`Synced runtime binary: ${sourceBin} -> ${TARGET_BIN}`)
}

main()
