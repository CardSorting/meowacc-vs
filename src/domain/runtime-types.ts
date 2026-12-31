/** [LAYER: DOMAIN] */
export type ExecutionPostureSlug = "ask" | "accept_edits" | "plan" | "auto_review" | "full_access"

export interface RuntimeReadyEvent {
	v: number
	type: "ready"
	runtime: string
	version: string
	timestamp: number
}

export interface RuntimeHelloResponse {
	protocol: number
	runtime: string
	workspace: string
	session: string
	path: string
	capabilities?: string[]
	limits?: {
		queuedInstructions?: number
		instructionLength?: number
	}
}

interface RuntimeResponseError {
	code: number | string
	message: string
	lane?: string
	retryAfterMs?: number
	details?: unknown
}

export interface RuntimeResponseEnvelope<T = unknown> {
	v: number
	kind?: "response"
	type?: "result" | "error" | "shutdown"
	id: string
	result?: T
	error?: RuntimeResponseError
}

export interface RuntimePushEvent<T = unknown> {
	v?: number
	kind?: "event"
	workspace?: string
	session?: string
	runtime?: string
	seq?: number
	type?: string
	event?: string
	run?: string
	url?: string
	payload?: T
}

interface RuntimeActivityMetadata {
	scope?: string
	source?: string
	itemType?: string
	operation?: string
	files?: string[]
	linesAdded?: number
	linesRemoved?: number
	exitCode?: number
	command?: string
}

export interface RuntimeActivityPayload {
	activityId: string
	sequence?: number
	startedSequence?: number
	phase: string
	status: string
	message: string
	detail?: string
	timestamp: number
	elapsedMs?: number
	metadata?: RuntimeActivityMetadata
	preview?: {
		kind: string
		text: string
		limited?: boolean
	}
}

export interface RuntimeApprovalPayload {
	id?: string
	approvalId?: string
	operation?: string
	tool: string
	command?: string
	args?: string
	scope?: string
	reason?: string
	choices?: string[]
	decision?: string
}

interface RuntimeReceiptUsage {
	inputTokens?: number
	outputTokens?: number
	cacheReadTokens?: number
	cacheWriteTokens?: number
	costUsd?: number
	model?: string
	provider?: string
}

export const ZERO_KEY_LOCAL_PROVIDERS = ["ollama", "lmstudio", "vllm", "sglang", "apple-playground"] as const

interface RuntimeRunTimingPayload {
	submittedAtMs?: number
	dispatchedAtMs?: number
	finishedAtMs?: number
	queueMs?: number
	processingMs?: number
	toolExecMs?: number
	externalWaitMs?: number
	approvalWaitMs?: number
	totalElapsedMs?: number
	lastMeaningfulActivityAtMs?: number
}

export interface RuntimeRunPayload {
	id: string
	requestId?: string
	text?: string
	session?: string
	conversation?: string
	posture?: string
	state: "queued" | "running" | "awaiting_approval" | "completed" | "failed" | "cancelled" | string
	revision?: number
	createdAt?: number
	submittedAt?: number
	dispatchedAt?: number
	startedAt?: number
	finishedAt?: number | null
	queueMs?: number
	lastMeaningfulActivityAt?: number
	activityCount?: number
	checkpointBefore?: string
	checkpointAfter?: string
	response?: string
	error?: string
	approval?: RuntimeApprovalPayload
	activities?: RuntimeActivityPayload[]
	timing?: RuntimeRunTimingPayload
	receipt?: {
		model?: string
		provider?: string
		usage?: RuntimeReceiptUsage
		tokensIn?: number
		tokensOut?: number
		cacheReads?: number
		cacheWrites?: number
		costUsd?: number
		orchestration?: {
			orchestrationMs?: number
			toolExecMs?: number
			llmWaitMs?: number
			approvalWaitMs?: number
		}
	}
}

interface RuntimeModelCatalogItem {
	id: string
	label?: string
	detail?: string
	name?: string
	contextWindow?: number
	maxTokens?: number
	supportsImages?: boolean
	supportsReasoning?: boolean
	inputPrice?: number
	outputPrice?: number
}

