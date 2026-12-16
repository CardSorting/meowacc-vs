/** [LAYER: UI] */
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { useCallback, useEffect, useMemo, useState } from "react"
import { StreamingDiffCard } from "@/components/chat/StreamingDiffCard"
import { FileServiceClient, RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

type WalkthroughFilterKind = "all" | "actions" | "drafts" | "agent" | "issues"

interface WalkthroughActivityItem {
	activityId: string
	sequence: number
	startedSequence?: number
	phase: string
	status: string
	message: string
	detail?: string
	scope?: "turn" | "activity"
	tool?: string
	files?: string[]
	elapsedMs?: number
	linesAdded?: number
	linesRemoved?: number
	kind?: "action" | "draft" | "agent" | "check"
	stage?: string
	displayTitle?: string
	previewTitle?: string
	isActive?: boolean
	isIssue?: boolean
	preview?: {
		kind: "draft" | "code" | "diff" | "command" | "output" | "message"
		text: string
		limited?: boolean
	}
}

interface WalkthroughRunItem {
	id: string
	text?: string
	state: string
	revision?: number
	activitySequence?: number
	activityCount?: number
	activities?: WalkthroughActivityItem[]
	progressSummary?: string
	isLive?: boolean
}

interface WalkthroughStatePayload {
	lastSeq?: number
	preferredRunId?: string
	runs?: WalkthroughRunItem[]
}

const FILTERS: Array<{ id: WalkthroughFilterKind; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "actions", label: "Actions" },
	{ id: "drafts", label: "Drafts" },
	{ id: "agent", label: "Agent" },
	{ id: "issues", label: "Issues" },
]

function matchesFilter(item: WalkthroughActivityItem, filter: WalkthroughFilterKind): boolean {
	if (item.scope === "turn" && item.preview?.kind !== "diff") {
		return false
	}
	const kind = item.kind ?? (item.preview?.kind === "draft" ? "draft" : "action")
	const isIssue = item.isIssue ?? ["failed", "denied", "cancelled"].includes(item.status)
	switch (filter) {
		case "all":
			return true
		case "actions":
			return kind === "action" || kind === "check"
		case "drafts":
			return kind === "draft"
		case "agent":
			return kind === "agent"
		case "issues":
			return isIssue
	}
}

