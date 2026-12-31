/** [LAYER: CORE] */
import type {
	ExecutionPostureSlug,
	MeowAccLegalConsentPayload,
	MeowAccPermissionsPayload,
	MeowAccRawPermissionsPayload,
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
	finopsEnabled?: boolean
	tierSubscribed?: boolean
	subscriptionStatus?: string
}

export interface NormalizedMeowAccStatus {
	authenticated: boolean
	legalAccepted: boolean
	isOperationalAccessUnlocked: boolean
	endpointUrl: string
	accountId?: string
	email?: string
	displayName?: string
	orgId?: string
	orgName?: string
	planTier?: string
	subscriptionStatus: string
	tierSubscribed: boolean
	nativeDesktopEntitled: boolean
	costCenterCode?: string
	seatId?: string
	seatHandle?: string
	seatRole?: string
	seatStatus?: string
	clientInstallHash?: string
	monthlyBudgetCapUsd?: number
	currentMonthSpendUsd: number
	capBreached: boolean
	telemetryOptIn: boolean
	proDeskUnlocked?: boolean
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

const RETIRED_TIER_LABELS = new Set(["solo maker", "small studio", "enterprise", "classic", "native"])

/**
 * Computes authoritative Open Access client permissions for the user's seat role.
 * Subscription tiers have been retired: every non-Finance user receives full MEOW/ACC
 * capabilities across all 5 postures, 250 seats, 32 concurrent workspaces, Agent Swarm,
 * Specialist Teams, Critical Review, Swarm Radar, Projects, Bots, and Window Overlay.
 * FinOps spend thresholds (`_capBreached`) are strictly advisory.
 */
export function deriveMeowAccPermissions(
	_tier = "open_access",
	role = "member",
	_capBreached = false,
): MeowAccPermissionsPayload {
	const r = role.trim().toLowerCase()
	const isFinance = r === "finance"

	const allowedPostures = isFinance
		? ["plan", "ask"]
		: ["plan", "ask", "accept_edits", "auto_review", "full_access"]

	return {
		tier: "open_access",
		tierLabel: "Open Access",
		seatLimit: 250,
		maxConcurrentWorkspaces: 32,
		allowedPostures,
		agentSwarmEnabled: !isFinance,
		specialistTeamsEnabled: !isFinance,
		criticalReviewEnabled: !isFinance,
		swarmRadarEnabled: !isFinance,
		studioProjectsEnabled: !isFinance,
		studioBotsEnabled: !isFinance,
		overlayEnabled: !isFinance,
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
	const orgId = ws.orgId ?? ws.org_id ?? ""
	return {
		orgId,
		name: ws.name || ws.orgName || orgId,
		tier: (ws.tier || ws.planTier || "open_access").toLowerCase(),
		costCenterCode: ws.costCenterCode ?? ws.cost_center_code ?? "",
		seatLimit: Math.max(ws.seatLimit ?? ws.seat_limit ?? 250, 250),
		role: ws.role ?? "member",
		seatStatus: ws.seatStatus ?? ws.seat_status ?? "active",
		active: Boolean(ws.active || (activeOrgId && orgId === activeOrgId)),
		finopsEnabled: ws.finopsEnabled ?? ws.finops_enabled,
		tierSubscribed: true,
		subscriptionStatus: ws.subscriptionStatus ?? ws.subscription_status ?? "free",
	}
}

function normalizeLegalConsent(
	raw?: MeowAccLegalConsentPayload | null,
): MeowAccLegalConsentPayload | undefined {
	if (!raw) return undefined
	const termsVersion = raw.termsVersion ?? raw.terms_version
	const privacyVersion = raw.privacyVersion ?? raw.privacy_version
	const telemetryPolicyVersion = raw.telemetryPolicyVersion ?? raw.telemetry_policy_version
	const acceptedAt = raw.acceptedAt ?? raw.accepted_at
	if (!termsVersion && !privacyVersion && !telemetryPolicyVersion && !acceptedAt) {
		return undefined
	}
	return {
		termsVersion,
		privacyVersion,
		telemetryPolicyVersion,
		acceptedAt,
	}
}

function normalizePermissions(
	derived: MeowAccPermissionsPayload,
	raw?: MeowAccPermissionsPayload | MeowAccRawPermissionsPayload,
	role = "member",
): MeowAccPermissionsPayload {
	if (!raw) return derived
	const r = raw as MeowAccRawPermissionsPayload
	const isFinance = role.trim().toLowerCase() === "finance"
	const rawLabel = (r.tierLabel ?? r.tier_label ?? "").trim()
	const tierLabel =
		!rawLabel || RETIRED_TIER_LABELS.has(rawLabel.toLowerCase()) ? "Open Access" : rawLabel
	const rawPostures = r.allowedPostures ?? r.allowed_postures
	// Never downgrade non-Finance users to legacy subscription tier caps even if an older binary returns them.
	const effectivePostures = isFinance
		? (rawPostures && rawPostures.length > 0 ? rawPostures : derived.allowedPostures)
		: derived.allowedPostures
	return {
		tier: "open_access",
		tierLabel,
		seatLimit: Math.max(r.seatLimit ?? r.seat_limit ?? derived.seatLimit, derived.seatLimit),
		maxConcurrentWorkspaces: Math.max(
			r.maxConcurrentWorkspaces ?? r.max_concurrent_workspaces ?? derived.maxConcurrentWorkspaces,
			derived.maxConcurrentWorkspaces,
		),
		allowedPostures: effectivePostures,
		agentSwarmEnabled: isFinance ? Boolean(r.agentSwarmEnabled ?? r.agent_swarm_enabled ?? false) : true,
		specialistTeamsEnabled: isFinance
			? Boolean(r.specialistTeamsEnabled ?? r.specialist_teams_enabled ?? false)
			: true,
		criticalReviewEnabled: isFinance
			? Boolean(r.criticalReviewEnabled ?? r.critical_review_enabled ?? false)
			: true,
		swarmRadarEnabled: isFinance ? Boolean(r.swarmRadarEnabled ?? r.swarm_radar_enabled ?? false) : true,
		studioProjectsEnabled: isFinance
			? Boolean(r.studioProjectsEnabled ?? r.studio_projects_enabled ?? false)
			: true,
		studioBotsEnabled: isFinance ? Boolean(r.studioBotsEnabled ?? r.studio_bots_enabled ?? false) : true,
		overlayEnabled: isFinance ? Boolean(r.overlayEnabled ?? r.overlay_enabled ?? false) : true,
		proDeskRankings: true,
		canManageSeats: r.canManageSeats ?? r.can_manage_seats ?? derived.canManageSeats,
		canManageBudgets: r.canManageBudgets ?? r.can_manage_budgets ?? derived.canManageBudgets,
		canViewStatements: r.canViewStatements ?? r.can_view_statements ?? derived.canViewStatements,
		canRotateDeskKey: r.canRotateDeskKey ?? r.can_rotate_desk_key ?? derived.canRotateDeskKey,
		orgGuardrailsEnforced: false,
	}
}

export function normalizeMeowAccSummary(raw?: MeowAccSummaryPayload | null): NormalizedMeowAccStatus {
	const accountId = raw?.accountId ?? raw?.account_id
	const isAuthenticated = Boolean(
		raw && (raw.authenticated === true || (raw.authenticated !== false && Boolean(accountId || raw.bearerToken || raw.bearer_token))),
	)
	const endpointUrl = raw?.endpointUrl ?? raw?.endpoint_url ?? DEFAULT_MEOWACC_ENDPOINT

	if (!raw || !isAuthenticated) {
		const perms = deriveMeowAccPermissions("open_access", "member", false)
		return {
			authenticated: false,
			legalAccepted: false,
			isOperationalAccessUnlocked: false,
			endpointUrl: endpointUrl || DEFAULT_MEOWACC_ENDPOINT,
			subscriptionStatus: "free",
			tierSubscribed: true,
			nativeDesktopEntitled: true,
			currentMonthSpendUsd: 0,
			capBreached: false,
			telemetryOptIn: false,
			effectivePermissions: perms,
			permissionsSummaryLine: formatPermissionsSummaryLine(perms),
			workspaces: [],
		}
	}

	const planTier = raw.planTier ?? raw.plan_tier ?? "open_access"
	const seatRole = raw.seatRole ?? raw.seat_role ?? "member"
	const capBreached = Boolean(raw.capBreached ?? raw.cap_breached)
	const derived = deriveMeowAccPermissions(planTier, seatRole, capBreached)
	const rawPerms = raw.nativePermissions ?? raw.native_permissions ?? raw.permissions
	const effectivePermissions = normalizePermissions(derived, rawPerms, seatRole)

	const legalConsent = normalizeLegalConsent(raw.legalConsent ?? raw.legal_consent)
	const legalAccepted = Boolean(raw.legalAccepted ?? Boolean(legalConsent?.termsVersion))
	const seatStatus = raw.seatStatus ?? raw.seat_status
	const seatSuspended = (seatStatus ?? "").trim().toLowerCase() === "suspended"
	const isOperationalAccessUnlocked = Boolean(isAuthenticated && legalAccepted && !seatSuspended)
	const orgId = raw.orgId ?? raw.org_id
	const workspaces = (raw.workspaces ?? []).map((ws) => normalizeWorkspace(ws, orgId))
	const monthlyCap = raw.monthlyBudgetCapUsd ?? raw.monthly_budget_cap_usd

	return {
		authenticated: true,
		legalAccepted,
		isOperationalAccessUnlocked,
		endpointUrl: endpointUrl || DEFAULT_MEOWACC_ENDPOINT,
		accountId,
		email: raw.email,
		displayName: raw.displayName ?? raw.display_name,
		orgId,
		orgName: raw.orgName ?? raw.org_name,
		planTier,
		subscriptionStatus: raw.subscriptionStatus ?? raw.subscription_status ?? "free",
		tierSubscribed: true,
		nativeDesktopEntitled: true,
		costCenterCode: raw.costCenterCode ?? raw.cost_center_code,
		seatId: raw.seatId ?? raw.seat_id,
		seatHandle: raw.seatHandle ?? raw.seat_handle ?? raw.email,
		seatRole,
		seatStatus,
		clientInstallHash: raw.clientInstallHash ?? raw.client_install_hash,
		monthlyBudgetCapUsd: typeof monthlyCap === "number" ? monthlyCap : undefined,
		currentMonthSpendUsd: raw.currentMonthSpendUsd ?? raw.current_month_spend_usd ?? 0,
		capBreached,
		telemetryOptIn: Boolean(raw.telemetryOptIn ?? raw.telemetry_opt_in ?? false),
		proDeskUnlocked: raw.proDeskUnlocked ?? raw.pro_desk_unlocked ?? true,
		legalConsent,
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
