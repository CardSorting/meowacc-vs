// [LAYER: INFRASTRUCTURE]
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { writeFileWithMkdirs } from "./file-utils.mjs"
import { getFqn } from "./proto-utils.mjs"

const CLIENT_FILE = path.resolve("src/generated/client/rpc-client.ts")
const SERVICE_TYPES_FILE = path.resolve("src/generated/protobus/service-types.ts")
const SERVICES_FILE = path.resolve("src/generated/protobus/services.ts")

const SCRIPT_NAME = path.relative(process.cwd(), fileURLToPath(import.meta.url))

export async function generateProtoBus(protobusServices, generatedRoot = path.resolve("src/generated")) {
	const resolvedHandlers = validateServices(protobusServices)
	const clientFile = path.join(generatedRoot, "client/rpc-client.ts")
	const serviceTypesFile = path.join(generatedRoot, "protobus/service-types.ts")
	const servicesFile = path.join(generatedRoot, "protobus/services.ts")

	await generateWebviewClients(protobusServices, clientFile)
	await generateServiceTypes(protobusServices, serviceTypesFile)
	await generateServiceHandlers(protobusServices, resolvedHandlers, servicesFile)

	console.log("Generated ProtoBus files:")
	console.log(`  - src/generated/client/rpc-client.ts`)
	console.log(`  - src/generated/protobus/service-types.ts`)
	console.log(`  - src/generated/protobus/services.ts`)
}

function sortedEntries(obj) {
	return Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))
}

function barrelExportsSymbol(barrelPath, symbolName) {
	if (!fs.existsSync(barrelPath)) {
		return false
	}
	const content = fs.readFileSync(barrelPath, "utf8")
	const directDecl = new RegExp(`export\\s+(?:async\\s+)?(?:function|const)\\s+${symbolName}\\b`)
	const reExport = new RegExp(`export\\s*\\{[^}]*\\b${symbolName}\\b`)
	return directDecl.test(content) || reExport.test(content)
}

function validateServices(protobusServices) {
	const missingHandlers = []
	const resolvedHandlers = new Map()

	for (const [serviceName, def] of sortedEntries(protobusServices)) {
		const dir = getDirName(serviceName)
		const barrelPath = path.resolve("src/core/controller", dir, "index.ts")
		for (const [rpcName, rpc] of sortedEntries(def.service)) {
			if (rpc.requestStream) {
				throw new Error(`Client-side request streaming is not supported (${serviceName}.${rpcName})`)
			}
			if (/[A-Z]{2}/.test(rpcName)) {
				throw new Error(
					`RPC "${serviceName}.${rpcName}" contains consecutive uppercase letters, which breaks ts-proto/grpc-js casing parity. Use camelCase (e.g. "getApiKey").`,
				)
			}
			const handlerPath = path.resolve("src/core/controller", dir, `${rpcName}.ts`)
			if (fs.existsSync(handlerPath)) {
				resolvedHandlers.set(`${serviceName}.${rpcName}`, `@core/controller/${dir}/${rpcName}`)
			} else if (barrelExportsSymbol(barrelPath, rpcName)) {
				resolvedHandlers.set(`${serviceName}.${rpcName}`, `@core/controller/${dir}/index`)
			} else {
				missingHandlers.push(
					`src/core/controller/${dir}/${rpcName}.ts or export in index.ts (for dietcode.${serviceName}.${rpcName})`,
				)
			}
		}
	}

	if (missingHandlers.length > 0) {
		throw new Error(
			`Missing ProtoBus RPC handler implementation file(s):\n  - ${missingHandlers.join("\n  - ")}`,
		)
	}

	return resolvedHandlers
}

async function generateWebviewClients(protobusServices, outFile = CLIENT_FILE) {
	const clients = []
	let hasUnary = false
	let hasStreaming = false

	for (const [serviceName, def] of sortedEntries(protobusServices)) {
		const rpcs = []
		for (const [rpcName, rpc] of sortedEntries(def.service)) {
			const requestType = getFqn(rpc.requestType.type.name)
			const responseType = getFqn(rpc.responseType.type.name)

			if (!rpc.responseStream) {
				hasUnary = true
				rpcs.push(
					`\tstatic async ${rpcName}(request: ${requestType}, options?: CallOptions): Promise<${responseType}> {\n` +
						`\t\treturn this.makeUnaryRequest("${rpcName}", request, ${requestType}.toJSON, ${responseType}.fromJSON, options)\n` +
						`\t}`,
				)
			} else {
				hasStreaming = true
				rpcs.push(
					`\tstatic ${rpcName}(request: ${requestType}, callbacks: StreamCallbacks<${responseType}>, options?: StreamCallOptions): () => void {\n` +
						`\t\treturn this.makeStreamingRequest("${rpcName}", request, ${requestType}.toJSON, ${responseType}.fromJSON, callbacks, options)\n` +
						`\t}`,
				)
				rpcs.push(
					`\tstatic ${rpcName}Stream(request: ${requestType}, options?: StreamCallOptions): AsyncIterableIterator<${responseType}> {\n` +
						`\t\treturn this.makeAsyncStream("${rpcName}", request, ${requestType}.toJSON, ${responseType}.fromJSON, options)\n` +
						`\t}`,
				)
			}
		}

		clients.push(
			`export class ${serviceName}Client extends ProtoBusClient {\n` +
				`\tstatic override serviceName = "dietcode.${serviceName}"\n\n` +
				`${rpcs.join("\n\n")}\n` +
				`}`,
		)
	}

	const clientImports = ["ProtoBusClient"]
	if (hasUnary) {
		clientImports.unshift("type CallOptions")
	}
	if (hasStreaming) {
		clientImports.push("type StreamCallOptions", "type StreamCallbacks")
	}

	const output = `// [LAYER: UI]
// GENERATED CODE -- DO NOT EDIT!
// Generated by ${SCRIPT_NAME}
import {
	${clientImports.join(",\n\t")},
} from "@ui/client/rpc-client-base"
import * as proto from "@shared/proto/index"

${clients.join("\n\n")}
`

	await writeFileWithMkdirs(outFile, output)
}

