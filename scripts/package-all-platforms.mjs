#!/usr/bin/env node
/** [LAYER: INFRASTRUCTURE] */

import { execFileSync } from "node:child_process"
import * as crypto from "node:crypto"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, "..")
const BIN_DIR = path.join(ROOT_DIR, "bin")

const PLATFORMS = [
	{
		vsixTarget: "darwin-arm64",
		rustTarget: "aarch64-apple-darwin",
		zigTarget: null,
		builder: "cargo",
		binaryName: "heav3ns-micro",
		isWindows: false,
	},
	{
		vsixTarget: "darwin-x64",
		rustTarget: "x86_64-apple-darwin",
		zigTarget: null,
		builder: "cargo",
		binaryName: "heav3ns-micro",
		isWindows: false,
	},
	{
		vsixTarget: "linux-x64",
		rustTarget: "x86_64-unknown-linux-gnu",
		zigTarget: "x86_64-unknown-linux-gnu.2.28",
		builder: "zigbuild",
		binaryName: "heav3ns-micro",
		isWindows: false,
	},
	{
		vsixTarget: "linux-arm64",
		rustTarget: "aarch64-unknown-linux-gnu",
		zigTarget: "aarch64-unknown-linux-gnu.2.28",
		builder: "zigbuild",
		binaryName: "heav3ns-micro",
		isWindows: false,
	},
	{
		vsixTarget: "win32-x64",
		rustTarget: "x86_64-pc-windows-msvc",
		zigTarget: null,
		builder: "xwin",
		binaryName: "heav3ns-micro.exe",
		isWindows: true,
	},
	{
		vsixTarget: "win32-arm64",
		rustTarget: "aarch64-pc-windows-msvc",
		zigTarget: null,
		builder: "xwin",
		binaryName: "heav3ns-micro.exe",
		isWindows: true,
	},
]

function parseArgs(argv) {
	const args = {
		skipBuild: argv.includes("--skip-build"),
		skipRust: argv.includes("--skip-rust"),
		preRelease: argv.includes("--pre-release"),
		fullLto: argv.includes("--full-lto"),
		targets: null,
		outDir: null,
	}
	for (const arg of argv) {
		if (arg.startsWith("--targets=")) {
			args.targets = arg
				.slice("--targets=".length)
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean)
		} else if (arg.startsWith("--out-dir=")) {
			args.outDir = path.resolve(ROOT_DIR, arg.slice("--out-dir=".length))
		}
	}
	return args
}

function findHeav3nsMicroDir() {
	const candidates = [
		process.env.HEAV3NS_MICRO_DIR,
		path.resolve(ROOT_DIR, "../HEAV3NS-MICRO copy"),
		path.resolve(ROOT_DIR, "../HEAV3NS-MICRO"),
	].filter(Boolean)

	for (const candidate of candidates) {
		if (fs.existsSync(path.join(candidate, "Cargo.toml"))) {
			return candidate
		}
	}
	return null
}

function sha256File(filePath) {
	const hash = crypto.createHash("sha256")
	hash.update(fs.readFileSync(filePath))
	return hash.digest("hex")
}

function buildRustEnv(fullLto = false) {
	const extraBins = [
		path.join(os.homedir(), ".cargo", "bin"),
		"/opt/homebrew/opt/llvm@22/bin",
		"/opt/homebrew/opt/lld@22/bin",
		"/opt/homebrew/opt/llvm/bin",
		"/opt/homebrew/opt/lld/bin",
	].filter((dir) => fs.existsSync(dir))
	const env = {
		...process.env,
		PATH: [...extraBins, process.env.PATH || ""].filter(Boolean).join(path.delimiter),
	}
	if (!fullLto) {
		// Override Cargo.toml's single-threaded codegen-units=1 + LTO for ~5x faster cross-builds
		env.CARGO_PROFILE_RELEASE_CODEGEN_UNITS = env.CARGO_PROFILE_RELEASE_CODEGEN_UNITS || "16"
		env.CARGO_PROFILE_RELEASE_LTO = env.CARGO_PROFILE_RELEASE_LTO || "false"
		env.CARGO_PROFILE_RELEASE_OPT_LEVEL = env.CARGO_PROFILE_RELEASE_OPT_LEVEL || "2"
	}
	return env
}

