#!/usr/bin/env node
/** [LAYER: INFRASTRUCTURE] */

import { execFileSync } from "node:child_process"
import * as fs from "node:fs/promises"
import { createRequire } from "node:module"
import * as path from "node:path"
import { findProtoFiles, rmrf } from "./file-utils.mjs"
import { generateHostBridge } from "./generate-hostbridge.mjs"
import { generateProtoBus } from "./generate-protobus.mjs"
import { loadServicesFromProtoDescriptor } from "./proto-utils.mjs"

const require = createRequire(import.meta.url)

const PROTO_DIR = path.resolve("proto")
const TS_OUT_DIR = path.resolve("src/shared/proto")
const GENERATED_OUT_DIR = path.resolve("src/generated")
const DESCRIPTOR_OUT_DIR = path.resolve("dist/proto")
const STAGE_ROOT = path.resolve("dist/.proto-stage")

const isWindows = process.platform === "win32"
const TS_PROTO_PLUGIN = isWindows
	? path.resolve("node_modules/.bin/protoc-gen-ts_proto.cmd")
	: require.resolve("ts-proto/protoc-gen-ts_proto")

const TS_PROTO_OPTIONS = [
	"env=both",
	"esModuleInterop=true",
	"outputServices=generic-definitions",
	"outputIndex=true",
	"useOptionals=none",
	"useDate=false",
]

/**
 * Resolve a working `protoc` executable:
 * 1. Explicit `PROTOC_PATH` environment variable
 * 2. System `protoc` in PATH (native on Apple Silicon, Linux, Windows)
 * 3. Bundled `grpc-tools` protoc binary (if installed as optional fallback)
 */
function resolveProtocBinary() {
	if (process.env.PROTOC_PATH) {
		return process.env.PROTOC_PATH
	}

	try {
		execFileSync("protoc", ["--version"], { stdio: "ignore" })
		return "protoc"
	} catch {
		// Fall through to grpc-tools if installed
	}

	try {
		const grpcToolsProtoc = path.join(require.resolve("grpc-tools"), "../bin/protoc")
		execFileSync(grpcToolsProtoc, ["--version"], { stdio: "ignore" })
		return grpcToolsProtoc
	} catch {
		throw new Error(
			"Could not find a working `protoc` binary. Install Protocol Buffers (`brew install protobuf` / `apt install protobuf-compiler`) or set PROTOC_PATH.",
		)
	}
}

async function movePath(src, dst) {
	await fs.mkdir(path.dirname(dst), { recursive: true })
	try {
		await fs.rename(src, dst)
	} catch (error) {
		if (error && error.code === "EXDEV") {
			await fs.cp(src, dst, { recursive: true, force: true })
			await rmrf(src)
			return
		}
		throw error
	}
}

async function replaceDir(stagedDir, targetDir) {
	await rmrf(targetDir)
	await movePath(stagedDir, targetDir)
}

async function main() {
	const protoc = resolveProtocBinary()

	const protoFiles = await findProtoFiles(PROTO_DIR)
	if (protoFiles.length === 0) {
		throw new Error(`No .proto files found in ${PROTO_DIR}`)
	}

	// Transactional staging: compile & validate into a temp staging directory first so
	// syntax errors or missing handler files never wipe existing generated TypeScript files.
	const stagedTsDir = path.join(STAGE_ROOT, "proto")
	const stagedGeneratedDir = path.join(STAGE_ROOT, "generated")
	const stagedDescriptorFile = path.join(STAGE_ROOT, "descriptor_set.pb")

	await rmrf(STAGE_ROOT)
	await fs.mkdir(stagedTsDir, { recursive: true })
	await fs.mkdir(stagedGeneratedDir, { recursive: true })

	try {
		console.log(`Compiling ${protoFiles.length} proto files using ${protoc}...`)

		// 1. Generate TypeScript message types + generic ServiceDefinitions via ts-proto
		execFileSync(
			protoc,
			[
				`--proto_path=${PROTO_DIR}`,
				`--plugin=protoc-gen-ts_proto=${TS_PROTO_PLUGIN}`,
				`--ts_proto_out=${stagedTsDir}`,
				`--ts_proto_opt=${TS_PROTO_OPTIONS.join(",")}`,
				...protoFiles,
			],
			{ stdio: "inherit" },
		)

		// 2. Generate binary FileDescriptorSet for reflection & service map codegen
		execFileSync(
			protoc,
			[`--proto_path=${PROTO_DIR}`, `--descriptor_set_out=${stagedDescriptorFile}`, "--include_imports", ...protoFiles],
			{ stdio: "inherit" },
		)

		// 3. Load descriptor set, validate all handlers exist, and generate ProtoBus & HostBridge glue
		const { protobusServices, hostServices } = await loadServicesFromProtoDescriptor(stagedDescriptorFile)
		await generateProtoBus(protobusServices, stagedGeneratedDir)
		await generateHostBridge(hostServices, stagedGeneratedDir)

		// 4. Commit staged outputs only after every validation step succeeded
		await movePath(stagedDescriptorFile, path.join(DESCRIPTOR_OUT_DIR, "descriptor_set.pb"))
		await replaceDir(stagedTsDir, TS_OUT_DIR)
		await replaceDir(stagedGeneratedDir, GENERATED_OUT_DIR)

		console.log("Proto build complete.")
	} finally {
		await rmrf(STAGE_ROOT)
	}
}

main().catch((error) => {
	console.error("Proto build failed:", error)
	process.exit(1)
})
