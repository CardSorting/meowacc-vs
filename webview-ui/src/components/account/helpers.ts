/** [LAYER: UI] */
import type { UsageTransaction as DietCodeAccountUsageTransaction } from "@shared/DietCodeAccount"
import type { UsageTransaction as ProtoUsageTransaction, UserOrganization } from "@shared/proto/dietcode/account"

export const getMainRole = (roles?: string[]) => {
	if (!roles) {
		return undefined
	}

	if (roles.includes("owner")) {
		return "Owner"
	}
	if (roles.includes("admin")) {
		return "Admin"
	}

	return "Member"
}

export const getDietCodeUris = (base: string, type: "dashboard" | "credits", _route?: "account" | "organization") => {
	const safeBase = base?.trim() ? base : "https://meowacc.com"
	if (type === "dashboard") {
		return new URL("/account/insights", safeBase)
	}
	return new URL("/ops", safeBase)
}

/**
 * Converts a protobuf UsageTransaction to a DietCodeAccount UsageTransaction
 * by adding the missing id and metadata fields
 */
function convertProtoUsageTransaction(protoTransaction: ProtoUsageTransaction): DietCodeAccountUsageTransaction {
	return {
		...protoTransaction,
		id: protoTransaction.generationId, // Use generationId as the id
		metadata: {
			additionalProp1: "",
			additionalProp2: "",
			additionalProp3: "",
		},
	}
}

/**
 * Converts an array of protobuf UsageTransactions to DietCodeAccount UsageTransactions
 */
export function convertProtoUsageTransactions(protoTransactions: ProtoUsageTransaction[]): DietCodeAccountUsageTransaction[] {
	return protoTransactions.map(convertProtoUsageTransaction)
}

export const isAdminOrOwner = (activeOrg: UserOrganization): boolean => {
	return activeOrg.roles.findIndex((role) => role === "admin" || role === "owner") > -1
}