function buildRustTarget(repoDir, platform, fullLto = false) {
	console.log(`\n==> Building heav3ns-micro for ${platform.vsixTarget} (${platform.rustTarget})...`)
	const env = buildRustEnv(fullLto)
	if (platform.builder === "cargo") {
		execFileSync("cargo", ["build", "--release", "--bin", "heav3ns-micro", "--target", platform.rustTarget], {
			cwd: repoDir,
			env,
			stdio: "inherit",
		})
	} else if (platform.builder === "zigbuild") {
		const targetArg = platform.zigTarget || platform.rustTarget
		execFileSync("cargo", ["zigbuild", "--release", "--bin", "heav3ns-micro", "--target", targetArg], {
			cwd: repoDir,
			env,
			stdio: "inherit",
		})
	} else if (platform.builder === "xwin") {
		const xwinDir = path.join(os.homedir(), "Library", "Caches", "cargo-xwin", "xwin")
		if (platform.rustTarget === "aarch64-pc-windows-msvc" && fs.existsSync(path.join(xwinDir, "crt", "lib", "aarch64"))) {
			// ring invokes clang (not clang-cl) on aarch64-pc-windows-msvc, so use -isystem flags directly against xwin cache
			env.CC_aarch64_pc_windows_msvc = "clang"
			env.AR_aarch64_pc_windows_msvc = "llvm-lib"
			env.CARGO_TARGET_AARCH64_PC_WINDOWS_MSVC_LINKER = "lld-link"
			env.CFLAGS_aarch64_pc_windows_msvc = [
				`--target=aarch64-pc-windows-msvc`,
				`-Wno-unused-command-line-argument`,
				`-idirafter${path.join(xwinDir, "crt", "include")}`,
				`-idirafter${path.join(xwinDir, "sdk", "include", "ucrt")}`,
				`-idirafter${path.join(xwinDir, "sdk", "include", "um")}`,
				`-idirafter${path.join(xwinDir, "sdk", "include", "shared")}`,
			].join(" ")
			env.CARGO_TARGET_AARCH64_PC_WINDOWS_MSVC_RUSTFLAGS = [
				`-Lnative=${path.join(xwinDir, "crt", "lib", "aarch64")}`,
				`-Lnative=${path.join(xwinDir, "sdk", "lib", "um", "aarch64")}`,
				`-Lnative=${path.join(xwinDir, "sdk", "lib", "ucrt", "aarch64")}`,
			].join(" ")
			execFileSync("cargo", ["build", "--release", "--bin", "heav3ns-micro", "--target", platform.rustTarget], {
				cwd: repoDir,
				env,
				stdio: "inherit",
			})
		} else {
			execFileSync("cargo", ["xwin", "build", "--release", "--bin", "heav3ns-micro", "--target", platform.rustTarget], {
				cwd: repoDir,
				env,
				stdio: "inherit",
			})
		}
	} else {
		throw new Error(`Unsupported builder: ${platform.builder}`)
	}
}

function readRuntimeVersion(repoDir) {
	try {
		const raw = fs.readFileSync(path.join(repoDir, "Cargo.toml"), "utf8")
		const m = raw.match(/^\s*version\s*=\s*"([^"]+)"/m)
		return m?.[1] || "unknown"
	} catch {
		return "unknown"
	}
}

function tryCodesignMacBinary(binPath) {
	if (process.platform !== "darwin") {
		return false
	}
	const signId =
		process.env.MEOWACC_SIGN_ID ||
		process.env.HEAV3NS_SIGN_ID ||
		"Developer ID Application: BRIGHTMINDS LLC (C35F6CCNLU)"
	try {
		execFileSync("codesign", ["--force", "--sign", signId, "--options", "runtime", "--timestamp", binPath], {
			stdio: "pipe",
		})
		execFileSync("codesign", ["--verify", "--strict", binPath], { stdio: "pipe" })
		console.log(`  [codesign] Signed & verified ${path.basename(binPath)} (${signId})`)
		return true
	} catch {
		console.warn(`  [codesign] Skipped (identity unavailable): ${path.basename(binPath)}`)
		return false
	}
}

