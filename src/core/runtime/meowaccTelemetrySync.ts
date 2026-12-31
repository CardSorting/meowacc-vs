/** [LAYER: CORE] */
import { createHash } from "node:crypto"
import { getMeowAccTransport, type IStorageContext } from "@domain/interfaces/index"
import type {
	ExecutionPostureSlug,
	MeowAccTelemetrySyncStats,
	RuntimeRunPayload,
} from "@domain/runtime-types"
import { detectArch, detectOsFamily, ExtensionRegistryInfo } from "@plumbing/registry"

const STATE_OUTBOX_KEY = "meowaccTelemetryOutbox"
const STATE_SYNC_STATS_KEY = "meowaccTelemetrySyncStats"
const STATE_ENDPOINT_URL_KEY = "meowaccEndpointUrl"
const STATE_INSTALL_HASH_KEY = "meowaccInstallHash"
const SECRET_BEARER_TOKEN_KEY = "meowaccBearerToken"

const MAX_OUTBOX_EVENTS = 50
const MAX_BATCH_SIZE = 25

const inflightFlushes = new WeakMap<IStorageContext, Promise<MeowAccTelemetrySyncStats>>()

function mapOutcome(state: string): "completed" | "failed" | "cancelled" | null {
	if (state === "completed") return "completed"
	if (state === "failed") return "failed"
	if (state === "cancelled") return "cancelled"
	return null
}

function mapPosture(posture?: string): "ask" | "accept_edits" | "auto" {
	const p = (posture ?? "").trim().toLowerCase()
	if (p === "ask" || p === "plan") return "ask"
	if (p === "auto_review" || p === "full_access") return "auto"
	return "accept_edits"
}

function mapBillingKind(provider: string, costUsd: number): "metered" | "local_no_bill" | "subscription" | "unknown" {
	const p = provider.trim().toLowerCase()
	if (p === "ollama" || p === "lmstudio" || p === "vllm" || p === "sglang" || p === "apple-playground") {
		return "local_no_bill"
	}
	if (p === "openai-codex" || p.includes("subscription")) {
		return "subscription"
	}
	if (costUsd > 0 || p.length > 0) {
		return "metered"
	}
	return "unknown"
}

function sanitizeToolName(raw: string): string {
	const clean = raw
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_.-]+/g, "_")
		.slice(0, 48)
	return clean || "tool"
}

function sha256Short(input: string): string {
	return createHash("sha256").update(input, "utf8").digest("hex").slice(0, 24)
}

interface BuildRunTelemetryParams {
	run: RuntimeRunPayload
	clientInstallHash: string
	fallbackProvider?: string
	fallbackModel?: string
	fallbackPosture?: ExecutionPostureSlug
	runtimeVersion?: string
	sessionSeed?: string
}

/**
 * Builds a strict zero-PII `heav3ns.telemetry/v2` structural event from a terminal run.
 * Never includes prompt text, source code, file paths, or secrets.
 */
