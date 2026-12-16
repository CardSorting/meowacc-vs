/** [LAYER: CORE] */
import type { RuntimeActivityPayload, RuntimeRunPayload, RuntimeSnapshotPayload } from "@domain/runtime-types"

export type WalkthroughActivityKind = "action" | "draft" | "agent" | "check"

export interface NormalizedWalkthroughPreview {
	kind: "draft" | "code" | "diff" | "command" | "output" | "message"
	text: string
	limited: boolean
}

export interface NormalizedWalkthroughActivity {
	activityId: string
	sequence: number
	startedSequence: number
	phase: string
	status: string
	message: string
	detail: string
	scope: "turn" | "activity"
	source: string
	tool: string
	operation: string
	files: string[]
	elapsedMs?: number
	exitCode?: number
	attempt?: number
	timestamp: number
	outputBytes?: number
	outputLines?: number
	outputIdleMs?: number
	completedSteps?: number
	totalSteps?: number
	linesAdded?: number
	linesRemoved?: number
	preview?: NormalizedWalkthroughPreview
	kind: WalkthroughActivityKind
	stage: string
	displayTitle: string
	previewTitle: string
	isActive: boolean
	isIssue: boolean
}

export interface ProjectedWalkthroughRun {
	id: string
	conversation?: string
	text?: string
	state: string
	revision: number
	createdAt?: number
	startedAt?: number
	finishedAt?: number | null
	checkpointBefore?: string
	checkpointAfter?: string
	response?: string
	error?: string
	activitySequence: number
	activityCount: number
	activities: NormalizedWalkthroughActivity[]
	progressSummary: string
	isLive: boolean
}

export interface WalkthroughProjectionDelta {
	mode: "full" | "delta"
	added: NormalizedWalkthroughActivity[]
	changed: NormalizedWalkthroughActivity[]
	removed: string[]
}

export interface WalkthroughProjectionState {
	lastSeq: number
	conversation?: string
	preferredRunId?: string
	runs: ProjectedWalkthroughRun[]
}

export const WALKTHROUGH_ACTIVITY_LIMIT = 120
export const WALKTHROUGH_BYTE_LIMIT = 256 * 1024
export const WALKTHROUGH_TERMINAL_STATES = new Set([
	"completed",
	"failed",
	"cancelled",
	"interrupted",
	"timed_out",
])

const VALID_PREVIEW_KINDS = new Set(["draft", "code", "diff", "command", "output", "message"])
const LIVE_RUN_STATES = new Set(["running", "cancelling", "awaiting_approval"])

export function boundUtf8Text(text: string, maxBytes: number): string {
	const encodedLen = Buffer.byteLength(text, "utf8")
	if (encodedLen <= maxBytes) {
		return text
	}
	if (maxBytes <= 3) {
		return ""
	}
	const budget = maxBytes - 3
	let out = ""
	let used = 0
	for (const ch of text) {
		const len = Buffer.byteLength(ch, "utf8")
		if (used + len > budget) {
			break
		}
		out += ch
		used += len
	}
	return `${out}…`
}

export function isSafeRelativePath(p: string): boolean {
	if (!p || Buffer.byteLength(p, "utf8") > 2048 || p.startsWith("/") || p.includes("://") || p.includes("\\")) {
		return false
	}
	const segments = p.split("/")
	if (segments.some((s) => s === "" || s === "..")) {
		return false
	}
	// Reject ASCII control characters
	for (let i = 0; i < p.length; i++) {
		const code = p.charCodeAt(i)
		if (code < 0x20 || code === 0x7f) {
			return false
		}
	}
	return true
}

function classifyActivityKind(
	id: string,
	tool: string,
	previewKind?: string,
): WalkthroughActivityKind {
	if (tool === "assistant_message" || (previewKind === "message" && tool !== "use_skill")) {
		return "agent"
	}
	if (previewKind === "draft" || id.includes(":draft:")) {
		return "draft"
	}
	if (tool === "workspace_check" || tool === "workspace_verification") {
		return "check"
	}
	return "action"
}

