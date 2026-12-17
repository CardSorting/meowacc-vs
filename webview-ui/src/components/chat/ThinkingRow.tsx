/** [LAYER: UI] */
import { ArrowDown, ChevronRightIcon } from "lucide-react"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { prefersReducedMotion } from "@/utils/motion"

interface ThinkingRowProps {
	showTitle: boolean
	reasoningContent?: string
	isVisible: boolean
	isExpanded: boolean
	onToggle?: () => void
	title?: string
	isStreaming?: boolean
	showChevron?: boolean
}

function extractLatestThoughtPreview(content?: string): string | null {
	if (!content) return null
	const lines = content
		.split("\n")
		.map((l) => l.replace(/^[#>*\-\s]+/, "").trim())
		.filter(Boolean)
	if (lines.length === 0) return null
	const latest = lines[lines.length - 1]!
	return latest.length > 72 ? `${latest.slice(0, 72)}…` : latest
}

function formatElapsed(ms: number): string {
	const totalSec = Math.max(0, Math.floor(ms / 1000))
	if (totalSec < 60) {
		return `${totalSec}s`
	}
	const mins = Math.floor(totalSec / 60)
	const remSec = totalSec % 60
	return `${mins}m ${remSec}s`
}

export const ThinkingRow = memo(
	({
		showTitle = false,
		reasoningContent,
		isVisible,
		isExpanded,
		onToggle,
		title = "Working…",
		isStreaming = false,
		showChevron = true,
	}: ThinkingRowProps) => {
		const scrollRef = useRef<HTMLDivElement>(null)
		const [followingLive, setFollowingLive] = useState(true)
		const [collapsedWhileStreaming, setCollapsedWhileStreaming] = useState(false)
		const streamStartRef = useRef<number | null>(null)
		const [elapsedMs, setElapsedMs] = useState<number>(0)
		const fullReasoning = reasoningContent ?? ""
		const [visibleReasoningLen, setVisibleReasoningLen] = useState(() => fullReasoning.length)
		const visibleLenRef = useRef(fullReasoning.length)

		// Smoothly glide across large burst reasoning chunks while live (single continuous rAF loop)
		useEffect(() => {
			if (!isStreaming || prefersReducedMotion()) {
				visibleLenRef.current = fullReasoning.length
				setVisibleReasoningLen(fullReasoning.length)
				return
			}
			const start = visibleLenRef.current
			if (fullReasoning.length <= start) {
				visibleLenRef.current = fullReasoning.length
				setVisibleReasoningLen(fullReasoning.length)
				return
			}
			if (
				fullReasoning.length - start < 28 ||
				typeof window === "undefined" ||
				typeof window.requestAnimationFrame !== "function"
			) {
				visibleLenRef.current = fullReasoning.length
				setVisibleReasoningLen(fullReasoning.length)
				return
			}
			let rafId = 0
			let current = start
			let lastTick = performance.now()
			const tick = (now: number) => {
				const elapsed = now - lastTick
				if (elapsed >= 24) {
					const remaining = fullReasoning.length - current
					const step = Math.max(8, Math.min(remaining, Math.ceil(remaining / 6)))
					current = Math.min(fullReasoning.length, current + step)
					visibleLenRef.current = current
					lastTick = now
					setVisibleReasoningLen(current)
					if (current >= fullReasoning.length) return
				}
				rafId = window.requestAnimationFrame(tick)
			}
			rafId = window.requestAnimationFrame(tick)
			return () => window.cancelAnimationFrame(rafId)
		}, [fullReasoning, isStreaming])

		const displayedReasoning = isStreaming ? fullReasoning.slice(0, visibleReasoningLen) : fullReasoning

		// Reset local streaming collapse override once streaming settles
		useEffect(() => {
			if (!isStreaming) {
				setCollapsedWhileStreaming(false)
			}
		}, [isStreaming])

		const effectiveExpanded = isStreaming ? isExpanded && !collapsedWhileStreaming : isExpanded

		// Track elapsed thinking time calmly while streaming; preserve final duration once settled
		useEffect(() => {
			if (isStreaming) {
				if (streamStartRef.current === null) {
					streamStartRef.current = Date.now()
				}
				const update = () => {
					if (streamStartRef.current !== null) {
						setElapsedMs(Date.now() - streamStartRef.current)
					}
				}
				update()
				const timer = setInterval(update, 500)
				return () => clearInterval(timer)
			}
			if (streamStartRef.current !== null) {
				setElapsedMs(Date.now() - streamStartRef.current)
				streamStartRef.current = null
			}
			return undefined
		}, [isStreaming])

		// Respectful auto-follow: only snap to bottom if the user hasn't scrolled up to read
		useEffect(() => {
			const el = scrollRef.current
			if (el && isVisible && effectiveExpanded && followingLive) {
				el.scrollTop = el.scrollHeight
			}
		}, [followingLive, isVisible, effectiveExpanded, displayedReasoning])

		const handleScroll = useCallback(() => {
			const el = scrollRef.current
			if (!el) return
			const atBottom = el.scrollHeight - el.clientHeight - el.scrollTop < 16
			setFollowingLive(atBottom)
		}, [])

		const handleResumeFollow = useCallback(() => {
			setFollowingLive(true)
			const el = scrollRef.current
			if (el) {
				el.scrollTop = el.scrollHeight
			}
		}, [])

		const latestPreview = useMemo(() => extractLatestThoughtPreview(reasoningContent), [reasoningContent])

		if (!isVisible) {
			return null
		}

		if (!effectiveExpanded && !showTitle) {
			return null
		}

		const showElapsed = elapsedMs >= 1000
		const canToggle = Boolean(onToggle || (isStreaming && reasoningContent))

		const handleSummaryClick = (e: React.MouseEvent) => {
			if (isStreaming && reasoningContent) {
				e.preventDefault()
				setCollapsedWhileStreaming((prev) => !prev)
				return
			}
			if (onToggle) {
				e.preventDefault()
				onToggle()
			}
		}

		return (
			<details className="lumi-inline-disclosure group ml-1 mb-0 -mt-0.5" open={effectiveExpanded}>
				{showTitle ? (
					<summary
						className={cn(
							"lumi-details-trigger list-none flex items-center gap-1.5 py-0.5 cursor-pointer min-w-0",
							!canToggle && "cursor-default pointer-events-none",
						)}
						onClick={handleSummaryClick}>
						{isStreaming && (
							<span
								aria-hidden
								className="inline-block size-1.5 rounded-full bg-lumi dark:bg-lumi-cyan animate-pulse motion-reduce:animate-none shrink-0"
								data-testid="thinking-live-dot"
							/>
						)}
						<span
							className={cn("text-[13px] leading-snug text-description shrink-0", {
								"animate-shimmer bg-linear-90 from-(--color-lumi) to-foreground bg-[length:200%_100%] bg-clip-text text-transparent":
									isStreaming,
							})}>
							{title}
						</span>
						{showElapsed && (
							<span
								className="text-[11px] font-mono tabular-nums text-muted-foreground/75 shrink-0"
								data-testid="thinking-elapsed">
								{formatElapsed(elapsedMs)}
							</span>
						)}
						{!effectiveExpanded && latestPreview && (
							<span
								className="text-[11px] text-muted-foreground/75 truncate min-w-0 flex-1"
								data-testid="thinking-preview">
								· {latestPreview}
							</span>
						)}
						{showChevron && canToggle ? (
							<ChevronRightIcon
								aria-hidden
								className={cn(
									"size-3 text-description transition-transform shrink-0",
									effectiveExpanded && "rotate-90",
								)}
							/>
						) : null}
					</summary>
				) : null}

				{effectiveExpanded && reasoningContent ? (
					<div
						className={cn(
							"relative mt-1 mb-2 rounded-lg border overflow-hidden transition-colors duration-200",
							isStreaming
								? "border-lumi/35 dark:border-lumi-cyan/35 bg-lumi/[0.04] dark:bg-lumi-cyan/[0.04]"
								: "border-border/20 bg-background/40",
						)}>
						{isStreaming && <div aria-hidden className="lumi-stream-bar" data-testid="thinking-stream-bar" />}
						<div
							className={cn(
								"lumi-thin-scroll max-h-[168px] overflow-y-auto px-2.5 py-2 text-description leading-relaxed whitespace-pre-wrap break-words text-[12px]",
								isStreaming && followingLive && displayedReasoning.split("\n").length >= 4 && "lumi-stream-fade-top",
							)}
							data-testid="thinking-content"
							onScroll={handleScroll}
							ref={scrollRef}>
							{displayedReasoning}
							{isStreaming && (
								<span
									aria-hidden
									className="inline-block ml-0.5 font-bold text-lumi dark:text-lumi-cyan animate-pulse motion-reduce:animate-none">
									▌
								</span>
							)}
						</div>
						{isStreaming && !followingLive && (
							<div className="flex justify-end px-2 py-1 border-t border-border/15 bg-background/70">
								<button
									className="inline-flex items-center gap-1 rounded border border-lumi/40 dark:border-lumi-cyan/40 bg-lumi/10 dark:bg-lumi-cyan/10 px-1.5 py-0.5 text-[10px] text-lumi dark:text-lumi-cyan hover:bg-lumi/20 dark:hover:bg-lumi-cyan/20 cursor-pointer"
									data-testid="thinking-follow-btn"
									onClick={handleResumeFollow}
									type="button">
									<ArrowDown aria-hidden className="size-2.5" />
									<span>Follow thinking</span>
								</button>
							</div>
						)}
					</div>
				) : null}
			</details>
		)
	},
)

ThinkingRow.displayName = "ThinkingRow"