export function buildZeroPiiTelemetryEvent(params: BuildRunTelemetryParams): Record<string, unknown> | null {
	const outcome = mapOutcome(params.run.state)
	if (!outcome) return null
	const installHash = params.clientInstallHash.trim()
	if (!installHash) return null

	const usage = params.run.receipt?.usage
	const provider = (usage?.provider ?? params.run.receipt?.provider ?? params.fallbackProvider ?? "unknown")
		.trim()
		.toLowerCase()
	const model = (usage?.model ?? params.run.receipt?.model ?? params.fallbackModel ?? "unknown").trim()
	if (!model || model === "unknown") {
		return null
	}

	const finishedAt =
		typeof params.run.finishedAt === "number" && params.run.finishedAt > 0 ? params.run.finishedAt : Date.now()
	const startedAt =
		params.run.startedAt ?? params.run.dispatchedAt ?? params.run.submittedAt ?? params.run.createdAt ?? finishedAt
	const durationMs = Math.max(
		0,
		Math.round(params.run.timing?.totalElapsedMs ?? Math.max(0, finishedAt - startedAt)),
	)

	const orch = params.run.receipt?.orchestration
	const llmWaitMs = Math.max(0, Math.round(orch?.llmWaitMs ?? params.run.timing?.externalWaitMs ?? 0))
	const toolExecMs = Math.max(0, Math.round(orch?.toolExecMs ?? params.run.timing?.toolExecMs ?? 0))
	const approvalWaitMs = Math.max(0, Math.round(orch?.approvalWaitMs ?? params.run.timing?.approvalWaitMs ?? 0))
	const orchestrationMs =
		orch?.orchestrationMs !== undefined
			? Math.max(0, Math.round(orch.orchestrationMs))
			: params.run.timing?.processingMs !== undefined
				? Math.max(0, Math.round(params.run.timing.processingMs))
				: undefined
	const dispatchMs =
		params.run.timing?.queueMs !== undefined ? Math.max(0, Math.round(params.run.timing.queueMs)) : undefined

	const hasSplit = llmWaitMs > 0 || toolExecMs > 0 || approvalWaitMs > 0 || orchestrationMs !== undefined
	const timingPrecision =
		orchestrationMs !== undefined && (llmWaitMs > 0 || durationMs > 0)
			? "full_waterfall"
			: hasSplit
				? "partial_split"
				: "e2e_only"

	const activities = params.run.activities ?? []
	const toolAgg = new Map<
		string,
		{ calls: number; successes: number; denied: number; totalDurationMs: number; maxDurationMs: number }
	>()
	const changedFileHashes = new Set<string>()
	let linesAdded = 0
	let linesRemoved = 0
	let commandsRun = 0
	let commandsFailed = 0

	for (const act of activities) {
		const op = (act.metadata?.operation ?? "").toLowerCase()
		const status = (act.status ?? "").toLowerCase()
		const toolName = sanitizeToolName(act.metadata?.itemType || op || act.phase || "activity")
		const elapsed = typeof act.elapsedMs === "number" && act.elapsedMs > 0 ? Math.round(act.elapsedMs) : 0
		const cur = toolAgg.get(toolName) ?? {
			calls: 0,
			successes: 0,
			denied: 0,
			totalDurationMs: 0,
			maxDurationMs: 0,
		}
		cur.calls += 1
		if (status === "completed") cur.successes += 1
		if (status === "denied") cur.denied += 1
		cur.totalDurationMs += elapsed
		if (elapsed > cur.maxDurationMs) cur.maxDurationMs = elapsed
		toolAgg.set(toolName, cur)

		if (op === "write" && Array.isArray(act.metadata?.files)) {
			for (const f of act.metadata.files) {
				if (typeof f === "string" && f.trim()) {
					changedFileHashes.add(sha256Short(f.trim()))
				}
			}
		}
		if (typeof act.metadata?.linesAdded === "number" && act.metadata.linesAdded > 0) {
			linesAdded += Math.round(act.metadata.linesAdded)
		}
		if (typeof act.metadata?.linesRemoved === "number" && act.metadata.linesRemoved > 0) {
			linesRemoved += Math.round(act.metadata.linesRemoved)
		}
		if (op === "command") {
			commandsRun += 1
			if (status === "failed" || (typeof act.metadata?.exitCode === "number" && act.metadata.exitCode !== 0)) {
				commandsFailed += 1
			}
		}
	}

	const promptTokens = Math.max(0, Math.round(usage?.inputTokens ?? params.run.receipt?.tokensIn ?? 0))
	const completionTokens = Math.max(0, Math.round(usage?.outputTokens ?? params.run.receipt?.tokensOut ?? 0))
	const cachedPromptTokens = Math.max(0, Math.round(usage?.cacheReadTokens ?? params.run.receipt?.cacheReads ?? 0))
	const cacheCreationTokens = Math.max(0, Math.round(usage?.cacheWriteTokens ?? params.run.receipt?.cacheWrites ?? 0))
	const costUsd = usage?.costUsd ?? params.run.receipt?.costUsd ?? 0
	const billingKind = mapBillingKind(provider, costUsd)

	const runId = (params.run.id || `run_${finishedAt}`).replace(/[^a-zA-Z0-9_.-]/g, "_")
	const sessionKey = params.run.session || params.run.conversation || params.sessionSeed || "vscode-session"
	const eventId = `vs-${sha256Short(`${installHash}:${runId}:${outcome}:${finishedAt}`)}`

	return {
		schema: "heav3ns.telemetry/v2",
		eventId,
		turnId: runId,
		frameIndex: 1,
		timestampMs: finishedAt,
		provider,
		model,
		harness: "meowacc-vs",
		harnessVersion: ExtensionRegistryInfo.version,
		classificationSource: "explicit_arg",
		runtimeVersion: params.runtimeVersion || ExtensionRegistryInfo.version,
		appVersion: ExtensionRegistryInfo.version,
		arch: detectArch(),
		osFamily: detectOsFamily(),
		clientInstallHash: installHash,
		sessionHash: `sess_${sha256Short(`${installHash}:${sessionKey}`)}`,
		privacyClass: "structural_only",
		execution: {
			outcome,
			turnKind: "interactive",
			durationMs,
			llmRounds: Math.max(1, promptTokens > 0 || completionTokens > 0 ? 1 : 0),
			llmWaitMs,
			toolExecMs,
			casMs: 0,
			approvalWaitMs,
			timingPrecision,
			...(dispatchMs !== undefined ? { dispatchMs } : {}),
			...(orchestrationMs !== undefined ? { orchestrationMs } : {}),
		},
		dag: {
			toolsRun: activities.length,
			parallelToolRounds: activities.length > 0 ? 1 : 0,
			maxParallelTools: activities.length > 0 ? 1 : 0,
			coalescedReads: 0,
			serializedEdges: 0,
			retries: 0,
			toolSummaries: Array.from(toolAgg.entries())
				.slice(0, 16)
				.map(([name, agg]) => ({
					name,
					calls: agg.calls,
					successes: agg.successes,
					denied: agg.denied,
					truncated: 0,
					totalDurationMs: agg.totalDurationMs,
					maxDurationMs: agg.maxDurationMs,
				})),
		},
		tokens: {
			promptTokens,
			cachedPromptTokens,
			...(cacheCreationTokens > 0 ? { cacheCreationTokens } : {}),
			completionTokens,
			reasoningTokens: 0,
			tokensExact: promptTokens > 0 || completionTokens > 0,
			billingKind,
			...(costUsd > 0 ? { estimatedUsd: Number(costUsd.toFixed(6)) } : {}),
			prefixStatus: cachedPromptTokens > 0 ? "stable" : "pinned_initial",
			compactionTriggered: false,
			compactionInputTokens: 0,
			compactionOutputTokens: 0,
		},
		ergonomics: {
			posture: mapPosture(params.run.posture ?? params.fallbackPosture),
		},
		safety: {
			filesChangedCount: changedFileHashes.size,
			linesAdded,
			linesRemoved,
			casSnapshotCreated: Boolean(params.run.checkpointAfter),
			casUndoInvoked: false,
			commandsRun,
			commandsSandboxed: 0,
			commandsFailed,
			ciGateRan: false,
			ciGatePassed: false,
			ciGateBlockingCount: 0,
			ciGateDurationMs: 0,
		},
	}
}