export const SovereignWalkthroughTab = () => {
	const mountedRef = useMountedRef()
	const [runs, setRuns] = useState<WalkthroughRunItem[]>([])
	const [preferredRunId, setPreferredRunId] = useState<string | undefined>(undefined)
	const [pinnedRunId, setPinnedRunId] = useState<string | undefined>(undefined)
	const [lastSeq, setLastSeq] = useState(0)
	const [filter, setFilter] = useState<WalkthroughFilterKind>("all")
	const [search, setSearch] = useState("")
	const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())

	const applySnapshotRuns = useCallback((incomingRuns: WalkthroughRunItem[], seq?: number, prefId?: string) => {
		setRuns(incomingRuns)
		if (typeof seq === "number" && seq > 0) setLastSeq(seq)
		if (prefId) setPreferredRunId(prefId)
	}, [])

	const loadInitial = useCallback(async () => {
		const res = await RuntimeServiceClient.getRuntimeSnapshot(EmptyRequest.create({}))
		if (!mountedRef.current) return
		const snap = safeParseRuntimeJson<{ seq?: number; active?: string; runs?: WalkthroughRunItem[] }>(res, {})
		if (Array.isArray(snap.runs)) {
			applySnapshotRuns(snap.runs, snap.seq, snap.active ?? snap.runs[snap.runs.length - 1]?.id)
		}
	}, [applySnapshotRuns, mountedRef])

	useEffect(() => {
		void loadInitial()
		const client = RuntimeServiceClient as unknown as {
			subscribeToRuntimeEvents?: (
				req: EmptyRequest,
				callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
			) => () => void
		}
		if (typeof client?.subscribeToRuntimeEvents !== "function") return
		return client.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => {
				if (!mountedRef.current || ev.eventType !== "walkthrough.updated") return
				try {
					const parsed = JSON.parse(ev.payloadJson) as { state?: WalkthroughStatePayload }
					if (parsed.state && Array.isArray(parsed.state.runs)) {
						applySnapshotRuns(parsed.state.runs, parsed.state.lastSeq, parsed.state.preferredRunId)
					}
				} catch {
					// ignore malformed walkthrough payload
				}
			},
			onError: () => {},
		})
	}, [applySnapshotRuns, loadInitial, mountedRef])

	const selectedRun = useMemo(() => {
		if (pinnedRunId) {
			const pinned = runs.find((r) => r.id === pinnedRunId)
			if (pinned) return pinned
		}
		if (preferredRunId) {
			const pref = runs.find((r) => r.id === preferredRunId)
			if (pref) return pref
		}
		return runs[runs.length - 1]
	}, [pinnedRunId, preferredRunId, runs])

	const allActivities = useMemo(() => selectedRun?.activities ?? [], [selectedRun])
	const runIsLive = Boolean(
		selectedRun &&
			(selectedRun.isLive || ["running", "cancelling", "awaiting_approval"].includes(selectedRun.state)),
	)

	// Auto-expand live previews and issues deterministically (matching WalkthroughView.swift)
	useEffect(() => {
		if (allActivities.length === 0) return
		setExpandedIds((prev) => {
			let changed = false
			const next = new Set(prev)
			for (const act of allActivities) {
				const isIssue = act.isIssue ?? ["failed", "denied", "cancelled"].includes(act.status)
				const isActive = act.isActive ?? ["started", "in_progress"].includes(act.status)
				if ((isIssue || (runIsLive && isActive && act.preview)) && !next.has(act.activityId)) {
					next.add(act.activityId)
					changed = true
				}
			}
			return changed ? next : prev
		})
	}, [allActivities, runIsLive])

	const visibleActivities = useMemo(() => {
		const q = search.trim().toLowerCase()
		return allActivities.filter((act) => {
			if (!matchesFilter(act, filter)) return false
			if (!q) return true
			const hay = [
				act.displayTitle ?? act.message,
				act.detail ?? "",
				act.tool ?? "",
				act.preview?.text ?? "",
				...(act.files ?? []),
			]
				.join(" ")
				.toLowerCase()
			return hay.includes(q)
		})
	}, [allActivities, filter, search])

	const activeStage = useMemo(() => {
		if (!selectedRun) return "Ready when you are"
		if (selectedRun.state === "completed") return "Response ready"
		if (selectedRun.state === "failed") return "Instruction failed"
		if (selectedRun.state === "awaiting_approval") return "Your review is needed"
		if (selectedRun.state === "cancelled") return "Stopped"
		const latest = [...allActivities].sort((a, b) => a.sequence - b.sequence).pop()
		return latest?.stage ?? "Working"
	}, [allActivities, selectedRun])

	const toggleExpanded = (id: string) => {
		setExpandedIds((prev) => {
			const next = new Set(prev)
			if (next.has(id)) next.delete(id)
			else next.add(id)
			return next
		})
	}

	const openFile = (filePath: string) => {
		FileServiceClient.openFileRelativePath(StringRequest.create({ value: filePath })).catch(() => undefined)
	}

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-walkthrough-tab">
			<section className="rounded border border-border/40 p-2.5 flex flex-col gap-1.5">
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-1.5 min-w-0">
						{runIsLive && (
							<span className="inline-block size-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
						)}
						<span className="font-medium text-foreground truncate" data-testid="walkthrough-stage-title">
							{activeStage}
						</span>
					</div>
					<span className="font-mono text-[10px] text-muted-foreground shrink-0" data-testid="walkthrough-seq-badge">
						seq #{lastSeq}
					</span>
				</div>
				{selectedRun?.progressSummary && (
					<div className="text-[11px] text-muted-foreground" data-testid="walkthrough-progress-summary">
						{selectedRun.progressSummary}
					</div>
				)}
				{runs.length > 1 && (
					<select
						className="rounded border border-border/50 bg-background px-1.5 py-0.5 text-[11px]"
						data-testid="walkthrough-run-select"
						onChange={(e) => setPinnedRunId(e.target.value || undefined)}
						value={selectedRun?.id ?? ""}>
						{runs.map((r) => (
							<option key={r.id} value={r.id}>
								{r.id} ({r.state}) {r.text ? `· ${r.text.slice(0, 32)}` : ""}
							</option>
						))}
					</select>
				)}
			</section>

			<div className="flex flex-col gap-1.5">
				<div className="flex items-center gap-1.5">
					<input
						className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="walkthrough-search-input"
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Filter recorded activity..."
						value={search}
					/>
					{(search || filter !== "all") && (
						<button
							className="rounded border border-border/50 px-1.5 py-1 text-[10px] hover:bg-accent/20 cursor-pointer"
							data-testid="walkthrough-clear-filters-btn"
							onClick={() => {
								setSearch("")
								setFilter("all")
							}}
							type="button">
							Clear
						</button>
					)}
				</div>
				<div className="flex flex-wrap gap-1">
					{FILTERS.map((f) => (
						<button
							className={`rounded px-2 py-0.5 text-[10px] border cursor-pointer ${
								filter === f.id
									? "bg-primary text-primary-foreground border-primary"
									: "bg-transparent text-muted-foreground border-border/50 hover:text-foreground"
							}`}
							data-testid={`walkthrough-filter-${f.id}`}
							key={f.id}
							onClick={() => setFilter(f.id)}
							type="button">
							{f.label}
						</button>
					))}
				</div>
			</div>

			{visibleActivities.length === 0 ? (
				<div className="text-[11px] text-muted-foreground" data-testid="walkthrough-empty">
					{allActivities.length === 0
						? "No deterministic activity recorded yet. Send an instruction to follow live streaming steps here."
						: "No matching activities. Clear filters to view all recorded work."}
				</div>
			) : (
				<div className="flex flex-col gap-1.5" data-testid="walkthrough-activity-list">
					{visibleActivities.map((act) => {
						const isExpanded = expandedIds.has(act.activityId)
						const isIssue = act.isIssue ?? ["failed", "denied", "cancelled"].includes(act.status)
						const isActive = act.isActive ?? ["started", "in_progress"].includes(act.status)
						const previewKind = act.preview?.kind
						const showStreamingCard =
							Boolean(act.preview?.text) &&
							(previewKind === "diff" ||
								previewKind === "code" ||
								previewKind === "draft" ||
								previewKind === "output" ||
								previewKind === "command")

						return (
							<div
								className={`rounded border p-2 flex flex-col gap-1.5 ${
									isIssue ? "border-amber-500/50 bg-amber-500/5" : "border-border/40 bg-background/40"
								}`}
								data-testid={`walkthrough-item-${act.activityId}`}
								key={act.activityId}>
								<button
									className="flex items-center justify-between gap-2 bg-transparent border-0 p-0 text-left cursor-pointer"
									onClick={() => toggleExpanded(act.activityId)}
									type="button">
									<div className="min-w-0">
										<div className="font-medium text-foreground truncate">
											{isExpanded ? "▾ " : "▸ "}
											{act.displayTitle ?? act.message}
										</div>
										<div className="text-[10px] text-muted-foreground">
											#{act.sequence} · {act.status}
											{typeof act.elapsedMs === "number" && act.elapsedMs > 0
												? ` · ${(act.elapsedMs / 1000).toFixed(1)}s`
												: ""}
											{act.previewTitle ? ` · ${act.previewTitle}` : ""}
										</div>
									</div>
								</button>

								{isExpanded && (
									<div className="flex flex-col gap-1.5 pl-2">
										{act.detail && (
											<div className="text-[11px] text-muted-foreground whitespace-pre-wrap">{act.detail}</div>
										)}
										{showStreamingCard && act.preview && (
											<StreamingDiffCard
												diffText={act.preview.text}
												filePath={act.files?.[0]}
												isDraftStream={act.scope === "turn" || previewKind === "draft"}
												isLive={runIsLive && isActive}
												limited={Boolean(act.preview.limited)}
												linesAdded={act.linesAdded}
												linesRemoved={act.linesRemoved}
												previewKind={
													previewKind === "diff" ||
													previewKind === "code" ||
													previewKind === "draft" ||
													previewKind === "output" ||
													previewKind === "command"
														? previewKind
														: "code"
												}
												rowId={`wt-${selectedRun?.id ?? "run"}-${act.activityId}`}
											/>
										)}
										{Array.isArray(act.files) && act.files.length > 0 && (
											<div className="flex flex-wrap gap-1">
												{act.files.map((filePath) => (
													<button
														className="rounded border border-border/50 bg-background px-1.5 py-0.5 text-[10px] font-mono text-foreground hover:bg-accent/20 cursor-pointer"
														key={filePath}
														onClick={() => openFile(filePath)}
														type="button">
														{filePath}
													</button>
												))}
											</div>
										)}
									</div>
								)}
							</div>
						)
					})}
				</div>
			)}
		</div>
	)
}
