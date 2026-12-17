/** [LAYER: UI] */
import { memo, useEffect, useState } from "react"
import { prefersReducedMotion } from "@/utils/motion"

// Frame-paced TypewriterText with reduced-motion instant fallback and shimmer after typing completes
export const TypewriterText = memo(({ text, speed = 30 }: { text: string; speed?: number }) => {
	const reducedMotion = prefersReducedMotion()
	const [displayedLength, setDisplayedLength] = useState(() => (reducedMotion ? text.length : 0))
	const [isComplete, setIsComplete] = useState(() => reducedMotion || text.length === 0)

	useEffect(() => {
		if (reducedMotion || text.length === 0) {
			setDisplayedLength(text.length)
			setIsComplete(true)
			return
		}

		setDisplayedLength(0)
		setIsComplete(false)

		if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
			const interval = setInterval(() => {
				setDisplayedLength((prev) => {
					if (prev >= text.length) {
						clearInterval(interval)
						setIsComplete(true)
						return prev
					}
					return prev + 1
				})
			}, speed)
			return () => clearInterval(interval)
		}

		let rafId = 0
		let lastTick = performance.now()
		let current = 0
		const stepMs = Math.max(8, speed)

		const tick = (now: number) => {
			const elapsed = now - lastTick
			if (elapsed >= stepMs) {
				const advance = Math.max(1, Math.min(6, Math.floor(elapsed / stepMs)))
				lastTick = now
				current = Math.min(text.length, current + advance)
				setDisplayedLength(current)
				if (current >= text.length) {
					setIsComplete(true)
					return
				}
			}
			rafId = window.requestAnimationFrame(tick)
		}

		rafId = window.requestAnimationFrame(tick)
		return () => window.cancelAnimationFrame(rafId)
	}, [reducedMotion, speed, text])

	if (isComplete) {
		return (
			<span className="animate-shimmer motion-reduce:animate-none bg-linear-90 from-foreground to-description bg-[length:200%_100%] bg-clip-text text-transparent truncate">
				{text}
			</span>
		)
	}

	return <span className="truncate">{text.slice(0, displayedLength)}</span>
})

TypewriterText.displayName = "TypewriterText"
