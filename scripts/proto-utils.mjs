/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs/promises"
import * as path from "node:path"
import * as grpc from "@grpc/grpc-js"
import * as protoLoader from "@grpc/proto-loader"

const DESCRIPTOR_SET = path.resolve("dist/proto/descriptor_set.pb")

const typeNameToFQN = new Map()

function addTypeNameToFqn(name, fqn) {
	if (typeNameToFQN.has(name) && typeNameToFQN.get(name) !== fqn) {
		throw new Error(`Proto type ${name} redefined (${fqn} vs ${typeNameToFQN.get(name)}).`)
	}
	typeNameToFQN.set(name, fqn)
}

/**
 * Resolve a simple proto message name (e.g. "StringRequest") to its TypeScript namespace FQN (e.g. "proto.app.StringRequest").
 */
export function getFqn(name) {
	if (!typeNameToFQN.has(name)) {
		throw new Error(`No FQN registered for proto message type: ${name}`)
	}
	return typeNameToFQN.get(name)
}

export function sortedEntries(record) {
	return Object.entries(record).sort(([a], [b]) => a.localeCompare(b))
}

export async function loadServicesFromProtoDescriptor(descriptorPath = DESCRIPTOR_SET) {
	typeNameToFQN.clear()
	const descriptorBuffer = await fs.readFile(descriptorPath)
	const packageDefinition = protoLoader.loadFileDescriptorSetFromBuffer(descriptorBuffer, {
		longs: Number,
	})
	const proto = grpc.loadPackageDefinition(packageDefinition)

	const hostServices = {}
	if (proto.host) {
		for (const [name, def] of Object.entries(proto.host)) {
			if (def && "service" in def) {
				hostServices[name] = def
			} else {
				addTypeNameToFqn(name, `proto.host.${name}`)
			}
		}
	}

	const protobusServices = {}
	if (proto.dietcode) {
		for (const [name, def] of Object.entries(proto.dietcode)) {
			if (def && "service" in def) {
				protobusServices[name] = def
			} else {
				addTypeNameToFqn(name, `proto.dietcode.${name}`)
			}
		}
	}

	return { protobusServices, hostServices }
}