function deriveStage(phase: string, tool: string, operation: string, previewKind?: string): string {
	switch (phase) {
		case "connecting":
			return "Waiting on provider"
		case "thinking":
			return "Thinking"
		case "planning":
			return previewKind === "draft" ? "Drafting an action" : "Planning"
		case "inspecting":
			return "Inspecting workspace"
		case "writing":
			return tool === "workspace_repair" ? "Fixing issues" : "Updating workspace"
		case "verifying":
			return tool === "workspace_check" ? "Checking your changes" : "Checking results"
		case "responding":
			return previewKind === "diff" ? "Streaming code diff" : "Preparing response"
		case "completed":
			return "Finishing"
		case "failed":
			return "Reporting a problem"
		case "cancelled":
			return "Stopping"
		default:
			if (operation === "command" || tool === "run_command" || tool === "env_execute_command") {
				return "Running a command"
			}
			if (operation === "read" || tool === "view_file" || tool === "read_file" || tool === "list_dir") {
				return "Reading workspace"
			}
			if (operation === "search" || tool === "grep_search" || tool === "find_files_by_pattern" || tool === "find_files") {
				return "Searching workspace"
			}
			return "Working"
	}
}

function deriveDisplayTitle(tool: string, kind: WalkthroughActivityKind, isActive: boolean, message: string): string {
	if (tool === "env_execute_command" && message === "Use env_execute_command") {
		return "Run command"
	}
	if (kind === "draft" && !isActive) {
		return message
			.replace("Drafting code", "Code draft")
			.replace("Drafting command", "Command draft")
			.replace("Drafting tool request", "Tool request draft")
	}
	return message
}

function derivePreviewTitle(
	tool: string,
	isActive: boolean,
	preview?: NormalizedWalkthroughPreview,
	linesAdded?: number,
	linesRemoved?: number,
): string {
	if (!preview) return ""
	let label: string
	if (preview.kind === "draft") {
		label = "Provider draft · Execution recorded separately"
	} else if (preview.kind === "diff") {
		label =
			linesAdded !== undefined && linesRemoved !== undefined
				? `Live diff (+${linesAdded} / -${linesRemoved})`
				: "Live diff"
	} else if (tool === "use_skill") {
		label = "Skill load result"
	} else if (preview.kind === "code") {
		label = "Code sent to tool"
	} else if (preview.kind === "command") {
		label = "Command"
	} else if (preview.kind === "output") {
		label = isActive ? "Command · Latest output" : "Command and captured output"
	} else {
		label = "Agent update"
	}
	return preview.limited ? `${label} · Excerpt` : label
}