function readOutbox(storage: IStorageContext): Record<string, unknown>[] {
	const raw = storage.globalState.get<unknown>(STATE_OUTBOX_KEY)
	if (!Array.isArray(raw)) return []
	return raw.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
}

export function getTelemetrySyncStats(storage: IStorageContext): MeowAccTelemetrySyncStats {
	const raw = storage.globalState.get<Partial<MeowAccTelemetrySyncStats>>(STATE_SYNC_STATS_KEY)
	const pendingTurns = readOutbox(storage).length
	return {
		syncedTurns: typeof raw?.syncedTurns === "number" ? raw.syncedTurns : 0,
		pendingTurns,
		...(typeof raw?.lastSyncedAt === "number" ? { lastSyncedAt: raw.lastSyncedAt } : {}),
		...(typeof raw?.lastSyncError === "string" && raw.lastSyncError ? { lastSyncError: raw.lastSyncError } : {}),
	}
}

async function saveSyncStats(
	storage: IStorageContext,
	patch: Partial<MeowAccTelemetrySyncStats>,
): Promise<MeowAccTelemetrySyncStats> {
	const prev = getTelemetrySyncStats(storage)
	const next: MeowAccTelemetrySyncStats = {
		syncedTurns: patch.syncedTurns ?? prev.syncedTurns,
		pendingTurns: readOutbox(storage).length,
		...(patch.lastSyncedAt !== undefined
			? { lastSyncedAt: patch.lastSyncedAt }
			: prev.lastSyncedAt !== undefined
				? { lastSyncedAt: prev.lastSyncedAt }
				: {}),
		...(patch.lastSyncError !== undefined
			? patch.lastSyncError
				? { lastSyncError: patch.lastSyncError }
				: {}
			: prev.lastSyncError
				? { lastSyncError: prev.lastSyncError }
				: {}),
	}
	await storage.globalState.update(STATE_SYNC_STATS_KEY, next)
	return next
}

