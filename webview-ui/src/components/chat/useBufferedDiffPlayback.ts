/** [LAYER: UI] */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { diffPlaybackQueue } from "@/utils/diffPlaybackQueue"
import { nextBufferedRevealOffset, streamingDiffRevealTracker } from "@/utils/streamingDiff"

interface UseBufferedDiffPlaybackOptions {
	rowId: string
	targetRevealText: string
	isLive: boolean
	isFreshArrival: boolean
	reduceMotion: boolean
	paused: boolean
	label?: string
	addedCount?: number
	removedCount?: number
}

interface BufferedDiffPlaybackState {
	revealedLen: number
	isAnimating: boolean
	isBufferedReplay: boolean
	isQueued: boolean
	queueIndex: number
	queueTotal: number
	batchPosition: number
	batchTotal: number
	justSettled: boolean
	progressPct: number
	skipPlayback: () => void
	skipAllPlayback: () => void
	playNow: () => void
	replayPlayback: () => void
}

const FRAME_TICK_MS = 34
const NEWLINE_BEAT_MS = 64
const SETTLE_DURATION_MS = 1800

/**
 * Decouples UI diff animation from backend execution speed: holds incoming diffs in a coordinated
 * FIFO UI playback queue and streams them one-by-one at a human-readable pace even after the
 * backend has already finished applying multiple patches.
 */