export function normalizeWalkthroughActivity(
	raw: RuntimeActivityPayload | Record<string, unknown>,
): NormalizedWalkthroughActivity | null {
	const rec = raw as RuntimeActivityPayload & {
		metadata?: RuntimeActivityPayload["metadata"] & {
			exitCode?: number
			attempt?: number
			outputBytes?: number
			outputLines?: number
			outputIdleMs?: number
			completedSteps?: number
			totalSteps?: number
		}
	}
	const id = typeof rec.activityId === "string" ? rec.activityId : ""
	const sequence = typeof rec.sequence === "number" && Number.isFinite(rec.sequence) ? Math.trunc(rec.sequence) : 0
	if (!id || Buffer.byteLength(id, "utf8") > 320 || sequence <= 0) {
		return null
	}
	const phase = boundUtf8Text(typeof rec.phase === "string" ? rec.phase : "working", 80)
	const status = boundUtf8Text(typeof rec.status === "string" ? rec.status : "in_progress", 80)
	const message = boundUtf8Text(typeof rec.message === "string" ? rec.message : "", 1000)
	const detail = boundUtf8Text(typeof rec.detail === "string" ? rec.detail : "", 2000)
	const startedSequence =
		typeof rec.startedSequence === "number" && rec.startedSequence > 0 ? Math.trunc(rec.startedSequence) : sequence

	const meta = rec.metadata ?? {}
	const scope: "turn" | "activity" = meta.scope === "turn" ? "turn" : "activity"
	const source = boundUtf8Text(typeof meta.source === "string" ? meta.source : "", 40)
	const tool = boundUtf8Text(typeof meta.itemType === "string" ? meta.itemType : "", 80)
	const operation = boundUtf8Text(typeof meta.operation === "string" ? meta.operation : "", 80)
	const files = Array.isArray(meta.files)
		? meta.files.filter((f): f is string => typeof f === "string" && isSafeRelativePath(f)).slice(0, 3)
		: []

	const nonNegInt = (v: unknown): number | undefined =>
		typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : undefined
	const posInt = (v: unknown): number | undefined =>
		typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.trunc(v) : undefined

	let preview: NormalizedWalkthroughPreview | undefined
	if (
		rec.preview &&
		typeof rec.preview.kind === "string" &&
		VALID_PREVIEW_KINDS.has(rec.preview.kind) &&
		typeof rec.preview.text === "string"
	) {
		const maxPreviewBytes = rec.preview.kind === "diff" ? 4096 : 1200
		const textBytes = Buffer.byteLength(rec.preview.text, "utf8")
		const bounded = textBytes <= maxPreviewBytes ? rec.preview.text : boundUtf8Text(rec.preview.text, maxPreviewBytes)
		preview = {
			kind: rec.preview.kind as NormalizedWalkthroughPreview["kind"],
			text: bounded,
			limited: Boolean(rec.preview.limited) || textBytes > maxPreviewBytes,
		}
	}

	const isActive = status === "started" || status === "in_progress"
	const isIssue = status === "failed" || status === "denied" || status === "cancelled"
	const kind = classifyActivityKind(id, tool, preview?.kind)
	const linesAdded = nonNegInt(meta.linesAdded)
	const linesRemoved = nonNegInt(meta.linesRemoved)

	return {
		activityId: id,
		sequence,
		startedSequence,
		phase,
		status,
		message,
		detail,
		scope,
		source,
		tool,
		operation,
		files,
		elapsedMs: nonNegInt(rec.elapsedMs),
		exitCode: typeof meta.exitCode === "number" && Number.isFinite(meta.exitCode) ? Math.trunc(meta.exitCode) : undefined,
		attempt: posInt(meta.attempt),
		timestamp: typeof rec.timestamp === "number" && Number.isFinite(rec.timestamp) && rec.timestamp >= 0 ? rec.timestamp : 0,
		outputBytes: nonNegInt(meta.outputBytes),
		outputLines: nonNegInt(meta.outputLines),
		outputIdleMs: nonNegInt(meta.outputIdleMs),
		completedSteps: nonNegInt(meta.completedSteps),
		totalSteps: nonNegInt(meta.totalSteps),
		linesAdded,
		linesRemoved,
		preview,
		kind,
		stage: deriveStage(phase, tool, operation, preview?.kind),
		displayTitle: deriveDisplayTitle(tool, kind, isActive, message),
		previewTitle: derivePreviewTitle(tool, isActive, preview, linesAdded, linesRemoved),
		isActive,
		isIssue,
	}
}

export function computeWalkthroughProgressSummary(
	activities: NormalizedWalkthroughActivity[],
	live: boolean,
): string {
	if (live) {
		for (let i = activities.length - 1; i >= 0; i--) {
			const a = activities[i]!
			if (
				a.scope === "turn" &&
				a.totalSteps !== undefined &&
				a.totalSteps > 0 &&
				a.completedSteps !== undefined &&
				a.completedSteps <= a.totalSteps
			) {
				return `Current batch · ${a.completedSteps} of ${a.totalSteps} actions finished`
			}
		}
	}
	const actions = activities.filter((a) => a.scope !== "turn" && (a.kind === "action" || a.kind === "check"))
	if (actions.length === 0) return ""
	let running = 0
	let completed = 0
	let issues = 0
	for (const a of actions) {
		if (a.isActive) running++
		else if (a.status === "completed") completed++
		if (a.isIssue) issues++
	}
	const parts: string[] = []
	if (running > 0) parts.push(`${running} ${live ? "running" : "without a recorded finish"}`)
	if (completed > 0) parts.push(`${completed} completed`)
	if (issues > 0) parts.push(`${issues} ${issues === 1 ? "issue" : "issues"}`)
	return parts.join(" · ")
}

