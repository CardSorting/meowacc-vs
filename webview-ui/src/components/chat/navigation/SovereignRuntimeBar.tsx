/** [LAYER: UI] */
import { EmptyRequest } from "@shared/proto/dietcode/common"
import { Activity, OctagonX, RefreshCw, RotateCcw, Shield } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import type { SovereignStudioTab } from "@/components/sovereign/types"
import { RuntimeServiceClient } from "@/services/grpc-client"

const POSTURE_LABELS: Record<string, string> = {
	ask: "Ask",
	accept_edits: "Accept Edits",
	plan: "Plan",
	auto_review: "Auto-Review",
	full_access: "Full Access",
}

interface HealthResponse {
	running?: boolean
	posture?: string
	version?: string
}

interface SovereignRuntimeBarProps {
	studioOpen?: boolean
	onToggleStudio?: (tab?: SovereignStudioTab) => void
}

export const SovereignRuntimeBar = ({ onToggleStudio }: SovereignRuntimeBarProps = {}) => {
	const [running, setRunning] = useState(false)
	const [version, setVersion] = useState<string | undefined>(undefined)
	const [posture, setPosture] = useState("accept_edits")
	const [activeRunCount, setActiveRunCount] = useState(0)
	const [queuedRunCount, setQueuedRunCount] = useState(0)
	const [telemetryLabel, setTelemetryLabel] = useState<string | null>(null)
	const [feedback, setFeedback] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)
	const isMountedRef = useRef(true)
	const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
	const runStatesRef = useRef<Map<string, string>>(new Map())

	const flashFeedback = useCallback((msg: string) => {
		if (!isMountedRef.current) return
		setFeedback(msg)
		if (feedbackTimerRef.current) {
			clearTimeout(feedbackTimerRef.current)
		}
		feedbackTimerRef.current = setTimeout(() => {
			if (isMountedRef.current) {
				setFeedback(null)
			}
		}, 2500)
	}, [])

	const refreshHealth = useCallback(() => {
		const client = RuntimeServiceClient as unknown as {
			getRuntimeHealth?: (req: EmptyRequest) => Promise<{ ok: boolean; json: string }>
		}
		if (typeof client?.getRuntimeHealth !== "function") {
			return
		}
		client
			.getRuntimeHealth(EmptyRequest.create({}))
			.then((res) => {
				if (!isMountedRef.current || !res?.ok || !res.json) {
					return
				}
				const parsed = JSON.parse(res.json) as HealthResponse
				setRunning(Boolean(parsed.running))
				if (parsed.version) {
					setVersion(parsed.version)
				}
				if (parsed.posture) {
					setPosture(parsed.posture)
				}
			})
			.catch(() => {
				// Defensive in Storybook/mocked environments without a live host
			})
	}, [])

	useEffect(() => {
		isMountedRef.current = true
		refreshHealth()

		const client = RuntimeServiceClient as unknown as {
			subscribeToRuntimeEvents?: (
				req: EmptyRequest,
				callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
			) => () => void
		}
		if (typeof client?.subscribeToRuntimeEvents !== "function") {
			return () => {
				isMountedRef.current = false
				if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
			}
		}

		const unsub = client.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => {
				if (!isMountedRef.current) return
				if (ev.eventType === "runtime.exited") {
					setRunning(false)
					runStatesRef.current.clear()
					setActiveRunCount(0)
					setQueuedRunCount(0)
				} else if (ev.eventType === "runtime.reconnected") {
					setRunning(true)
					refreshHealth()
				} else if (ev.eventType === "posture.changed" || ev.eventType === "run.state") {
					try {
						const payload = JSON.parse(ev.payloadJson) as { posture?: string; id?: string; state?: string }
						if (payload.posture) setPosture(payload.posture)
						if (ev.eventType === "run.state" && payload.id && payload.state) {
							if (payload.state === "running" || payload.state === "awaiting_approval" || payload.state === "queued") {
								runStatesRef.current.set(payload.id, payload.state)
							} else {
								runStatesRef.current.delete(payload.id)
							}
							let active = 0
							let queued = 0
							for (const s of runStatesRef.current.values()) {
								if (s === "queued") queued++
								else active++
							}
							setActiveRunCount(active)
							setQueuedRunCount(queued)
						}
					} catch {
						// ignore
					}
				} else if (ev.eventType === "telemetry.updated") {
					try {
						const payload = JSON.parse(ev.payloadJson) as {
							snapshot?: { narrativeHeadline?: string; compactTimingSummary?: string; lifecyclePhase?: string }
						}
						const snap = payload.snapshot
						if (snap?.lifecyclePhase && snap.lifecyclePhase !== "created") {
							const text = snap.compactTimingSummary
								? `${snap.narrativeHeadline ?? snap.lifecyclePhase} · ${snap.compactTimingSummary}`
								: (snap.narrativeHeadline ?? snap.lifecyclePhase)
							setTelemetryLabel(text)
						} else {
							setTelemetryLabel(null)
						}
					} catch {
						// ignore
					}
				} else if (ev.eventType === "studio.open") {
					try {
						const payload = JSON.parse(ev.payloadJson) as { tab?: SovereignStudioTab }
						onToggleStudio?.(payload.tab ?? "overview")
					} catch {
						onToggleStudio?.("overview")
					}
				}
			},
			onError: () => {},
		})

		return () => {
			isMountedRef.current = false
			if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
			unsub()
		}
	}, [refreshHealth, onToggleStudio])

	const handleStepPosture = useCallback(async () => {
		if (busy) return
		setBusy(true)
		try {
			const res = await RuntimeServiceClient.stepPosture(EmptyRequest.create({}))
			if (res.ok && res.json && isMountedRef.current) {
				const parsed = JSON.parse(res.json) as { posture?: string }
				if (parsed.posture) setPosture(parsed.posture)
			}
		} catch {
			// ignore
		} finally {
			if (isMountedRef.current) setBusy(false)
		}
	}, [busy])

	const handleUndo = useCallback(async () => {
		if (busy) return
		setBusy(true)
		try {
			const res = await RuntimeServiceClient.undoLastTurn(EmptyRequest.create({}))
			if (res.ok && res.json) {
				const parsed = JSON.parse(res.json) as { restoredCount?: number; message?: string }
				const count = parsed.restoredCount ?? 0
				flashFeedback(count > 0 ? `Undid ${count} file(s)` : parsed.message || "Nothing to undo")
			} else if (res.error) {
				flashFeedback(res.error)
			}
		} catch {
			flashFeedback("Undo failed")
		} finally {
			if (isMountedRef.current) setBusy(false)
		}
	}, [busy, flashFeedback])

	const handleReconnect = useCallback(async () => {
		if (busy) return
		setBusy(true)
		try {
			const res = await RuntimeServiceClient.getRuntimeSnapshot(EmptyRequest.create({}))
			if (res.ok) {
				setRunning(true)
				refreshHealth()
				flashFeedback("Reconnected")
			} else {
				flashFeedback(res.error || "Runtime offline")
			}
		} catch {
			flashFeedback("Runtime offline")
		} finally {
			if (isMountedRef.current) setBusy(false)
		}
	}, [busy, flashFeedback, refreshHealth])

	const handleCancelAll = useCallback(async () => {
		if (busy) return
		setBusy(true)
		try {
			await RuntimeServiceClient.cancelAllTasks(EmptyRequest.create({}))
			runStatesRef.current.clear()
			if (isMountedRef.current) {
				setActiveRunCount(0)
				setQueuedRunCount(0)
				flashFeedback("Cancelled all")
			}
		} catch {
			flashFeedback("Cancel failed")
		} finally {
			if (isMountedRef.current) setBusy(false)
		}
	}, [busy, flashFeedback])

	const postureLabel = POSTURE_LABELS[posture] ?? posture

	return (
		<div
			className="flex items-center justify-between gap-2 h-7 px-2.5 border-b border-border/20 bg-background/80 text-[11px] text-muted-foreground select-none"
			data-testid="sovereign-runtime-bar">
			<div className="flex items-center gap-1.5 min-w-0">
				<span
					aria-label={running ? "Runtime connected" : "Runtime standby"}
					className={`inline-block size-1.5 rounded-full shrink-0 ${running ? "bg-emerald-500" : "bg-amber-500/70"}`}
					data-testid="runtime-health-dot"
					title={running ? `heav3ns-micro${version ? ` v${version}` : ""} connected` : "heav3ns-micro standby"}
				/>
				{!running && (
					<button
						className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-amber-500/15 border-0 text-[10px] text-amber-400 hover:bg-amber-500/25 cursor-pointer shrink-0"
						data-testid="runtime-reconnect-btn"
						disabled={busy}
						onClick={() => void handleReconnect()}
						title="Reconnect to heav3ns-micro runtime"
						type="button">
						<RefreshCw aria-hidden className="size-2.5" />
						<span>Reconnect</span>
					</button>
				)}
				<button
					className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-transparent border-0 text-[11px] text-foreground/85 hover:bg-accent/20 cursor-pointer truncate"
					data-testid="runtime-posture-btn"
					disabled={busy}
					onClick={() => void handleStepPosture()}
					title="Cycle 5-stop execution posture"
					type="button">
					<Shield aria-hidden className="size-3 shrink-0" />
					<span>{postureLabel}</span>
				</button>
				{telemetryLabel && (
					<button
						className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-accent/20 border-0 text-[10px] text-foreground/85 hover:bg-accent/35 cursor-pointer truncate"
						data-testid="runtime-telemetry-pill"
						onClick={() => onToggleStudio?.("telemetry")}
						title="Open Execution Telemetry"
						type="button">
						<Activity aria-hidden className="size-2.5 shrink-0" />
						<span className="truncate">{telemetryLabel}</span>
					</button>
				)}
				{feedback && (
					<span className="text-[10px] text-foreground/75 truncate" data-testid="runtime-feedback">
						{feedback}
					</span>
				)}
			</div>

			<div className="flex items-center gap-1 shrink-0">
				{(activeRunCount > 0 || queuedRunCount > 0) && (
					<button
						className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-red-500/15 border-0 text-[10px] text-red-400 hover:bg-red-500/25 cursor-pointer"
						data-testid="runtime-stop-all-btn"
						disabled={busy}
						onClick={() => void handleCancelAll()}
						title="Cancel all active and queued runs"
						type="button">
						<OctagonX aria-hidden className="size-3" />
						<span>{queuedRunCount > 0 ? `Stop All (${activeRunCount}+${queuedRunCount}q)` : "Stop All"}</span>
					</button>
				)}
				<button
					className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-transparent border-0 text-[11px] text-muted-foreground hover:text-foreground hover:bg-accent/20 cursor-pointer"
					data-testid="runtime-undo-btn"
					disabled={busy}
					onClick={() => void handleUndo()}
					title="Undo last turn"
					type="button">
					<RotateCcw aria-hidden className="size-3" />
					<span>Undo</span>
				</button>
			</div>
		</div>
	)
}