export interface RuntimeModelCatalog {
	provider: string
	model: string
	revision?: number
	reasoningEffort?: string
	reasoningOptions?: string[]
	providers?: Array<{
		id: string
		label?: string
		name?: string
		detail?: string
		defaultModel?: string
		models?: Array<string | RuntimeModelCatalogItem>
	}>
	recent?: Array<{
		provider: string
		model: string
		reasoningEffort?: string
	}>
}

export interface RuntimeSnapshotPayload {
	runtime: string
	workspace: string
	session: string
	conversation?: string
	posture?: ExecutionPostureSlug | string
	seq?: number
	runs?: RuntimeRunPayload[]
	modelSelection?: {
		provider: string
		model: string
		revision?: number
		reasoningEffort?: string
		reasoningOptions?: string[]
	}
	active?: string | null
}

export interface RuntimeCheckpointItem {
	id: string
	label: string
	moment?: string
	createdAt?: number
	files?: number
	commit?: string
	flagged?: boolean
}

export interface RuntimeCheckpointPreview {
	token?: string
	changes?: Array<{ path: string; kind?: string }>
	diff?: string
	total?: number
	scope?: string
}

export interface MeowAccWorkspaceOption {
	orgId?: string
	org_id?: string
	name?: string
	orgName?: string
	tier?: string
	planTier?: string
	costCenterCode?: string
	cost_center_code?: string
	seatLimit?: number
	seat_limit?: number
	role?: string
	seatStatus?: string
	seat_status?: string
	active?: boolean
	finopsEnabled?: boolean
	finops_enabled?: boolean
	tierSubscribed?: boolean
	tier_subscribed?: boolean
	subscriptionStatus?: string
	subscription_status?: string
}

export interface MeowAccPermissionsPayload {
	tier: string
	tierLabel: string
	seatLimit: number
	maxConcurrentWorkspaces: number
	allowedPostures: string[]
	agentSwarmEnabled: boolean
	specialistTeamsEnabled: boolean
	criticalReviewEnabled: boolean
	swarmRadarEnabled: boolean
	studioProjectsEnabled: boolean
	studioBotsEnabled: boolean
	overlayEnabled: boolean
	proDeskRankings: boolean
	canManageSeats: boolean
	canManageBudgets: boolean
	canViewStatements: boolean
	canRotateDeskKey: boolean
	orgGuardrailsEnforced: boolean
}

export interface MeowAccRawPermissionsPayload {
	tier?: string
	tierLabel?: string
	tier_label?: string
	seatLimit?: number
	seat_limit?: number
	maxConcurrentWorkspaces?: number
	max_concurrent_workspaces?: number
	allowedPostures?: string[]
	allowed_postures?: string[]
	agentSwarmEnabled?: boolean
	agent_swarm_enabled?: boolean
	specialistTeamsEnabled?: boolean
	specialist_teams_enabled?: boolean
	criticalReviewEnabled?: boolean
	critical_review_enabled?: boolean
	swarmRadarEnabled?: boolean
	swarm_radar_enabled?: boolean
	studioProjectsEnabled?: boolean
	studio_projects_enabled?: boolean
	studioBotsEnabled?: boolean
	studio_bots_enabled?: boolean
	overlayEnabled?: boolean
	overlay_enabled?: boolean
	proDeskRankings?: boolean
	pro_desk_rankings?: boolean
	canManageSeats?: boolean
	can_manage_seats?: boolean
	canManageBudgets?: boolean
	can_manage_budgets?: boolean
	canViewStatements?: boolean
	can_view_statements?: boolean
	canRotateDeskKey?: boolean
	can_rotate_desk_key?: boolean
	orgGuardrailsEnforced?: boolean
	org_guardrails_enforced?: boolean
}

export interface MeowAccTelemetrySyncStats {
	syncedTurns: number
	pendingTurns: number
	lastSyncedAt?: number
	lastSyncError?: string
}

export interface MeowAccLegalConsentPayload {
	termsVersion?: string
	terms_version?: string
	privacyVersion?: string
	privacy_version?: string
	telemetryPolicyVersion?: string
	telemetry_policy_version?: string
	acceptedAt?: string | number
	accepted_at?: string | number
}

