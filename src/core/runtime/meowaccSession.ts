/** [LAYER: CORE] */
import type {
	ExecutionPostureSlug,
	MeowAccLegalConsentPayload,
	MeowAccPermissionsPayload,
	MeowAccSummaryPayload,
	MeowAccWorkspaceOption,
} from "@domain/runtime-types"

const DEFAULT_MEOWACC_ENDPOINT = "https://meowacc.com"

interface NormalizedMeowAccWorkspace {
	orgId: string
	name: string
	tier: string
	costCenterCode: string
	seatLimit: number
	role: string
	seatStatus: string
	active: boolean
}

export interface NormalizedMeowAccStatus {
	authenticated: boolean
	legalAccepted: boolean
	isOperationalAccessUnlocked: boolean
	endpointUrl: string
	accountId?: string
	displayName?: string
	orgId?: string
	orgName?: string
	planTier?: string
	costCenterCode?: string
	seatId?: string
	seatHandle?: string
	seatRole?: string
	seatStatus?: string
	monthlyBudgetCapUsd?: number
	currentMonthSpendUsd: number
	capBreached: boolean
	telemetryOptIn: boolean
	legalConsent?: MeowAccLegalConsentPayload
	effectivePermissions: MeowAccPermissionsPayload
	permissionsSummaryLine: string
	workspaces: NormalizedMeowAccWorkspace[]
}

interface ActiveDeviceFlowState {
	deviceCode: string
	userCode: string
	verificationUri: string
	endpointUrl: string
	authProvider?: string
	expiresAtMs?: number
	status: "waiting" | "approved" | "expired" | "cancelled"
}

const POSTURE_ORDER: ExecutionPostureSlug[] = ["ask", "accept_edits", "plan", "auto_review", "full_access"]

export function deriveMeowAccPermissions(
	tier = "solo",
	role = "member",
	_capBreached = false,
): MeowAccPermissionsPayload {
	const t = tier.trim().toLowerCase()
	const r = role.trim().toLowerCase()
	const isFinance = r === "finance"

	let tierNorm = "solo"
	let tierLabel = "Solo Maker"
	let seatLimit = 1
	let maxConcurrentWorkspaces = 2
	if (t === "enterprise") {
		tierNorm = "enterprise"
		tierLabel = "Enterprise"
		seatLimit = 250
		maxConcurrentWorkspaces = 32
	} else if (t === "studio") {
		tierNorm = "studio"
		tierLabel = "Small Studio"
		seatLimit = 15
		maxConcurrentWorkspaces = 6
	}

	let allowedPostures: string[]
	if (isFinance) {
		allowedPostures = ["plan", "ask"]
	} else if (tierNorm === "enterprise") {
		allowedPostures = ["plan", "ask", "accept_edits", "auto_review", "full_access"]
	} else if (tierNorm === "studio") {
		allowedPostures = ["plan", "ask", "accept_edits", "auto_review"]
	} else {
		allowedPostures = ["plan", "ask", "accept_edits"]
	}

	const isTeam = tierNorm === "studio" || tierNorm === "enterprise"
	return {
		tier: tierNorm,
		tierLabel,
		seatLimit,
		maxConcurrentWorkspaces,
		allowedPostures,
		agentSwarmEnabled: !isFinance && isTeam,
		specialistTeamsEnabled: !isFinance && isTeam,
		criticalReviewEnabled: !isFinance && tierNorm === "enterprise",
		swarmRadarEnabled: !isFinance && isTeam,
		proDeskRankings: true,
		canManageSeats: r === "owner" || r === "lead",
		canManageBudgets: r === "owner" || r === "finance",
		canViewStatements: r === "owner" || r === "finance" || r === "lead",
		canRotateDeskKey: r === "owner",
		orgGuardrailsEnforced: false,
	}
}

function formatPermissionsSummaryLine(perms: MeowAccPermissionsPayload): string {
	const swarmState = perms.agentSwarmEnabled
		? perms.criticalReviewEnabled
			? "Swarm + Critical Review"
			: "Agent Swarm ON"
		: "Single-Agent"
	const postures = perms.allowedPostures
		.map((p) =>
			p
				.replace(/_/g, " ")
				.replace(/-/g, " ")
				.replace(/\b\w/g, (c) => c.toUpperCase()),
		)
		.join(" / ")
	const seatNoun = perms.seatLimit === 1 ? "seat" : "seats"
	return `${perms.tierLabel} · ${perms.seatLimit} ${seatNoun} · ${perms.maxConcurrentWorkspaces} windows · ${swarmState} · Postures: ${postures}`
}

export function allowsPosture(perms: MeowAccPermissionsPayload, posture: ExecutionPostureSlug): boolean {
	const target = posture.toLowerCase().replace(/-/g, "_")
	return perms.allowedPostures.some((p) => p.trim().toLowerCase().replace(/-/g, "_") === target)
}

export function clampPosture(perms: MeowAccPermissionsPayload, requested: ExecutionPostureSlug): ExecutionPostureSlug {
	if (allowsPosture(perms, requested)) return requested
	for (const fallback of ["auto_review", "accept_edits", "ask", "plan"] as const) {
		if (allowsPosture(perms, fallback)) return fallback
	}
	return "ask"
}

export function nextAllowedPosture(perms: MeowAccPermissionsPayload, current: ExecutionPostureSlug): ExecutionPostureSlug {
	const allowed = POSTURE_ORDER.filter((p) => allowsPosture(perms, p))
	if (allowed.length === 0) return "ask"
	const idx = allowed.indexOf(current)
	return idx >= 0 ? allowed[(idx + 1) % allowed.length]! : allowed[0]!
}