export function useBufferedDiffPlayback({
	rowId,
	targetRevealText,
	isLive,
	isFreshArrival,
	reduceMotion,
	paused,
	label,
	addedCount = 0,
	removedCount = 0,
}: UseBufferedDiffPlaybackOptions): BufferedDiffPlaybackState {
	const totalChars = targetRevealText.length
	const hasContent = totalChars > 0

	const [playbackActive, setPlaybackActive] = useState<boolean>(() => {
		if (reduceMotion || !hasContent) return false
		if (streamingDiffRevealTracker.hasCompleted(rowId)) return false
		return isLive || isFreshArrival
	})

	const [revealedLen, setRevealedLen] = useState<number>(() => {
		if (reduceMotion || !hasContent || streamingDiffRevealTracker.hasCompleted(rowId)) {
			return totalChars
		}
		if (!isLive && !isFreshArrival) {
			return totalChars
		}
		const prev = streamingDiffRevealTracker.get(rowId) ?? 0
		return Math.max(0, Math.min(prev, totalChars))
	})

	const [justSettled, setJustSettled] = useState(false)
	const wasLiveRef = useRef(isLive)
	const wasAnimatingRef = useRef(playbackActive)
	const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

	const queueSnap = useSyncExternalStore(
		diffPlaybackQueue.subscribe,
		diffPlaybackQueue.getSnapshot,
		diffPlaybackQueue.getSnapshot,
	)

	const triggerSettlePulse = useCallback(() => {
		setJustSettled(true)
		if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
		settleTimerRef.current = setTimeout(() => {
			setJustSettled(false)
			settleTimerRef.current = null
		}, SETTLE_DURATION_MS)
	}, [])

	const forceCompleteLocal = useCallback(() => {
		streamingDiffRevealTracker.record(rowId, totalChars)
		streamingDiffRevealTracker.markCompleted(rowId)
		setRevealedLen(totalChars)
		setPlaybackActive(false)
		if (!isLive) {
			triggerSettlePulse()
		}
	}, [isLive, rowId, totalChars, triggerSettlePulse])

	const forceCompleteRef = useRef(forceCompleteLocal)
	forceCompleteRef.current = forceCompleteLocal

	const stableForceSkip = useCallback(() => {
		forceCompleteRef.current()
	}, [])

	// Activate buffered playback if a live or freshly arrived row receives content before completion
	useEffect(() => {
		if (reduceMotion) {
			setPlaybackActive(false)
			setRevealedLen(totalChars)
			streamingDiffRevealTracker.record(rowId, totalChars)
			if (!isLive && hasContent) {
				streamingDiffRevealTracker.markCompleted(rowId)
			}
			return
		}
		if ((isLive || isFreshArrival) && !streamingDiffRevealTracker.hasCompleted(rowId) && hasContent) {
			const prev = streamingDiffRevealTracker.get(rowId) ?? 0
			if (prev < totalChars) {
				setRevealedLen(prev)
				setPlaybackActive(true)
			}
		}
	}, [hasContent, isFreshArrival, isLive, reduceMotion, rowId, totalChars])

	// Register/unregister in the global FIFO playback queue strictly when playback lifecycle starts/ends
	useEffect(() => {
		if (reduceMotion || !playbackActive || !hasContent) {
			diffPlaybackQueue.unregister(rowId)
			return
		}
		diffPlaybackQueue.enqueue({
			rowId,
			label,
			added: addedCount,
			removed: removedCount,
			onForceSkip: stableForceSkip,
		})
		return () => {
			diffPlaybackQueue.unregister(rowId)
		}
		// Metadata updates are handled in-place by the separate metadata effect below so queue order never shifts
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [hasContent, playbackActive, reduceMotion, rowId, stableForceSkip])

	// Keep queue display metadata (label, +N / -M) fresh without disturbing FIFO ordering
	useEffect(() => {
		if (reduceMotion || !playbackActive || !hasContent) return
		diffPlaybackQueue.enqueue({
			rowId,
			label,
			added: addedCount,
			removed: removedCount,
			onForceSkip: stableForceSkip,
		})
	}, [addedCount, hasContent, label, playbackActive, reduceMotion, removedCount, rowId, stableForceSkip])

	// When reduceMotion is enabled (instant reveal), still trigger the settle badge on live -> completed
	useEffect(() => {
		if (wasLiveRef.current && !isLive && reduceMotion) {
			if (hasContent) {
				streamingDiffRevealTracker.markCompleted(rowId)
			}
			triggerSettlePulse()
		}
		wasLiveRef.current = isLive
	}, [hasContent, isLive, reduceMotion, rowId, triggerSettlePulse])

	const queueIndex = queueSnap.items.findIndex((item) => item.rowId === rowId)
	const isQueued =
		!reduceMotion &&
		playbackActive &&
		hasContent &&
		(queueIndex > 0 || (queueIndex === -1 && queueSnap.activeRowId !== null && queueSnap.activeRowId !== rowId))

	// Frame-paced buffered playback loop — runs strictly for the active head of the FIFO queue
	useEffect(() => {
		if (reduceMotion || !playbackActive) {
			const awaitingBufferActivation =
				!reduceMotion && (isLive || isFreshArrival) && !streamingDiffRevealTracker.hasCompleted(rowId) && hasContent
			if (!playbackActive && !awaitingBufferActivation) {
				setRevealedLen(totalChars)
			}
			return
		}
		if (paused || isQueued) {
			return
		}
		const prev = streamingDiffRevealTracker.get(rowId) ?? 0
		let current = Math.max(0, Math.min(prev, totalChars))

		if (current >= totalChars) {
			setRevealedLen(totalChars)
			if (!isLive && hasContent) {
				streamingDiffRevealTracker.markCompleted(rowId)
				diffPlaybackQueue.finish(rowId)
				setPlaybackActive(false)
				if (wasAnimatingRef.current) {
					triggerSettlePulse()
				}
			}
			return
		}

		let waitMs = FRAME_TICK_MS
		const advanceOnce = (elapsedMs: number): boolean => {
			const next = nextBufferedRevealOffset(targetRevealText, current, totalChars, elapsedMs)
			const landedOnNewline = next > current && targetRevealText[next - 1] === "\n"
			current = next
			streamingDiffRevealTracker.record(rowId, current)
			setRevealedLen(current)
			waitMs = landedOnNewline ? NEWLINE_BEAT_MS : FRAME_TICK_MS
			if (current >= totalChars) {
				if (!isLive) {
					streamingDiffRevealTracker.markCompleted(rowId)
					diffPlaybackQueue.finish(rowId)
					setPlaybackActive(false)
					triggerSettlePulse()
				}
				return false
			}
			return true
		}

		if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
			const timer = setInterval(() => {
				if (!advanceOnce(FRAME_TICK_MS)) {
					clearInterval(timer)
				}
			}, FRAME_TICK_MS)
			return () => clearInterval(timer)
		}

		let rafId = 0
		let lastTick = performance.now()
		const tick = (now: number) => {
			const elapsed = now - lastTick
			if (elapsed >= waitMs) {
				const budgetedMs = Math.min(elapsed, 140)
				lastTick = now
				if (!advanceOnce(budgetedMs)) {
					return
				}
			}
			rafId = window.requestAnimationFrame(tick)
		}
		rafId = window.requestAnimationFrame(tick)
		return () => window.cancelAnimationFrame(rafId)
	}, [
		hasContent,
		isFreshArrival,
		isLive,
		isQueued,
		paused,
		playbackActive,
		reduceMotion,
		rowId,
		targetRevealText,
		totalChars,
		triggerSettlePulse,
	])

	useEffect(() => {
		wasAnimatingRef.current = playbackActive
	}, [playbackActive])

	useEffect(() => {
		return () => {
			if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
		}
	}, [])

	const skipPlayback = useCallback(() => {
		diffPlaybackQueue.finish(rowId)
		forceCompleteLocal()
	}, [forceCompleteLocal, rowId])

	const skipAllPlayback = useCallback(() => {
		diffPlaybackQueue.skipAll()
	}, [])

	const playNow = useCallback(() => {
		diffPlaybackQueue.promote(rowId)
	}, [rowId])

	const replayPlayback = useCallback(() => {
		if (!hasContent) return
		streamingDiffRevealTracker.resetRow(rowId)
		setJustSettled(false)
		setRevealedLen(0)
		setPlaybackActive(true)
	}, [hasContent, rowId])

	const isAnimating = !reduceMotion && playbackActive && !isQueued && revealedLen < totalChars
	const isBufferedReplay = !isLive && isAnimating
	const progressPct = totalChars > 0 ? Math.min(100, Math.round((revealedLen / totalChars) * 100)) : 100
	const queueTotal = queueSnap.totalCount
	const batchTotal = queueSnap.batchTotal
	const batchPosition =
		queueIndex >= 0 ? queueSnap.completedInBatch + queueIndex + 1 : batchTotal > 0 ? batchTotal : 0

	return {
		revealedLen: isAnimating || isQueued ? revealedLen : totalChars,
		isAnimating,
		isBufferedReplay,
		isQueued,
		queueIndex,
		queueTotal,
		batchPosition,
		batchTotal,
		justSettled,
		progressPct,
		skipPlayback,
		skipAllPlayback,
		playNow,
		replayPlayback,
	}
}