export function retainBoundedActivities(
	activities: NormalizedWalkthroughActivity[],
	limit = WALKTHROUGH_ACTIVITY_LIMIT,
	byteLimit = WALKTHROUGH_BYTE_LIMIT,
): NormalizedWalkthroughActivity[] {
	const ordered = [...activities].sort((a, b) =>
		a.startedSequence === b.startedSequence ? a.sequence - b.sequence : a.startedSequence - b.startedSequence,
	)
	const tail = ordered.slice(-limit)
	const kept: NormalizedWalkthroughActivity[] = []
	let bytes = 2
	for (let i = tail.length - 1; i >= 0; i--) {
		const item = tail[i]!
		const cost = Buffer.byteLength(JSON.stringify(item), "utf8") + (kept.length === 0 ? 0 : 1)
		if (bytes + cost > byteLimit) {
			break
		}
		kept.push(item)
		bytes += cost
	}
	return kept.reverse()
}

export function computeActivityPreviewDelta(
	current: NormalizedWalkthroughActivity[],
	previousMap: Map<string, NormalizedWalkthroughActivity>,
	full = false,
): WalkthroughProjectionDelta {
	if (full) {
		previousMap.clear()
		for (const item of current) {
			previousMap.set(item.activityId, item)
		}
		return { mode: "full", added: [...current], changed: [], removed: [] }
	}
	const added: NormalizedWalkthroughActivity[] = []
	const changed: NormalizedWalkthroughActivity[] = []
	const removed: string[] = []
	const currentIds = new Set<string>()
	for (const item of current) {
		currentIds.add(item.activityId)
		const prev = previousMap.get(item.activityId)
		if (!prev) {
			added.push(item)
		} else if (prev.sequence !== item.sequence || prev.status !== item.status || prev.detail !== item.detail) {
			changed.push(item)
		}
	}
	for (const key of previousMap.keys()) {
		if (!currentIds.has(key)) {
			removed.push(key)
		}
	}
	previousMap.clear()
	for (const item of current) {
		previousMap.set(item.activityId, item)
	}
	return { mode: "delta", added, changed, removed }
}

function projectRawRun(run: RuntimeRunPayload): ProjectedWalkthroughRun {
	const deduped = new Map<string, NormalizedWalkthroughActivity>()
	let maxSeq = run.activityCount ?? 0
	for (const raw of run.activities ?? []) {
		const norm = normalizeWalkthroughActivity(raw)
		if (!norm) continue
		const existing = deduped.get(norm.activityId)
		if (!existing || existing.sequence < norm.sequence) {
			deduped.set(norm.activityId, {
				...norm,
				startedSequence: existing ? existing.startedSequence : norm.startedSequence,
			})
		}
		if (norm.sequence > maxSeq) maxSeq = norm.sequence
	}
	const activities = retainBoundedActivities(Array.from(deduped.values()))
	const isLive = LIVE_RUN_STATES.has(run.state)
	return {
		id: run.id,
		conversation: run.conversation,
		text: run.text,
		state: run.state,
		revision: typeof run.revision === "number" ? run.revision : 0,
		createdAt: run.createdAt,
		startedAt: run.startedAt,
		finishedAt: run.finishedAt,
		checkpointBefore: run.checkpointBefore,
		checkpointAfter: run.checkpointAfter,
		response: run.response,
		error: run.error,
		activitySequence: Math.max(0, ...activities.map((a) => a.sequence)),
		activityCount: Math.max(run.activityCount ?? 0, activities.length),
		activities,
		progressSummary: computeWalkthroughProgressSummary(activities, isLive),
		isLive,
	}
}