function verifyVsixContents(vsixPath, expectedBinaryName) {
	const listing = execFileSync("unzip", ["-Z1", vsixPath], { encoding: "utf8" })
	const entries = new Set(listing.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
	const required = [
		"extension/package.json",
		"extension/dist/extension.js",
		"extension/webview-ui/build/index.html",
		`extension/bin/${expectedBinaryName}`,
	]
	for (const req of required) {
		if (!entries.has(req)) {
			throw new Error(`VSIX verification failed for ${path.basename(vsixPath)}: missing required entry '${req}'`)
		}
	}
	const forbiddenBinary = expectedBinaryName === "heav3ns-micro.exe" ? "heav3ns-micro" : "heav3ns-micro.exe"
	if (entries.has(`extension/bin/${forbiddenBinary}`)) {
		throw new Error(
			`VSIX verification failed for ${path.basename(vsixPath)}: contains wrong-platform binary 'extension/bin/${forbiddenBinary}'`,
		)
	}
	console.log(`  [verify] ${path.basename(vsixPath)} OK (${entries.size} entries, bin/${expectedBinaryName} present)`)
}

function clearBinDir() {
	fs.mkdirSync(BIN_DIR, { recursive: true })
	for (const name of ["heav3ns-micro", "heav3ns-micro.exe"]) {
		const target = path.join(BIN_DIR, name)
		if (fs.existsSync(target)) {
			fs.rmSync(target, { force: true })
		}
	}
}

function copyOrLink(src, dst) {
	fs.mkdirSync(path.dirname(dst), { recursive: true })
	if (fs.existsSync(dst)) {
		fs.rmSync(dst, { force: true })
	}
	try {
		fs.linkSync(src, dst)
	} catch {
		fs.copyFileSync(src, dst)
	}
}

function writeMarketplaceScripts(outDir, version) {
	const vscodeDir = path.join(outDir, "vscode-marketplace")
	const openvsxDir = path.join(outDir, "open-vsx")

	const vscodeScript = `#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN=false
EXTRA_FLAGS=""

for arg in "$@"; do
  case "$arg" in
    --pre-release) EXTRA_FLAGS="--pre-release" ;;
    --dry-run) DRY_RUN=true ;;
    *) echo "Unknown argument: $arg"; exit 1 ;;
  esac
done

if [ "$DRY_RUN" = false ] && [ -z "\${VSCE_PAT:-}" ]; then
  echo "ERROR: VSCE_PAT is not set. Export your Visual Studio Marketplace PAT first:"
  echo "  export VSCE_PAT=\\"<your-azure-devops-pat>\\""
  exit 1
fi

echo "Publishing MEOWACC-VS v${version} to Visual Studio Code Marketplace..."
for vsix in "$DIR"/*/*.vsix; do
  platform="$(basename "$(dirname "$vsix")")"
  echo "-> [VS Code Marketplace | $platform] $(basename "$vsix")"
  if [ "$DRY_RUN" = false ]; then
    npx --yes @vscode/vsce publish --packagePath "$vsix" --skip-duplicate \${EXTRA_FLAGS} -p "$VSCE_PAT"
  fi
done
echo "Done."
`
	const vscodeScriptPath = path.join(vscodeDir, "publish-vscode.sh")
	fs.writeFileSync(vscodeScriptPath, vscodeScript, "utf8")
	fs.chmodSync(vscodeScriptPath, 0o755)

	const openvsxScript = `#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN=false
EXTRA_FLAGS=""

for arg in "$@"; do
  case "$arg" in
    --pre-release) EXTRA_FLAGS="--pre-release" ;;
    --dry-run) DRY_RUN=true ;;
    *) echo "Unknown argument: $arg"; exit 1 ;;
  esac
done

if [ "$DRY_RUN" = false ] && [ -z "\${OVSX_PAT:-}" ]; then
  echo "ERROR: OVSX_PAT is not set. Export your Open VSX access token first:"
  echo "  export OVSX_PAT=\\"<your-open-vsx-token>\\""
  exit 1
fi

echo "Publishing MEOWACC-VS v${version} to Open VSX Registry..."
for vsix in "$DIR"/*/*.vsix; do
  platform="$(basename "$(dirname "$vsix")")"
  echo "-> [Open VSX | $platform] $(basename "$vsix")"
  if [ "$DRY_RUN" = false ]; then
    npx --yes ovsx@latest publish "$vsix" --skip-duplicate \${EXTRA_FLAGS} -p "$OVSX_PAT"
  fi
done
echo "Done."
`
	const openvsxScriptPath = path.join(openvsxDir, "publish-openvsx.sh")
	fs.writeFileSync(openvsxScriptPath, openvsxScript, "utf8")
	fs.chmodSync(openvsxScriptPath, 0o755)

	const rootScriptPath = path.join(outDir, "publish.sh")
	const rootScript = `#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
PUBLISH_VSCODE=true
PUBLISH_OPENVSX=true
PASSTHROUGH=()

for arg in "$@"; do
  case "$arg" in
    --vscode-only) PUBLISH_OPENVSX=false ;;
    --openvsx-only) PUBLISH_VSCODE=false ;;
    *) PASSTHROUGH+=("$arg") ;;
  esac
done

if [ "$PUBLISH_VSCODE" = true ]; then
  "$DIR/vscode-marketplace/publish-vscode.sh" "\${PASSTHROUGH[@]}"
fi

if [ "$PUBLISH_OPENVSX" = true ]; then
  "$DIR/open-vsx/publish-openvsx.sh" "\${PASSTHROUGH[@]}"
fi
`
	fs.writeFileSync(rootScriptPath, rootScript, "utf8")
	fs.chmodSync(rootScriptPath, 0o755)
}

function main() {
	const args = parseArgs(process.argv.slice(2))
	const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"))
	const version = pkg.version
	const name = pkg.name
	const outDir = args.outDir || path.join(ROOT_DIR, "releases", `v${version}`)

	const selectedPlatforms = args.targets
		? PLATFORMS.filter((p) => args.targets.includes(p.vsixTarget))
		: PLATFORMS

	if (selectedPlatforms.length === 0) {
		throw new Error(`No matching platforms. Valid targets: ${PLATFORMS.map((p) => p.vsixTarget).join(", ")}`)
	}

	const repoDir = findHeav3nsMicroDir()
	if (!repoDir) {
		throw new Error(
			"Could not locate HEAV3NS-MICRO repository. Set HEAV3NS_MICRO_DIR or place it alongside MEOWACC-VS.",
		)
	}
	const runtimeVersion = readRuntimeVersion(repoDir)

	if (!args.skipBuild) {
		console.log("==> Building extension & webview (npm run build:prod)...")
		execFileSync("npm", ["run", "build:prod"], { cwd: ROOT_DIR, stdio: "inherit" })
	}

	fs.mkdirSync(outDir, { recursive: true })

	// Backup existing host binary so local dev environment is preserved
	const hostBinName = process.platform === "win32" ? "heav3ns-micro.exe" : "heav3ns-micro"
	const hostBinPath = path.join(BIN_DIR, hostBinName)
	const backupBinPath = path.join(BIN_DIR, `.${hostBinName}.backup`)
	const hadHostBin = fs.existsSync(hostBinPath)
	if (hadHostBin) {
		fs.copyFileSync(hostBinPath, backupBinPath)
	}

	const manifestEntries = []
	const checksumLines = []

	try {
		for (const platform of selectedPlatforms) {
			if (!args.skipRust) {
				buildRustTarget(repoDir, platform, args.fullLto)
			}

			const builtBin = path.join(repoDir, "target", platform.rustTarget, "release", platform.binaryName)
			if (!fs.existsSync(builtBin)) {
				throw new Error(`Missing compiled binary for ${platform.vsixTarget}: ${builtBin}`)
			}

			clearBinDir()
			const stagedBin = path.join(BIN_DIR, platform.binaryName)
			fs.copyFileSync(builtBin, stagedBin)
			if (!platform.isWindows) {
				fs.chmodSync(stagedBin, 0o755)
			}
			const signed = platform.vsixTarget.startsWith("darwin-") ? tryCodesignMacBinary(stagedBin) : false

			const vsixFilename = `${name}-${version}-${platform.vsixTarget}.vsix`
			const vscodeTargetDir = path.join(outDir, "vscode-marketplace", platform.vsixTarget)
			const openvsxTargetDir = path.join(outDir, "open-vsx", platform.vsixTarget)
			fs.mkdirSync(vscodeTargetDir, { recursive: true })
			fs.mkdirSync(openvsxTargetDir, { recursive: true })

			const vscodeVsixPath = path.join(vscodeTargetDir, vsixFilename)
			const openvsxVsixPath = path.join(openvsxTargetDir, vsixFilename)
			const vsceArgs = [
				"package",
				"--no-dependencies",
				"--allow-missing-repository",
				"--target",
				platform.vsixTarget,
				"--out",
				vscodeVsixPath,
			]
			if (args.preRelease) {
				vsceArgs.push("--pre-release")
			}

			console.log(`==> Packaging ${vsixFilename}...`)
			execFileSync("vsce", vsceArgs, { cwd: ROOT_DIR, stdio: "inherit" })
			verifyVsixContents(vscodeVsixPath, platform.binaryName)
			copyOrLink(vscodeVsixPath, openvsxVsixPath)

			const stat = fs.statSync(vscodeVsixPath)
			const sha256 = sha256File(vscodeVsixPath)
			checksumLines.push(`${sha256}  ${platform.vsixTarget}/${vsixFilename}`)
			manifestEntries.push({
				target: platform.vsixTarget,
				rustTarget: platform.rustTarget,
				binaryName: platform.binaryName,
				runtimeVersion,
				codesigned: signed,
				filename: vsixFilename,
				vscodePath: `vscode-marketplace/${platform.vsixTarget}/${vsixFilename}`,
				openVsxPath: `open-vsx/${platform.vsixTarget}/${vsixFilename}`,
				bytes: stat.size,
				sha256,
			})
		}
	} finally {
		clearBinDir()
		if (hadHostBin && fs.existsSync(backupBinPath)) {
			fs.renameSync(backupBinPath, hostBinPath)
			if (process.platform !== "win32") {
				fs.chmodSync(hostBinPath, 0o755)
			}
		} else if (fs.existsSync(backupBinPath)) {
			fs.rmSync(backupBinPath, { force: true })
		}
	}

	const checksumBody = `${checksumLines.join("\n")}\n`
	fs.writeFileSync(path.join(outDir, "SHA256SUMS.txt"), checksumBody, "utf8")
	fs.writeFileSync(path.join(outDir, "vscode-marketplace", "SHA256SUMS.txt"), checksumBody, "utf8")
	fs.writeFileSync(path.join(outDir, "open-vsx", "SHA256SUMS.txt"), checksumBody, "utf8")
	fs.writeFileSync(
		path.join(outDir, "manifest.json"),
		JSON.stringify(
			{
				name,
				publisher: pkg.publisher,
				version,
				runtimeVersion,
				generatedAt: new Date().toISOString(),
				marketplaces: {
					vscode: "vscode-marketplace",
					openVsx: "open-vsx",
				},
				artifacts: manifestEntries,
			},
			null,
			2,
		) + "\n",
		"utf8",
	)
	writeMarketplaceScripts(outDir, version)

	console.log(`\nSuccessfully packaged ${manifestEntries.length} platform VSIXs into ${outDir}`)
	console.log(`  VS Code Marketplace: ${path.join(outDir, "vscode-marketplace")}`)
	console.log(`  Open VSX Registry:   ${path.join(outDir, "open-vsx")}`)
	for (const entry of manifestEntries) {
		const mb = (entry.bytes / (1024 * 1024)).toFixed(2)
		console.log(`  - ${entry.target}/${entry.filename} (${mb} MB)`)
	}
}

main()
