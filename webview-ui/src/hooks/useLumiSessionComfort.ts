/** [LAYER: UI] */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

const SESSION_START_KEY = "lumi-session-start"
const STILL_AFTER_MS = 2 * 60 * 1000
const STILL_AFTER_LONG_MS = 3 * 60 * 1000
const LONG_SESSION_MINUTES = 90
const DEEP_SESSION_MINUTES = 240
const NIGHT_DESK_IDLE_MS = 15 * 60 * 1000
const ACTIVITY_THROTTLE_MS = 5_000

type SerenityLevel = 0 | 1 | 2 | 3

function getSessionStart(): number {
	const now = Date.now()
	if (typeof sessionStorage === "undefined") {
		return now
	}
	try {
		const stored = sessionStorage.getItem(SESSION_START_KEY)
		if (stored) {
			const parsed = Number(stored)
			if (Number.isFinite(parsed) && parsed > 0 && parsed <= now) {
				return parsed
			}
		}
		sessionStorage.setItem(SESSION_START_KEY, String(now))
		return now
	} catch {
		return now
	}
}

function computeSerenityLevel(sessionMinutes: number, isNightDesk: boolean, isLongSession: boolean): SerenityLevel {
	if (isNightDesk && sessionMinutes >= 120) return 3
	if (isNightDesk) return 2
	if (sessionMinutes >= DEEP_SESSION_MINUTES) return 2
	if (isLongSession) return 1
	return 0
}

/** Long-session comfort: stillness, calmer pacing, progressive visual cooling. */
export function useLumiSessionComfort() {
	const sessionStart = useMemo(() => getSessionStart(), [])
	const [lastActivity, setLastActivity] = useState(() => Date.now())
	const lastActivityRef = useRef(lastActivity)
	const [now, setNow] = useState(() => Date.now())

	useEffect(() => {
		const tick = window.setInterval(() => setNow(Date.now()), 30_000)
		return () => window.clearInterval(tick)
	}, [])

	const markActivity = useCallback(() => {
		const ts = Date.now()
		if (ts - lastActivityRef.current < ACTIVITY_THROTTLE_MS) {
			return
		}
		lastActivityRef.current = ts
		setLastActivity(ts)
	}, [])

	useEffect(() => {
		window.addEventListener("keydown", markActivity, { passive: true })
		window.addEventListener("mousedown", markActivity, { passive: true })
		return () => {
			window.removeEventListener("keydown", markActivity)
			window.removeEventListener("mousedown", markActivity)
		}
	}, [markActivity])

	const sessionMinutes = Math.floor((now - sessionStart) / 60_000)
	const idleMs = now - lastActivity
	const isLongSession = sessionMinutes >= LONG_SESSION_MINUTES
	const isNightDesk = idleMs >= NIGHT_DESK_IDLE_MS
	const stillThreshold = isLongSession ? STILL_AFTER_LONG_MS : STILL_AFTER_MS
	const isStill = idleMs >= stillThreshold
	const serenityLevel = computeSerenityLevel(sessionMinutes, isNightDesk, isLongSession)

	const calmTier = isNightDesk ? ("night" as const) : isLongSession ? ("long" as const) : ("normal" as const)

	return {
		sessionMinutes,
		isLongSession,
		isNightDesk,
		isStill,
		serenityLevel,
		markActivity,
		calmTier,
	}
}
