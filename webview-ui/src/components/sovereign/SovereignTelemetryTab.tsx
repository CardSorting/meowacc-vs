/** [LAYER: UI] */
import { BooleanRequest, EmptyRequest } from "@shared/proto/dietcode/common"
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, Sparkles } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface TimingBreakdown {
	queueMs?: number
	processingMs?: number
	toolExecMs?: number
	externalWaitMs?: number
	approvalWaitMs?: number
	totalElapsedMs?: number
	timeSinceMeaningfulActivityMs?: number
}

interface TelemetrySnapshot {
	workspaceName?: string
	runId?: string | null
	instructionPreview?: string
	lifecyclePhase?: string
	activityKind?: string
	timing?: TimingBreakdown
	compactTimingSummary?: string
	detailedTimingSummary?: string
	narrativeHeadline?: string
	narrativeSummary?: string
	technicalDetail?: string
	connected?: boolean
	queuedCount?: number
	observedActivityCount?: number
	completedChecksCount?: number
	failedChecksCount?: number
	requiresUserAttention?: boolean
	isUncertain?: boolean
	isLiveWork?: boolean
	isStalled?: boolean
	stallWarning?: string
}

interface SessionMetricsInfo {
	turns?: number
	tokensIn?: number
	tokensOut?: number
	cacheReads?: number
	cacheWrites?: number
	totalCostUsd?: number
	provider?: string
	model?: string
}

interface MeowAccTelemetryInfo {
	authenticated?: boolean
	displayName?: string
	orgName?: string
	planTier?: string
	seatRole?: string
	seatStatus?: string
	monthlyBudgetCapUsd?: number
	currentMonthSpendUsd?: number
	capBreached?: boolean
	telemetryOptIn?: boolean
	legalAccepted?: boolean
	permissionsSummaryLine?: string
	legalConsent?: {
		termsVersion?: string
		privacyVersion?: string
		telemetryPolicyVersion?: string
	}
	effectivePermissions?: {
		tier?: string
		tierLabel?: string
		seatLimit?: number
		maxConcurrentWorkspaces?: number
		allowedPostures?: string[]
		agentSwarmEnabled?: boolean
		specialistTeamsEnabled?: boolean
		criticalReviewEnabled?: boolean
		swarmRadarEnabled?: boolean
		studioProjectsEnabled?: boolean
		studioBotsEnabled?: boolean
		overlayEnabled?: boolean
	}
	permissions?: {
		tier?: string
		agentSwarmEnabled?: boolean
		specialistTeamsEnabled?: boolean
		criticalReviewEnabled?: boolean
		swarmRadarEnabled?: boolean
	}
}

interface TelemetrySyncInfo {
	syncedTurns?: number
	pendingTurns?: number
	lastSyncedAt?: number
	lastSyncError?: string
}

interface PersonalInsightsSummary {
	kpis?: {
		total_sessions?: number
		total_turns?: number
		total_tokens?: number
		cache_hit_rate?: number
		open_error_codes_count?: number
	}
}

interface ExecutionTelemetryResponse {
	snapshot?: TelemetrySnapshot
	telemetryOptIn?: boolean
	legalAccepted?: boolean
	sessionMetrics?: SessionMetricsInfo
	meowacc?: MeowAccTelemetryInfo | null
	telemetrySync?: TelemetrySyncInfo | null
	creditWatch?: Record<string, unknown> | null
	harnessTrends?: Record<string, unknown> | null
	personalInsights?: PersonalInsightsSummary | null
}

function fmtMs(ms: number | undefined): string {
	if (ms === undefined || !Number.isFinite(ms) || ms < 0) return "—"
	if (ms < 1000) return `${Math.round(ms)}ms`
	const s = ms / 1000
	if (s < 60) return `${s.toFixed(1)}s`
	const mins = Math.floor(s / 60)
	const rem = Math.floor(s % 60)
	return `${mins}m ${rem}s`
}