async function generateServiceTypes(protobusServices, outFile = SERVICE_TYPES_FILE) {
	const blocks = []
	let hasStreaming = false

	for (const [serviceName, def] of sortedEntries(protobusServices)) {
		const domain = getDomainName(serviceName)
		const lines = [`// ${domain} Service Handler Types`, `export type ${serviceName}Handlers = {`]

		for (const [rpcName, rpc] of sortedEntries(def.service)) {
			const requestType = getFqn(rpc.requestType.type.name)
			const responseType = getFqn(rpc.responseType.type.name)

			if (!rpc.responseStream) {
				lines.push(
					`\t${rpcName}: (controller: IController, request: ${requestType}, context?: RpcContext) => Promise<${responseType}>`,
				)
			} else {
				hasStreaming = true
				lines.push(
					`\t${rpcName}: (controller: IController, request: ${requestType}, responseStream: StreamingResponseHandler<${responseType}>, requestId?: string, context?: RpcContext) => Promise<void>`,
				)
			}
		}

		lines.push("}")
		blocks.push(lines.join("\n"))
	}

	const rpcTypeImports = hasStreaming ? "RpcContext, StreamingResponseHandler" : "RpcContext"

	const output = `// [LAYER: CORE]
// GENERATED CODE -- DO NOT EDIT!
// Generated by ${SCRIPT_NAME}
import type { IController } from "@core/controller/index"
import type { ${rpcTypeImports} } from "@domain/rpc-types"
import type * as proto from "@shared/proto/index"

${blocks.join("\n\n")}
`

	await writeFileWithMkdirs(outFile, output)
}

async function generateServiceHandlers(protobusServices, resolvedHandlers, outFile = SERVICES_FILE) {
	const imports = []
	const serviceDescriptors = []
	const serviceMapEntries = []

	for (const [serviceName, def] of sortedEntries(protobusServices)) {
		const domain = getDomainName(serviceName)

		imports.push(`// ${domain} Service`)
		const groupedImports = new Map()
		const handlerValidationLines = [`const _check${serviceName}: serviceTypes.${serviceName}Handlers = {`]
		const descriptorLines = [`const ${serviceName}Descriptors = {`]

		for (const [rpcName, rpc] of sortedEntries(def.service)) {
			const requestType = getFqn(rpc.requestType.type.name)
			const responseType = getFqn(rpc.responseType.type.name)
			const isStreaming = Boolean(rpc.responseStream)
			const importPath = resolvedHandlers.get(`${serviceName}.${rpcName}`)

			if (!groupedImports.has(importPath)) {
				groupedImports.set(importPath, [])
			}
			groupedImports.get(importPath).push(rpcName)

			handlerValidationLines.push(`\t${rpcName},`)
			descriptorLines.push(
				`\t${rpcName}: {\n` +
					`\t\tisStreaming: ${isStreaming},\n` +
					`\t\tdecodeRequest: (raw: unknown, encoding: WireEncoding) =>\n` +
					`\t\t\tencoding === "json"\n` +
					`\t\t\t\t? ${requestType}.fromJSON(raw)\n` +
					`\t\t\t\t: ${requestType}.fromPartial((raw ?? {}) as Partial<${requestType}>),\n` +
					`\t\tencodeResponse: (res: ${responseType}, encoding: WireEncoding) =>\n` +
					`\t\t\tencoding === "json" ? ${responseType}.toJSON(res) : ${responseType}.create(res),\n` +
					`\t\thandler: ${rpcName},\n` +
					`\t},`,
			)
		}

		for (const [importPath, symbols] of groupedImports.entries()) {
			imports.push(`import { ${symbols.join(", ")} } from "${importPath}"`)
		}

		handlerValidationLines.push("}")
		descriptorLines.push("}")
		imports.push("")
		serviceDescriptors.push(`${handlerValidationLines.join("\n")}\nvoid _check${serviceName}\n\n${descriptorLines.join("\n")}`)
		serviceMapEntries.push(`\t"dietcode.${serviceName}": ${serviceName}Descriptors,`)
	}

	const output = `// [LAYER: CORE]
// GENERATED CODE -- DO NOT EDIT!
// Generated by ${SCRIPT_NAME}
import type { ServiceDescriptorMap } from "@core/rpc/index"
import type { WireEncoding } from "@domain/rpc-types"
import type * as serviceTypes from "@generated/protobus/service-types"
import * as proto from "@shared/proto/index"

${imports.join("\n")}
${serviceDescriptors.join("\n\n")}

export const serviceHandlers: ServiceDescriptorMap = {
${serviceMapEntries.join("\n")}
}
`

	await writeFileWithMkdirs(outFile, output)
}

function getDomainName(serviceName) {
	return serviceName.replace(/Service$/, "")
}

function getDirName(serviceName) {
	const domain = getDomainName(serviceName)
	return domain.charAt(0).toLowerCase() + domain.slice(1)
}
