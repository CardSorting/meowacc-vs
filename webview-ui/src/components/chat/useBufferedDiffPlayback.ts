/** [LAYER: UI] */
import { useCallback, useEffect, useRef, useState } from "react"
import { nextBufferedRevealOffset, streamingDiffRevealTracker } from "@/utils/streamingDiff"

interface UseBufferedDiffPlaybackOptions {
	rowId: string
	targetRevealText: string
	isLive: boolean
	isFreshArrival: boolean
	reduceMotion: boolean
	paused: boolean
}

interface BufferedDiffPlaybackState {
	revealedLen: number
	isAnimating: boolean
	isBufferedReplay: boolean
	justSettled: boolean
	progressPct: number
	skipPlayback: () => void
	replayPlayback: () => void
}

const FRAME_TICK_MS = 34
const NEWLINE_BEAT_MS = 58
const SETTLE_DURATION_MS = 1800

/**
 * Decouples UI diff animation from backend execution speed: holds incoming diffs in a UI buffer
 * and plays them out as a smooth, human-readable simulated real-time diff stream even after
 * the backend has already finished applying the patch.
 */
export function useBufferedDiffPlayback({
	rowId,
	targetRevealText,
	isLive,
	isFreshArrival,
	reduceMotion,
	paused,
}: UseBufferedDiffPlaybackOptions): BufferedDiffPlaybackState {
	const totalChars = targetRevealText.length

	const [playbackActive, setPlaybackActive] = useState<boolean>(() => {
		if (reduceMotion || totalChars === 0) return false
		if (streamingDiffRevealTracker.hasCompleted(rowId)) return false
		return isLive || isFreshArrival
	})

	const [revealedLen, setRevealedLen] = useState<number>(() => {
		if (reduceMotion || totalChars === 0 || streamingDiffRevealTracker.hasCompleted(rowId)) {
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

	const triggerSettlePulse = useCallback(() => {
		setJustSettled(true)
		if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
		settleTimerRef.current = setTimeout(() => {
			setJustSettled(false)
			settleTimerRef.current = null
		}, SETTLE_DURATION_MS)
	}, [])

	// Activate buffered playback if a live or freshly arrived row receives content before completion
	useEffect(() => {
		if (reduceMotion) {
			setPlaybackActive(false)
			setRevealedLen(totalChars)
			streamingDiffRevealTracker.record(rowId, totalChars)
			if (!isLive && totalChars > 0) {
				streamingDiffRevealTracker.markCompleted(rowId)
			}
			return
		}
		if ((isLive || isFreshArrival) && !streamingDiffRevealTracker.hasCompleted(rowId) && totalChars > 0) {
			const prev = streamingDiffRevealTracker.get(rowId) ?? 0
			if (prev < totalChars) {
				setRevealedLen(prev)
				setPlaybackActive(true)
			}
		}
	}, [isFreshArrival, isLive, reduceMotion, rowId, totalChars])

	// When reduceMotion is enabled (instant reveal), still trigger the settle badge on live -> completed
	useEffect(() => {
		if (wasLiveRef.current && !isLive && reduceMotion) {
			if (totalChars > 0) {
				streamingDiffRevealTracker.markCompleted(rowId)
			}
			triggerSettlePulse()
		}
		wasLiveRef.current = isLive
	}, [isLive, reduceMotion, rowId, totalChars, triggerSettlePulse])

	// Frame-paced buffered playback loop (continues smoothly past backend completion until buffer drains)
	useEffect(() => {
		if (reduceMotion || !playbackActive) {
			const awaitingBufferActivation =
				!reduceMotion && (isLive || isFreshArrival) && !streamingDiffRevealTracker.hasCompleted(rowId) && totalChars > 0
			if (!playbackActive && !awaitingBufferActivation) {
				setRevealedLen(totalChars)
			}
			return
		}
		if (paused) {
			return
		}
		const prev = streamingDiffRevealTracker.get(rowId) ?? 0
		let current = Math.max(0, Math.min(prev, totalChars))

		if (current >= totalChars) {
			setRevealedLen(totalChars)
			if (!isLive && totalChars > 0) {
				streamingDiffRevealTracker.markCompleted(rowId)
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
	}, [isFreshArrival, isLive, paused, playbackActive, reduceMotion, rowId, targetRevealText, totalChars, triggerSettlePulse])

	useEffect(() => {
		wasAnimatingRef.current = playbackActive
	}, [playbackActive])

	useEffect(() => {
		return () => {
			if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
		}
	}, [])

	const skipPlayback = useCallback(() => {
		streamingDiffRevealTracker.record(rowId, totalChars)
		streamingDiffRevealTracker.markCompleted(rowId)
		setRevealedLen(totalChars)
		setPlaybackActive(false)
		if (!isLive) {
			triggerSettlePulse()
		}
	}, [isLive, rowId, totalChars, triggerSettlePulse])

	const replayPlayback = useCallback(() => {
		if (totalChars === 0) return
		streamingDiffRevealTracker.resetRow(rowId)
		setJustSettled(false)
		setRevealedLen(0)
		setPlaybackActive(true)
	}, [rowId, totalChars])

	const isAnimating = !reduceMotion && playbackActive && revealedLen < totalChars
	const isBufferedReplay = !isLive && isAnimating
	const progressPct = totalChars > 0 ? Math.min(100, Math.round((revealedLen / totalChars) * 100)) : 100

	return {
		revealedLen: isAnimating ? revealedLen : totalChars,
		isAnimating,
		isBufferedReplay,
		justSettled,
		progressPct,
		skipPlayback,
		replayPlayback,
	}
}