export const SovereignTelemetryTab = () => {
	const mountedRef = useMountedRef()
	const [data, setData] = useState<ExecutionTelemetryResponse>({})
	const [busy, setBusy] = useState(false)
	const [feedback, setFeedback] = useState<string | null>(null)

	const load = useCallback(async () => {
		try {
			const res = await RuntimeServiceClient.getExecutionTelemetry(EmptyRequest.create({}))
			if (!mountedRef.current) return
			setData(safeParseRuntimeJson<ExecutionTelemetryResponse>(res, {}))
		} catch {
			// ignore in isolated tests
		}
	}, [mountedRef])

	useEffect(() => {
		void load()
		const client = RuntimeServiceClient as unknown as {
			subscribeToRuntimeEvents?: (
				req: EmptyRequest,
				callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
			) => () => void
		}
		if (typeof client?.subscribeToRuntimeEvents !== "function") {
			return
		}
		return client.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => {
				if (!mountedRef.current) return
				if (ev.eventType === "telemetry.updated") {
					try {
						const payload = JSON.parse(ev.payloadJson) as {
							snapshot?: TelemetrySnapshot
							telemetryOptIn?: boolean
							legalAccepted?: boolean
						}
						setData((prev) => ({
							...prev,
							...(payload.snapshot ? { snapshot: payload.snapshot } : {}),
							...(payload.telemetryOptIn !== undefined ? { telemetryOptIn: payload.telemetryOptIn } : {}),
							...(payload.legalAccepted !== undefined ? { legalAccepted: payload.legalAccepted } : {}),
						}))
					} catch {
						// ignore
					}
				} else if (
					ev.eventType === "run.state" ||
					ev.eventType === "runtime.exited" ||
					ev.eventType === "runtime.reconnected"
				) {
					void load()
				}
			},
			onError: () => {},
		})
	}, [load, mountedRef])

	const isLiveWork = Boolean(data.snapshot?.isLiveWork)
	useEffect(() => {
		if (!isLiveWork) return
		const timer = setInterval(() => {
			if (mountedRef.current) {
				void load()
			}
		}, 1000)
		return () => clearInterval(timer)
	}, [isLiveWork, load, mountedRef])

	const handleToggleOptIn = useCallback(async () => {
		if (busy) return
		setBusy(true)
		setFeedback(null)
		try {
			const next = !Boolean(data.telemetryOptIn)
			const res = await RuntimeServiceClient.setTelemetryOptIn(BooleanRequest.create({ value: next }))
			if (!mountedRef.current) return
			const parsed = safeParseRuntimeJson<{ telemetryOptIn?: boolean }>(res, {})
			const resolvedOptIn = parsed.telemetryOptIn ?? next
			setData((prev) => ({
				...prev,
				telemetryOptIn: resolvedOptIn,
				...(resolvedOptIn ? {} : { harnessTrends: null }),
			}))
			if (resolvedOptIn) {
				void load()
			}
			setFeedback(resolvedOptIn ? "Telemetry & Harness Trends sync enabled." : "Switched to local-only telemetry.")
		} catch {
			if (mountedRef.current) setFeedback("Failed to update telemetry preference.")
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [busy, data.telemetryOptIn, mountedRef])

	const handleOpenOnboarding = useCallback(() => {
		window.dispatchEvent(new CustomEvent("meowacc:open-onboarding"))
	}, [])

	const handleSyncEntitlement = useCallback(async () => {
		if (busy) return
		setBusy(true)
		setFeedback(null)
		try {
			const res = await RuntimeServiceClient.syncMeowAccEntitlement(EmptyRequest.create({}))
			if (!mountedRef.current) return
			if (res.ok) {
				const synced = safeParseRuntimeJson<MeowAccTelemetryInfo>(res, {})
				setData((prev) => ({ ...prev, meowacc: synced }))
				setFeedback("MEOW/ACC entitlement synced.")
			} else if (res.error) {
				setFeedback(res.error)
			}
		} catch {
			if (mountedRef.current) setFeedback("Failed to sync MEOW/ACC entitlement.")
		} finally {
			if (mountedRef.current) setBusy(false)
		}
	}, [busy, mountedRef])

	const snap = data.snapshot ?? {}
	const timing = snap.timing ?? {}
	const meow = data.meowacc

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="sovereign-telemetry-tab">
			{/* Section 1: Authoritative Execution Telemetry */}
			<div className="rounded border border-border/30 p-2.5 flex flex-col gap-2">
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-1.5 font-medium">
						<Activity className="size-3.5 text-primary" />
						<span>Execution Telemetry</span>
						<span
							className="rounded bg-accent/40 px-1.5 py-0.5 text-[10px] uppercase tracking-wide"
							data-testid="telemetry-phase-badge">
							{snap.lifecyclePhase ?? "created"}
						</span>
						{snap.activityKind && (
							<span className="text-[10px] text-muted-foreground" data-testid="telemetry-activity-kind">
								({snap.activityKind})
							</span>
						)}
					</div>
					<Button
						data-testid="telemetry-refresh-btn"
						disabled={busy}
						onClick={() => void load()}
						size="sm"
						variant="ghost">
						<RefreshCw className="size-3 mr-1" />
						Refresh
					</Button>
				</div>

				<div className="flex flex-col gap-0.5">
					<div className="font-medium text-foreground" data-testid="telemetry-headline">
						{snap.narrativeHeadline ?? "Ready"}
					</div>
					<div className="text-[11px] text-muted-foreground" data-testid="telemetry-summary">
						{snap.narrativeSummary ?? "No active run."}
					</div>
					{snap.technicalDetail && (
						<div className="text-[10px] text-muted-foreground/80">{snap.technicalDetail}</div>
					)}
				</div>

				{(snap.requiresUserAttention || snap.isUncertain || snap.isStalled) && (
					<div
						className="flex items-center gap-1.5 rounded bg-amber-500/15 px-2 py-1 text-[11px] text-amber-400"
						data-testid="telemetry-attention-banner">
						<AlertTriangle className="size-3.5 shrink-0" />
						<span>
							{snap.stallWarning ??
								(snap.isUncertain ? "State uncertain — verify runtime connection." : "User attention required.")}
						</span>
					</div>
				)}

				<div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1 text-[11px]">
					<div className="rounded bg-accent/15 px-2 py-1">
						<div className="text-[10px] text-muted-foreground">Total / Elapsed</div>
						<div className="font-medium" data-testid="timing-total-ms">
							{fmtMs(timing.totalElapsedMs)}
						</div>
					</div>
					<div className="rounded bg-accent/15 px-2 py-1">
						<div className="text-[10px] text-muted-foreground">Queue Wait</div>
						<div className="font-medium" data-testid="timing-queue-ms">
							{fmtMs(timing.queueMs)}
						</div>
					</div>
					<div className="rounded bg-accent/15 px-2 py-1">
						<div className="text-[10px] text-muted-foreground">Provider Wait</div>
						<div className="font-medium" data-testid="timing-external-ms">
							{fmtMs(timing.externalWaitMs)}
						</div>
					</div>
					<div className="rounded bg-accent/15 px-2 py-1">
						<div className="text-[10px] text-muted-foreground">Tool Execution</div>
						<div className="font-medium" data-testid="timing-tool-ms">
							{fmtMs(timing.toolExecMs)}
						</div>
					</div>
					<div className="rounded bg-accent/15 px-2 py-1">
						<div className="text-[10px] text-muted-foreground">Orchestration</div>
						<div className="font-medium">{fmtMs(timing.processingMs)}</div>
					</div>
					<div className="rounded bg-accent/15 px-2 py-1">
						<div className="text-[10px] text-muted-foreground">Checks / Activities</div>
						<div className="font-medium">
							{snap.completedChecksCount ?? 0} ok · {snap.observedActivityCount ?? 0} acts
						</div>
					</div>
				</div>
			</div>

			{/* Section 1.5: Session Token & Cost Telemetry */}
			{data.sessionMetrics && (
				<div className="rounded border border-border/30 p-2.5 flex flex-col gap-1.5" data-testid="telemetry-session-metrics">
					<div className="flex items-center justify-between">
						<span className="font-medium">Session Usage & Cost</span>
						<span className="text-[10px] text-muted-foreground">
							{data.sessionMetrics.provider || "auto"}
							{data.sessionMetrics.model ? ` · ${data.sessionMetrics.model}` : ""}
						</span>
					</div>
					<div className="grid grid-cols-3 gap-1.5 text-[11px]">
						<div className="rounded bg-accent/15 px-2 py-1">
							<div className="text-[10px] text-muted-foreground">Turns</div>
							<div className="font-medium">{data.sessionMetrics.turns ?? 0}</div>
						</div>
						<div className="rounded bg-accent/15 px-2 py-1">
							<div className="text-[10px] text-muted-foreground">Tokens (In / Out)</div>
							<div className="font-medium">
								{(data.sessionMetrics.tokensIn ?? 0).toLocaleString()} /{" "}
								{(data.sessionMetrics.tokensOut ?? 0).toLocaleString()}
							</div>
						</div>
						<div className="rounded bg-accent/15 px-2 py-1">
							<div className="text-[10px] text-muted-foreground">Estimated Cost</div>
							<div className="font-medium">${(data.sessionMetrics.totalCostUsd ?? 0).toFixed(4)}</div>
						</div>
					</div>
				</div>
			)}

			{/* Section 2: Telemetry Consent & Onboarding Sync */}
			<div className="rounded border border-border/30 p-2.5 flex flex-col gap-2">
				<div className="flex items-center justify-between gap-2">
					<div>
						<div className="font-medium">Telemetry & Consent Sync</div>
						<div className="text-[11px] text-muted-foreground">
							{data.telemetryOptIn
								? "Opted in — Harness Trends & FinOps telemetry sync enabled"
								: "Local-only — Execution timing stays strictly inside this workspace"}
						</div>
					</div>
					<Button
						data-testid="telemetry-optin-toggle"
						disabled={busy}
						onClick={() => void handleToggleOptIn()}
						size="sm"
						variant={data.telemetryOptIn ? "default" : "secondary"}>
						{data.telemetryOptIn ? "Opted In" : "Local Only"}
					</Button>
				</div>
				<div className="flex items-center justify-between text-[11px] text-muted-foreground">
					<span className="inline-flex items-center gap-1">
						<CheckCircle2 className="size-3" />
						Legal Consent: {data.legalAccepted ? "Accepted" : "Not recorded"}
					</span>
					<Button data-testid="telemetry-rerun-onboarding-btn" onClick={handleOpenOnboarding} size="sm" variant="ghost">
						<Sparkles className="size-3 mr-1" />
						Run Onboarding
					</Button>
				</div>
				{feedback && (
					<div className="text-[11px] text-primary" data-testid="telemetry-feedback">
						{feedback}
					</div>
				)}
			</div>

			{/* Section 3: MEOW/ACC Open Access, Cloud Sync & Personal Insights */}
			<div className="rounded border border-border/30 p-2.5 flex flex-col gap-2" data-testid="telemetry-finops-section">
				<div className="flex items-center justify-between gap-2">
					<div>
						<span className="font-medium">MEOW/ACC Cloud Sync &amp; Open Access</span>
						<div className="text-[10px] text-muted-foreground">
							{meow?.authenticated
								? `${meow.effectivePermissions?.tierLabel ?? "Open Access"} · ${meow.orgName ?? "Workspace"}`
								: "Not signed in"}
						</div>
					</div>
					{meow?.authenticated && (
						<Button
							data-testid="telemetry-sync-entitlement-btn"
							disabled={busy}
							onClick={() => void handleSyncEntitlement()}
							size="sm"
							variant="ghost">
							<RefreshCw className="size-3 mr-1" />
							Sync Now
						</Button>
					)}
				</div>
				{meow?.authenticated && (
					<>
						<div className="grid grid-cols-2 gap-1.5 text-[11px]">
							<div className="rounded bg-accent/15 px-2 py-1">
								<div className="text-[10px] text-muted-foreground">Monthly Spend</div>
								<div className="font-medium">
									${(meow.currentMonthSpendUsd ?? 0).toFixed(2)} / ${(meow.monthlyBudgetCapUsd ?? 0).toFixed(2)}
								</div>
							</div>
							<div className="rounded bg-accent/15 px-2 py-1">
								<div className="text-[10px] text-muted-foreground">Cloud Telemetry Outbox</div>
								<div className="font-medium" data-testid="telemetry-sync-status">
									{data.telemetrySync?.syncedTurns ?? 0} synced · {data.telemetrySync?.pendingTurns ?? 0} queued
								</div>
							</div>
						</div>
						{data.telemetrySync?.lastSyncError && (
							<div className="text-[10px] text-amber-400" data-testid="telemetry-sync-error">
								Last sync retry note: {data.telemetrySync.lastSyncError}
							</div>
						)}
						{data.personalInsights?.kpis && (
							<div className="grid grid-cols-3 gap-1.5 text-[10px]" data-testid="telemetry-personal-insights">
								<div className="rounded bg-accent/10 px-2 py-1">
									30d Sessions: {data.personalInsights.kpis.total_sessions ?? 0}
								</div>
								<div className="rounded bg-accent/10 px-2 py-1">
									30d Turns: {data.personalInsights.kpis.total_turns ?? 0}
								</div>
								<div className="rounded bg-accent/10 px-2 py-1">
									Open Errors: {data.personalInsights.kpis.open_error_codes_count ?? 0}
								</div>
							</div>
						)}
						{meow.permissionsSummaryLine && (
							<div className="rounded bg-accent/10 px-2 py-1.5 text-[11px]" data-testid="telemetry-permissions-summary">
								{meow.permissionsSummaryLine}
							</div>
						)}
						{meow.effectivePermissions && (
							<div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px]" data-testid="telemetry-permissions-matrix">
								<div className="rounded bg-accent/10 px-2 py-1">
									Agent Swarm: {meow.effectivePermissions.agentSwarmEnabled ? "Enabled" : "Disabled"}
								</div>
								<div className="rounded bg-accent/10 px-2 py-1">
									Critical Review: {meow.effectivePermissions.criticalReviewEnabled ? "Enabled" : "Disabled"}
								</div>
								<div className="rounded bg-accent/10 px-2 py-1">
									Projects &amp; Bots: {meow.effectivePermissions.studioProjectsEnabled !== false ? "Enabled" : "Disabled"}
								</div>
							</div>
						)}
						{meow.legalConsent?.termsVersion && (
							<div className="text-[10px] text-muted-foreground" data-testid="telemetry-legal-versions">
								Consent Versions: Terms {meow.legalConsent.termsVersion} · Privacy{" "}
								{meow.legalConsent.privacyVersion ?? meow.legalConsent.termsVersion} · Telemetry{" "}
								{meow.legalConsent.telemetryPolicyVersion ?? meow.legalConsent.termsVersion}
							</div>
						)}
					</>
				)}
				{data.creditWatch && (
					<pre
						className="m-0 rounded bg-accent/10 p-2 text-[10px] overflow-x-auto"
						data-testid="telemetry-creditwatch-json">
						{JSON.stringify(data.creditWatch, null, 2)}
					</pre>
				)}
				{data.harnessTrends && (
					<pre
						className="m-0 rounded bg-accent/10 p-2 text-[10px] overflow-x-auto"
						data-testid="telemetry-trends-json">
						{JSON.stringify(data.harnessTrends, null, 2)}
					</pre>
				)}
			</div>
		</div>
	)
}