export interface MeowAccSummaryPayload {
	authenticated?: boolean
	legalAccepted?: boolean
	endpointUrl?: string
	endpoint_url?: string
	bearerToken?: string
	bearer_token?: string
	tokenId?: string
	token_id?: string
	accountId?: string
	account_id?: string
	email?: string
	displayName?: string
	display_name?: string
	orgId?: string
	org_id?: string
	orgName?: string
	org_name?: string
	planTier?: string
	plan_tier?: string
	subscriptionStatus?: string
	subscription_status?: string
	tierSubscribed?: boolean
	tier_subscribed?: boolean
	nativeDesktopEntitled?: boolean
	native_desktop_entitled?: boolean
	costCenterCode?: string
	cost_center_code?: string
	seatId?: string
	seat_id?: string
	seatHandle?: string
	seat_handle?: string
	seatRole?: string
	seat_role?: string
	seatStatus?: string
	seat_status?: string
	clientInstallHash?: string
	client_install_hash?: string
	monthlyBudgetCapUsd?: number | null
	monthly_budget_cap_usd?: number | null
	currentMonthSpendUsd?: number
	current_month_spend_usd?: number
	capBreached?: boolean
	cap_breached?: boolean
	telemetryOptIn?: boolean
	telemetry_opt_in?: boolean
	proDeskUnlocked?: boolean
	pro_desk_unlocked?: boolean
	workspaces?: MeowAccWorkspaceOption[]
	nativePermissions?: MeowAccPermissionsPayload | MeowAccRawPermissionsPayload
	native_permissions?: MeowAccRawPermissionsPayload
	permissions?: MeowAccPermissionsPayload | MeowAccRawPermissionsPayload
	legalConsent?: MeowAccLegalConsentPayload | null
	legal_consent?: MeowAccLegalConsentPayload | null
}

export interface MeowAccDeviceStartPayload {
	endpointUrl?: string
	deviceCode?: string
	device_code?: string
	userCode?: string
	user_code?: string
	verificationUri?: string
	verification_uri?: string
	expiresInSecs?: number
	expires_in_secs?: number
	intervalSecs?: number
	interval_secs?: number
	authProvider?: string
	auth_provider?: string
}

export interface MeowAccDevicePollPayload {
	status?: "pending" | "approved" | "expired" | "denied" | string
	summary?: MeowAccSummaryPayload
	binding?: MeowAccSummaryPayload
	authenticated?: boolean
}



export interface SpiderFinding {
	file?: string
	line?: number
	column?: number
	severity?: string
	rule?: string
	code?: string
	message?: string
}

export interface SpiderCheckReport {
	version?: number
	id?: string
	outcome?: string
	summary?: string
	nextAction?: string
	findings?: SpiderFinding[]
	files?: unknown[]
	scopedPaths?: string[]
}

export interface RuntimeRequestOptions {
	signal?: AbortSignal
	timeoutMs?: number
}

export interface RuntimeClientInfo {
	binaryPath: string
	workspacePath: string
	version?: string
	sessionId?: string
	workspaceId?: string
	capabilities: string[]
}

export interface RuntimeHealthSnapshot {
	running: boolean
	binaryPath: string
	workspacePath: string
	version?: string
	startedAtMs?: number
	uptimeMs: number
	crashCount: number
	restartEpoch: number
	lastExitCode?: number | null
	lastExitSignal?: string | null
	lastError?: string
	circuitOpenUntilMs?: number
	stderrTail: string[]
	capabilities: string[]
}

export interface IHeav3nsRuntimeClient {
	start(): Promise<RuntimeHelloResponse>
	isRunning(): boolean
	request<T = unknown>(method: string, params?: Record<string, unknown>, options?: RuntimeRequestOptions): Promise<T>
	onEvent(listener: (event: RuntimePushEvent) => void): () => void
	getInfo(): RuntimeClientInfo
	getHealth(): RuntimeHealthSnapshot
	resetCircuitBreaker?(): void
	dispose(): Promise<void>
}