function normalizeWorkspace(ws: MeowAccWorkspaceOption, activeOrgId?: string): NormalizedMeowAccWorkspace {
	return {
		orgId: ws.orgId,
		name: ws.name || ws.orgName || ws.orgId,
		tier: (ws.tier || ws.planTier || "studio").toLowerCase(),
		costCenterCode: ws.costCenterCode ?? "",
		seatLimit: ws.seatLimit ?? 1,
		role: ws.role ?? "member",
		seatStatus: ws.seatStatus ?? "active",
		active: Boolean(ws.active || (activeOrgId && ws.orgId === activeOrgId)),
	}
}

export function normalizeMeowAccSummary(raw?: MeowAccSummaryPayload | null): NormalizedMeowAccStatus {
	if (!raw || !raw.authenticated) {
		const perms = deriveMeowAccPermissions("solo", "member", false)
		return {
			authenticated: false,
			legalAccepted: false,
			isOperationalAccessUnlocked: false,
			endpointUrl: raw?.endpointUrl || DEFAULT_MEOWACC_ENDPOINT,
			currentMonthSpendUsd: 0,
			capBreached: false,
			telemetryOptIn: false,
			effectivePermissions: perms,
			permissionsSummaryLine: formatPermissionsSummaryLine(perms),
			workspaces: [],
		}
	}

	const derived = deriveMeowAccPermissions(raw.planTier ?? "solo", raw.seatRole ?? "member", Boolean(raw.capBreached))
	const effectivePermissions: MeowAccPermissionsPayload = raw.nativePermissions
		? { ...derived, ...raw.nativePermissions }
		: raw.permissions
			? { ...derived, ...raw.permissions }
			: derived

	const legalAccepted = Boolean(raw.legalAccepted)
	const seatSuspended = (raw.seatStatus ?? "").trim().toLowerCase() === "suspended"
	const isOperationalAccessUnlocked = Boolean(raw.authenticated && legalAccepted && !seatSuspended)
	const workspaces = (raw.workspaces ?? []).map((ws) => normalizeWorkspace(ws, raw.orgId))

	return {
		authenticated: true,
		legalAccepted,
		isOperationalAccessUnlocked,
		endpointUrl: raw.endpointUrl || DEFAULT_MEOWACC_ENDPOINT,
		accountId: raw.accountId,
		displayName: raw.displayName,
		orgId: raw.orgId,
		orgName: raw.orgName,
		planTier: raw.planTier,
		costCenterCode: raw.costCenterCode,
		seatId: raw.seatId,
		seatHandle: raw.seatHandle,
		seatRole: raw.seatRole,
		seatStatus: raw.seatStatus,
		monthlyBudgetCapUsd: raw.monthlyBudgetCapUsd,
		currentMonthSpendUsd: raw.currentMonthSpendUsd ?? 0,
		capBreached: Boolean(raw.capBreached),
		telemetryOptIn: Boolean(raw.telemetryOptIn ?? false),
		legalConsent: raw.legalConsent,
		effectivePermissions,
		permissionsSummaryLine: formatPermissionsSummaryLine(effectivePermissions),
		workspaces,
	}
}

export class MeowAccSessionManager {
	private status: NormalizedMeowAccStatus = normalizeMeowAccSummary(null)
	private deviceFlow: ActiveDeviceFlowState | null = null
	private heartbeatTimer: ReturnType<typeof setInterval> | null = null

	public getStatus(): NormalizedMeowAccStatus {
		return this.status
	}

	public getDeviceFlow(): ActiveDeviceFlowState | null {
		return this.deviceFlow
	}

	public setDeviceFlow(flow: ActiveDeviceFlowState | null): void {
		this.deviceFlow = flow
	}

	public clearDeviceFlow(): void {
		this.deviceFlow = null
	}

	public updateFromSummary(raw?: MeowAccSummaryPayload | null): { changed: boolean; status: NormalizedMeowAccStatus } {
		const next = normalizeMeowAccSummary(raw)
		const changed = JSON.stringify(next) !== JSON.stringify(this.status)
		this.status = next
		return { changed, status: next }
	}

	public enforcementActive(): boolean {
		return this.status.authenticated && this.status.legalAccepted
	}

	public clampPostureIfEnforced(posture: ExecutionPostureSlug): ExecutionPostureSlug {
		if (!this.enforcementActive()) return posture
		return clampPosture(this.status.effectivePermissions, posture)
	}

	public nextAllowedPostureIfEnforced(current: ExecutionPostureSlug): ExecutionPostureSlug {
		if (!this.enforcementActive()) {
			const idx = POSTURE_ORDER.indexOf(current)
			return POSTURE_ORDER[(idx + 1) % POSTURE_ORDER.length]!
		}
		return nextAllowedPosture(this.status.effectivePermissions, current)
	}

	public startHeartbeat(syncFn: () => Promise<void>, intervalMs = 300_000): void {
		this.stopHeartbeat()
		if (!this.status.authenticated) return
		this.heartbeatTimer = setInterval(() => {
			if (!this.status.authenticated) {
				this.stopHeartbeat()
				return
			}
			void syncFn().catch(() => undefined)
		}, intervalMs)
		this.heartbeatTimer.unref?.()
	}

	public stopHeartbeat(): void {
		if (this.heartbeatTimer) {
			clearInterval(this.heartbeatTimer)
			this.heartbeatTimer = null
		}
	}

	public dispose(): void {
		this.stopHeartbeat()
		this.deviceFlow = null
		this.status = normalizeMeowAccSummary(null)
	}
}