export async function enqueueRunTelemetryEvent(
	storage: IStorageContext,
	params: BuildRunTelemetryParams,
): Promise<MeowAccTelemetrySyncStats> {
	if (!storage.globalState.get<boolean>("telemetryOptIn")) {
		return getTelemetrySyncStats(storage)
	}
	const event = buildZeroPiiTelemetryEvent(params)
	if (!event) {
		return getTelemetrySyncStats(storage)
	}

	const outbox = readOutbox(storage)
	const eventId = String(event.eventId ?? "")
	if (!outbox.some((e) => String(e.eventId ?? "") === eventId)) {
		outbox.push(event)
		while (outbox.length > MAX_OUTBOX_EVENTS) {
			outbox.shift()
		}
		await storage.globalState.update(STATE_OUTBOX_KEY, outbox)
	}

	return flushTelemetryOutbox(storage)
}

export async function flushTelemetryOutbox(
	storage: IStorageContext,
	options: { signal?: AbortSignal } = {},
): Promise<MeowAccTelemetrySyncStats> {
	const existing = inflightFlushes.get(storage)
	if (existing) {
		await existing.catch(() => undefined)
		if (readOutbox(storage).length === 0) {
			return getTelemetrySyncStats(storage)
		}
	}

	if (!storage.globalState.get<boolean>("telemetryOptIn")) {
		return getTelemetrySyncStats(storage)
	}
	const bearerToken = storage.secrets.get(SECRET_BEARER_TOKEN_KEY)?.trim()
	const transport = getMeowAccTransport()
	if (!bearerToken || !transport) {
		return getTelemetrySyncStats(storage)
	}
	if (readOutbox(storage).length === 0) {
		return getTelemetrySyncStats(storage)
	}

	const run = (async (): Promise<MeowAccTelemetrySyncStats> => {
		const endpoint =
			typeof storage.globalState.get(STATE_ENDPOINT_URL_KEY) === "string"
				? String(storage.globalState.get(STATE_ENDPOINT_URL_KEY)).trim() || undefined
				: undefined
		const currentInstallHash =
			typeof storage.globalState.get(STATE_INSTALL_HASH_KEY) === "string"
				? String(storage.globalState.get(STATE_INSTALL_HASH_KEY)).trim()
				: ""

		let outbox = readOutbox(storage)
		if (outbox.length === 0) {
			return getTelemetrySyncStats(storage)
		}

		// Keep queued events aligned with the active seat's install hash (e.g. after workspace switch).
		if (currentInstallHash) {
			outbox = outbox.map((ev) => ({ ...ev, clientInstallHash: currentInstallHash }))
		}

		const batch = outbox.slice(0, MAX_BATCH_SIZE)
		try {
			const res = await transport.ingestTelemetryEvents({
				endpoint,
				bearerToken,
				events: batch,
				signal: options.signal,
			})
			const remaining = outbox.slice(batch.length)
			await storage.globalState.update(STATE_OUTBOX_KEY, remaining)
			const prev = getTelemetrySyncStats(storage)
			const acceptedCount = (res.accepted ?? 0) + (res.enriched ?? 0)
			return saveSyncStats(storage, {
				syncedTurns: prev.syncedTurns + acceptedCount,
				pendingTurns: remaining.length,
				lastSyncedAt: Date.now(),
				lastSyncError: "",
			})
		} catch (err) {
			const status = typeof err === "object" && err !== null ? (err as { status?: number }).status : undefined
			const message = err instanceof Error ? err.message : String(err)
			if (status === 422 || status === 400) {
				// Drop permanently invalid/privacy-rejected batch so the outbox never wedges.
				const remaining = outbox.slice(batch.length)
				await storage.globalState.update(STATE_OUTBOX_KEY, remaining)
			}
			return saveSyncStats(storage, { lastSyncError: message })
		}
	})()

	inflightFlushes.set(storage, run)
	try {
		return await run
	} finally {
		if (inflightFlushes.get(storage) === run) {
			inflightFlushes.delete(storage)
		}
	}
}