export function mergeProjectedRun(
	previous: ProjectedWalkthroughRun,
	incomingRaw: RuntimeRunPayload,
): ProjectedWalkthroughRun {
	const incomingRev = typeof incomingRaw.revision === "number" ? incomingRaw.revision : 0
	if (incomingRev < previous.revision) {
		return previous
	}
	const incoming = projectRawRun(incomingRaw)
	const entries = new Map<string, NormalizedWalkthroughActivity>()
	for (const item of [...previous.activities, ...incoming.activities]) {
		const existing = entries.get(item.activityId)
		if (!existing || existing.sequence < item.sequence) {
			entries.set(item.activityId, {
				...item,
				startedSequence: existing ? existing.startedSequence : item.startedSequence,
			})
		}
	}
	const activities = retainBoundedActivities(Array.from(entries.values()))
	const maxSeq = Math.max(
		previous.activitySequence,
		incoming.activitySequence,
		...activities.map((a) => a.sequence),
	)
	const state = WALKTHROUGH_TERMINAL_STATES.has(previous.state) && !WALKTHROUGH_TERMINAL_STATES.has(incoming.state)
		? previous.state
		: incoming.state
	const isLive = LIVE_RUN_STATES.has(state)
	return {
		...incoming,
		state,
		revision: Math.max(previous.revision, incoming.revision),
		activities,
		activitySequence: maxSeq,
		activityCount: Math.max(previous.activityCount, incoming.activityCount, entries.size),
		progressSummary: computeWalkthroughProgressSummary(activities, isLive),
		isLive,
	}
}

export function applyActivitiesToProjectedRun(
	run: ProjectedWalkthroughRun,
	rawActivities: RuntimeActivityPayload[],
): { changed: boolean; run: ProjectedWalkthroughRun; accepted: NormalizedWalkthroughActivity[] } {
	if (WALKTHROUGH_TERMINAL_STATES.has(run.state)) {
		return { changed: false, run, accepted: [] }
	}
	let clock = Math.max(run.activitySequence, ...run.activities.map((a) => a.sequence), 0)
	let count = Math.max(0, run.activityCount, run.activities.length)
	const entries = new Map<string, NormalizedWalkthroughActivity>()
	for (const item of run.activities) {
		const prev = entries.get(item.activityId)
		if (!prev || prev.sequence < item.sequence) {
			entries.set(item.activityId, item)
		}
	}
	let syntheticSeq = clock
	const normalizedInputs = rawActivities.map((raw) => {
		if (typeof raw.sequence === "number" && Number.isFinite(raw.sequence)) {
			return raw
		}
		syntheticSeq += 1
		return { ...raw, sequence: syntheticSeq }
	})
	const parsed = normalizedInputs
		.map(normalizeWalkthroughActivity)
		.filter((x): x is NormalizedWalkthroughActivity => x !== null)
		.sort((a, b) => a.sequence - b.sequence)

	const accepted: NormalizedWalkthroughActivity[] = []
	for (const item of parsed) {
		if (item.sequence <= clock) {
			continue
		}
		const prev = entries.get(item.activityId)
		const merged: NormalizedWalkthroughActivity = prev
			? { ...item, startedSequence: prev.startedSequence }
			: item
		if (!prev) {
			count += 1
		}
		entries.set(merged.activityId, merged)
		clock = merged.sequence
		accepted.push(merged)
	}
	if (accepted.length === 0) {
		return { changed: false, run, accepted: [] }
	}
	const activities = retainBoundedActivities(Array.from(entries.values()))
	const isLive = LIVE_RUN_STATES.has(run.state)
	return {
		changed: true,
		accepted,
		run: {
			...run,
			activities,
			activitySequence: clock,
			activityCount: count,
			progressSummary: computeWalkthroughProgressSummary(activities, isLive),
			isLive,
		},
	}
}

export type SequenceGateResult = "accept" | "drop_stale" | "gap_resync"

/**
 * Deterministic event sequence gate + WalkthroughProjection state store.
 * Drops duplicate/out-of-order frames, flags sequence gaps for snapshot recovery,
 * freezes terminal runs, and maintains bounded deterministic activity projections.
 */
export class WalkthroughProjectionStore {
	private lastSeq = 0
	private conversation?: string
	private runs: ProjectedWalkthroughRun[] = []
	private readonly previousActivitiesByRun = new Map<string, Map<string, NormalizedWalkthroughActivity>>()

	public gateEventSeq(seq?: number): SequenceGateResult {
		if (typeof seq !== "number" || !Number.isFinite(seq) || seq <= 0) {
			return "accept"
		}
		const normalized = Math.trunc(seq)
		if (normalized <= this.lastSeq) {
			return "drop_stale"
		}
		if (this.lastSeq > 0 && normalized > this.lastSeq + 1) {
			this.lastSeq = normalized
			return "gap_resync"
		}
		this.lastSeq = normalized
		return "accept"
	}

