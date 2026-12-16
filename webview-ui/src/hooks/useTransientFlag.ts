/** [LAYER: UI] */
import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Boolean flag that automatically resets after `durationMs` and cleans up its
 * timer on unmount or rapid re-trigger (e.g., "Copied!" feedback states).
 */
export function useTransientFlag(durationMs = 2000): [boolean, () => void] {
	const [active, setActive] = useState(false)
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

	useEffect(() => {
		return () => {
			if (timerRef.current !== null) {
				clearTimeout(timerRef.current)
				timerRef.current = null
			}
		}
	}, [])

	const trigger = useCallback(() => {
		if (timerRef.current !== null) {
			clearTimeout(timerRef.current)
		}
		setActive(true)
		timerRef.current = setTimeout(() => {
			setActive(false)
			timerRef.current = null
		}, durationMs)
	}, [durationMs])

	return [active, trigger]
}
