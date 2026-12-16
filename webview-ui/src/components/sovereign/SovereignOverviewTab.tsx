/** [LAYER: UI] */
import { BooleanRequest, EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import {
	CodexAccountMutationRequest,
	JoyCommandRequest,
	QueuedTaskEditRequest,
	RawJsonRequest,
	RawRpcRequest,
} from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface HealthData {
	running?: boolean
	version?: string
	uptimeMs?: number
	crashCount?: number
	restartEpoch?: number
}

interface ProfileItem {
	id: string
	label?: string
	active?: boolean
}

interface ReceiptItem {
	turnId?: string
	id?: string
	status?: string
	outcome?: string
	posture?: string
	model?: string
}

interface CodexAccountItem {
	id: string
	label?: string
	email?: string
	active?: boolean
}

interface QueuedRunItem {
	id: string
	text?: string
	state?: string
}

export const SovereignOverviewTab = () => {
	const mountedRef = useMountedRef()
	const [health, setHealth] = useState<HealthData>({})
	const [profiles, setProfiles] = useState<ProfileItem[]>([])
	const [activeProfileId, setActiveProfileId] = useState<string | undefined>(undefined)
	const [receipts, setReceipts] = useState<ReceiptItem[]>([])
	const [soulStatus, setSoulStatus] = useState<string>("unknown")
	const [hygieneSummary, setHygieneSummary] = useState<string>("unknown")
	const [codexAccounts, setCodexAccounts] = useState<CodexAccountItem[]>([])
	const [autoSwitch, setAutoSwitch] = useState<boolean>(false)
	const [queuedRuns, setQueuedRuns] = useState<QueuedRunItem[]>([])
	const [queueDrafts, setQueueDrafts] = useState<Record<string, string>>({})
	const [inspectOutput, setInspectOutput] = useState<string | null>(null)
	const [actionMsg, setActionMsg] = useState<string | null>(null)

	const load = useCallback(async () => {
		const [hRes, pRes, rRes, hyRes, sRes, cRes, histRes] = await Promise.allSettled([
			RuntimeServiceClient.getRuntimeHealth(EmptyRequest.create({})),
			RuntimeServiceClient.listProfiles(EmptyRequest.create({})),
			RuntimeServiceClient.listReceipts(EmptyRequest.create({})),
			RuntimeServiceClient.getHygieneStatus(EmptyRequest.create({})),
			RuntimeServiceClient.getSoulStatus(EmptyRequest.create({})),
			RuntimeServiceClient.listCodexAccounts(EmptyRequest.create({})),
			RuntimeServiceClient.invokeRawRpc(RawRpcRequest.create({ method: "history.list", paramsJson: "{}" })),
		])
		if (!mountedRef.current) return

		if (hRes.status === "fulfilled") {
			setHealth(safeParseRuntimeJson<HealthData>(hRes.value, {}))
		}
		if (pRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ profiles?: ProfileItem[]; activeProfile?: string | { id?: string } }>(
				pRes.value,
				{},
			)
			setProfiles(Array.isArray(data.profiles) ? data.profiles : [])
			const ap =
				typeof data.activeProfile === "string"
					? data.activeProfile
					: data.activeProfile && typeof data.activeProfile === "object"
						? data.activeProfile.id
						: undefined
			setActiveProfileId(ap)
		}
		if (rRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ receipts?: ReceiptItem[] }>(rRes.value, {})
			setReceipts(Array.isArray(data.receipts) ? data.receipts.slice(0, 8) : [])
		}
		if (hyRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ status?: string; summary?: string }>(hyRes.value, {})
			setHygieneSummary(data.summary ?? data.status ?? "ok")
		}
		if (sRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ status?: string; label?: string }>(sRes.value, {})
			setSoulStatus(data.label ?? data.status ?? "active")
		}
		if (cRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ accounts?: CodexAccountItem[]; autoSwitch?: boolean }>(cRes.value, {})
			setCodexAccounts(Array.isArray(data.accounts) ? data.accounts : [])
			setAutoSwitch(Boolean(data.autoSwitch))
		}
		if (histRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ runs?: QueuedRunItem[] }>(histRes.value, {})
			const queued = (Array.isArray(data.runs) ? data.runs : []).filter((r) => r.state === "queued")
			setQueuedRuns(queued)
			setQueueDrafts(Object.fromEntries(queued.map((q) => [q.id, q.text ?? ""])))
		}
	}, [mountedRef])

	useEffect(() => {
		void load()
	}, [load])

	const handleSelectProfile = async (id: string) => {
		await RuntimeServiceClient.setProfile(StringRequest.create({ value: id }))
		if (mountedRef.current) {
			setActionMsg(`Profile switched to ${id}`)
			await load()
		}
	}

	const handleInspect = async (
		fn: (req: EmptyRequest) => Promise<{ ok: boolean; json: string; error?: string }>,
	) => {
		const res = await fn(EmptyRequest.create({}))
		if (!mountedRef.current) return
		if (res.ok && res.json) {
			try {
				setInspectOutput(JSON.stringify(JSON.parse(res.json), null, 2))
			} catch {
				setInspectOutput(res.json)
			}
		} else {
			setInspectOutput(res.error || "Inspection failed")
		}
	}

	const handleHygiene = async (sweep: boolean) => {
		const res = await RuntimeServiceClient.runHygieneSweep(BooleanRequest.create({ value: sweep }))
		setActionMsg(res.ok ? (sweep ? "Hygiene sweep completed" : "Hygiene audit completed") : res.error || "Failed")
		await load()
	}

	const handleConfigureHygiene = async (autoSweep: boolean) => {
		const res = await RuntimeServiceClient.configureHygiene(
			RawJsonRequest.create({ paramsJson: JSON.stringify({ autoSweep }) }),
		)
		if (mountedRef.current) {
			setActionMsg(res.ok ? `Auto-hygiene ${autoSweep ? "enabled" : "disabled"}` : res.error || "Configure failed")
			await load()
		}
	}

	const handleCiGate = async () => {
		const res = await RuntimeServiceClient.runCiGate(EmptyRequest.create({}))
		setActionMsg(res.ok ? "JOY CI Gate completed" : res.error || "CI Gate failed")
	}

	const handleCodexAction = async (action: string, account?: string) => {
		const res = await RuntimeServiceClient.mutateCodexAccount(
			CodexAccountMutationRequest.create({ action, ...(account ? { account } : {}) }),
		)
		if (mountedRef.current) {
			setActionMsg(res.ok ? `Codex action '${action}' completed` : res.error || `Codex '${action}' failed`)
			await load()
		}
	}

	const handleSwitchCodex = async (accountId: string) => {
		await RuntimeServiceClient.mutateCodexAccount(
			CodexAccountMutationRequest.create({ action: "switch", account: accountId }),
		)
		setActionMsg(`Switched Codex account to ${accountId}`)
		await load()
	}

	const handleToggleAutoSwitch = async () => {
		const next = !autoSwitch
		await RuntimeServiceClient.mutateCodexAccount(
			CodexAccountMutationRequest.create({ action: "setAuto", enabled: next }),
		)
		if (!mountedRef.current) return
		setAutoSwitch(next)
		setActionMsg(`Codex auto-switch ${next ? "enabled" : "disabled"}`)
	}

	const handleSaveQueued = async (taskId: string) => {
		const text = (queueDrafts[taskId] ?? "").trim()
		if (!text) return
		await RuntimeServiceClient.editQueuedTask(QueuedTaskEditRequest.create({ taskId, text }))
		if (mountedRef.current) {
			setActionMsg(`Updated queued task ${taskId}`)
			await load()
		}
	}

	const handleRemoveQueued = async (taskId: string) => {
		await RuntimeServiceClient.removeQueuedTask(StringRequest.create({ value: taskId }))
		if (mountedRef.current) {
			setActionMsg(`Removed queued task ${taskId}`)
			await load()
		}
	}

	const handleCancelAllQueued = async () => {
		await RuntimeServiceClient.cancelAllTasks(EmptyRequest.create({}))
		if (mountedRef.current) {
			setActionMsg("Cancelled all active and queued tasks")
			await load()
		}
	}

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-overview-tab">
			{actionMsg && (
				<div className="rounded bg-accent/20 px-2 py-1 text-[11px] text-foreground" data-testid="studio-overview-msg">
					{actionMsg}
				</div>
			)}

			<section className="rounded border border-border/40 p-2.5">
				<div className="font-medium text-foreground mb-1.5">Runtime Telemetry</div>
				<div className="grid grid-cols-2 gap-1 text-[11px] text-muted-foreground">
					<span>Status: {health.running ? "Connected" : "Offline"}</span>
					<span>Version: {health.version ?? "unknown"}</span>
					<span>Crashes: {health.crashCount ?? 0}</span>
					<span>Restarts: {health.restartEpoch ?? 0}</span>
					<span>Soul: {soulStatus}</span>
					<span>Hygiene: {hygieneSummary}</span>
				</div>
			</section>

			<section className="rounded border border-border/40 p-2.5">
				<div className="font-medium text-foreground mb-1.5">Agent Profiles</div>
				<div className="flex flex-wrap gap-1.5">
					{profiles.length === 0 ? (
						<span className="text-[11px] text-muted-foreground">No profiles reported.</span>
					) : (
						profiles.map((p) => {
							const isActive = Boolean(p.active || (activeProfileId && p.id === activeProfileId))
							return (
								<button
									className={`rounded px-2 py-1 text-[11px] border cursor-pointer ${
										isActive
											? "bg-primary text-primary-foreground border-primary"
											: "bg-transparent text-foreground border-border/50 hover:bg-accent/20"
									}`}
									data-testid={`profile-btn-${p.id}`}
									key={p.id}
									onClick={() => void handleSelectProfile(p.id)}
									type="button">
									{p.label ?? p.id}
								</button>
							)
						})
					)}
				</div>
			</section>

			<section className="rounded border border-border/40 p-2.5">
				<div className="font-medium text-foreground mb-1.5">Context, Prompt & Skills Inspection</div>
				<div className="flex flex-wrap gap-1.5">
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="inspect-context-btn"
						onClick={() => void handleInspect((r) => RuntimeServiceClient.inspectContext(r))}
						type="button">
						Inspect Context
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="inspect-prompt-btn"
						onClick={() => void handleInspect((r) => RuntimeServiceClient.inspectPrompt(r))}
						type="button">
						Inspect Prompt
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						onClick={() => void handleInspect((r) => RuntimeServiceClient.previewRequest(r))}
						type="button">
						Preview Request
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="skills-dag-btn"
						onClick={() => void handleInspect((r) => RuntimeServiceClient.listSkillsDag(r))}
						type="button">
						Skills DAG
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						onClick={() => void handleInspect((r) => RuntimeServiceClient.lintSkills(r))}
						type="button">
						Lint Skills
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="context-history-btn"
						onClick={() => void handleInspect((r) => RuntimeServiceClient.getContextHistory(r))}
						type="button">
						Context History
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="state-inspect-btn"
						onClick={() => void handleInspect((r) => RuntimeServiceClient.inspectRuntimeState(r))}
						type="button">
						State Integrity
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="flight-test-btn"
						onClick={() => void handleInspect((r) => RuntimeServiceClient.runFlightTest(r))}
						type="button">
						Flight Test
					</button>
				</div>
				{inspectOutput && (
					<pre
						className="mt-2 max-h-40 overflow-auto rounded border border-border/40 bg-background/60 p-2 text-[10px] font-mono whitespace-pre-wrap"
						data-testid="studio-inspect-output">
						{inspectOutput}
					</pre>
				)}
			</section>

			<section className="rounded border border-border/40 p-2.5">
				<div className="font-medium text-foreground mb-1.5">Hygiene & CI Gate</div>
				<div className="flex flex-wrap gap-1.5">
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						onClick={() => void handleHygiene(false)}
						type="button">
						Audit Hygiene
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						onClick={() => void handleHygiene(true)}
						type="button">
						Sweep Hygiene
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="hygiene-autosweep-btn"
						onClick={() => void handleConfigureHygiene(true)}
						type="button">
						Enable Auto-Sweep
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						onClick={() => void handleCiGate()}
						type="button">
						Run CI Gate
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="overview-trust-btn"
						onClick={() =>
							void handleInspect(() =>
								RuntimeServiceClient.runJoyCommand(
									JoyCommandRequest.create({
										command: "joy.trust",
										paramsJson: JSON.stringify({ action: "report" }),
									}),
								),
							)
						}
						type="button">
						Trust Scan
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="overview-docs-btn"
						onClick={() =>
							void handleInspect(() =>
								RuntimeServiceClient.runJoyCommand(
									JoyCommandRequest.create({ command: "joy.docsCheck", paramsJson: "{}" }),
								),
							)
						}
						type="button">
						Docs Check
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="overview-doctor-btn"
						onClick={() =>
							void handleInspect(() =>
								RuntimeServiceClient.runJoyCommand(
									JoyCommandRequest.create({ command: "joy.doctor", paramsJson: "{}" }),
								),
							)
						}
						type="button">
						JOY Doctor
					</button>
				</div>
			</section>

			<section className="rounded border border-border/40 p-2.5">
				<div className="flex items-center justify-between mb-1.5">
					<span className="font-medium text-foreground">Codex Accounts</span>
					<div className="flex items-center gap-1">
						<button
							className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
							data-testid="codex-signin-btn"
							onClick={() => void handleCodexAction("signIn")}
							type="button">
							Sign In
						</button>
						<button
							className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
							onClick={() => void handleToggleAutoSwitch()}
							type="button">
							Auto-Switch: {autoSwitch ? "On" : "Off"}
						</button>
					</div>
				</div>
				{codexAccounts.length === 0 ? (
					<div className="text-[11px] text-muted-foreground">No Codex accounts linked.</div>
				) : (
					<div className="flex flex-col gap-1">
						{codexAccounts.map((acc) => (
							<div className="flex items-center justify-between gap-2 text-[11px]" key={acc.id}>
								<span className="truncate">
									{acc.label ?? acc.email ?? acc.id} {acc.active ? "(Active)" : ""}
								</span>
								<div className="flex items-center gap-1 shrink-0">
									{!acc.active && (
										<button
											className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
											data-testid={`codex-switch-${acc.id}`}
											onClick={() => void handleSwitchCodex(acc.id)}
											type="button">
											Switch
										</button>
									)}
									<button
										className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
										data-testid={`codex-clearlimit-${acc.id}`}
										onClick={() => void handleCodexAction("clearLimit", acc.id)}
										type="button">
										Clear Limit
									</button>
								</div>
							</div>
						))}
					</div>
				)}
			</section>

			{queuedRuns.length > 0 && (
				<section className="rounded border border-border/40 p-2.5" data-testid="queued-instructions-section">
					<div className="flex items-center justify-between mb-1.5">
						<span className="font-medium text-foreground">Queued Instructions ({queuedRuns.length})</span>
						<button
							className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
							data-testid="queue-cancel-all-btn"
							onClick={() => void handleCancelAllQueued()}
							type="button">
							Cancel All
						</button>
					</div>
					<div className="flex flex-col gap-1.5">
						{queuedRuns.map((q) => (
							<div className="flex items-center gap-1" key={q.id}>
								<input
									className="flex-1 rounded border border-border/50 bg-background px-1.5 py-0.5 text-[11px]"
									data-testid={`queue-input-${q.id}`}
									onChange={(e) => setQueueDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
									value={queueDrafts[q.id] ?? ""}
								/>
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									data-testid={`queue-save-${q.id}`}
									onClick={() => void handleSaveQueued(q.id)}
									type="button">
									Save
								</button>
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									data-testid={`queue-remove-${q.id}`}
									onClick={() => void handleRemoveQueued(q.id)}
									type="button">
									Remove
								</button>
							</div>
						))}
					</div>
				</section>
			)}

			<section className="rounded border border-border/40 p-2.5">
				<div className="font-medium text-foreground mb-1.5">Recent Turn Receipts</div>
				{receipts.length === 0 ? (
					<div className="text-[11px] text-muted-foreground">No turn receipts recorded yet.</div>
				) : (
					<div className="flex flex-col gap-1">
						{receipts.map((r, i) => (
							<div className="flex items-center justify-between text-[11px] text-muted-foreground" key={r.turnId ?? r.id ?? i}>
								<span className="truncate">{r.turnId ?? r.id ?? `turn-${i + 1}`}</span>
								<span>
									{r.outcome ?? r.status ?? "ok"} · {r.posture ?? "accept_edits"}
								</span>
							</div>
						))}
					</div>
				)}
			</section>
		</div>
	)
}