	public applySnapshot(snapshot: RuntimeSnapshotPayload): boolean {
		const snapSeq = typeof snapshot.seq === "number" && Number.isFinite(snapshot.seq) ? Math.trunc(snapshot.seq) : 0
		if (snapSeq > 0 && snapSeq < this.lastSeq) {
			return false
		}
		if (snapSeq > this.lastSeq) {
			this.lastSeq = snapSeq
		}
		if (snapshot.conversation) {
			this.conversation = snapshot.conversation
		}
		const prevById = new Map(this.runs.map((r) => [r.id, r]))
		const incomingRuns = Array.isArray(snapshot.runs) ? snapshot.runs : []
		const nextRuns: ProjectedWalkthroughRun[] = []
		for (const raw of incomingRuns) {
			if (!raw?.id) continue
			const prev = prevById.get(raw.id)
			nextRuns.push(prev ? mergeProjectedRun(prev, raw) : projectRawRun(raw))
		}
		if (nextRuns.length > 0) {
			this.runs = this.trimRuns(nextRuns)
		}
		return true
	}

	public applyRun(run: RuntimeRunPayload): ProjectedWalkthroughRun {
		const idx = this.runs.findIndex((r) => r.id === run.id)
		let projected: ProjectedWalkthroughRun
		if (idx !== -1) {
			projected = mergeProjectedRun(this.runs[idx]!, run)
			this.runs[idx] = projected
		} else {
			projected = projectRawRun(run)
			this.runs.push(projected)
		}
		this.runs = this.trimRuns(this.runs)
		return projected
	}

	public applyActivities(
		runId: string,
		rawActivities: RuntimeActivityPayload[],
	): {
		changed: boolean
		run: ProjectedWalkthroughRun
		accepted: NormalizedWalkthroughActivity[]
		delta: WalkthroughProjectionDelta
	} {
		let idx = this.runs.findIndex((r) => r.id === runId)
		if (idx === -1) {
			this.runs.push(projectRawRun({ id: runId, state: "running", revision: 0, activities: [] }))
			idx = this.runs.length - 1
		}
		const res = applyActivitiesToProjectedRun(this.runs[idx]!, rawActivities)
		if (res.changed) {
			this.runs[idx] = res.run
		}
		let prevMap = this.previousActivitiesByRun.get(runId)
		if (!prevMap) {
			prevMap = new Map()
			this.previousActivitiesByRun.set(runId, prevMap)
		}
		const delta = computeActivityPreviewDelta(res.run.activities, prevMap, false)
		return { ...res, delta }
	}

	public getPreferredRun(pinnedRunId?: string): ProjectedWalkthroughRun | undefined {
		if (pinnedRunId) {
			const pinned = this.runs.find((r) => r.id === pinnedRunId)
			if (pinned) return pinned
		}
		for (let i = this.runs.length - 1; i >= 0; i--) {
			if (LIVE_RUN_STATES.has(this.runs[i]!.state)) return this.runs[i]
		}
		for (let i = this.runs.length - 1; i >= 0; i--) {
			if (this.runs[i]!.state !== "queued") return this.runs[i]
		}
		return this.runs[0]
	}

	public getState(): WalkthroughProjectionState {
		return {
			lastSeq: this.lastSeq,
			conversation: this.conversation,
			preferredRunId: this.getPreferredRun()?.id,
			runs: this.runs,
		}
	}

	public reset(): void {
		this.lastSeq = 0
		this.conversation = undefined
		this.runs = []
		this.previousActivitiesByRun.clear()
	}

	private trimRuns(runs: ProjectedWalkthroughRun[]): ProjectedWalkthroughRun[] {
		const terminalIds = new Set(
			runs
				.filter((r) => WALKTHROUGH_TERMINAL_STATES.has(r.state))
				.slice(-12)
				.map((r) => r.id),
		)
		return runs.filter((r) => !WALKTHROUGH_TERMINAL_STATES.has(r.state) || terminalIds.has(r.id))
	}
}
