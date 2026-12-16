/** [LAYER: UI] */
import { ChevronDown } from "lucide-react"
import { memo } from "react"
import { cn } from "@/lib/utils"

interface ScrollToBottomBarProps {
	onClick: () => void
	liveSummary?: string
}

/** Inline footer bar — replaces floating scroll FAB over messages. */
export const ScrollToBottomBar = memo(({ onClick, liveSummary }: ScrollToBottomBarProps) => (
	<button
		className={cn(
			"w-full flex items-center justify-center gap-1.5 py-1.5 px-3 text-[11px] cursor-pointer transition-colors",
			"border-b border-border/20",
			liveSummary
				? "bg-lumi/[0.08] dark:bg-lumi-cyan/[0.08] text-lumi dark:text-lumi-cyan hover:bg-lumi/[0.14] dark:hover:bg-lumi-cyan/[0.14]"
				: "text-muted-foreground hover:text-foreground hover:bg-accent/10",
			"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
		)}
		data-testid="scroll-to-bottom-bar"
		onClick={onClick}
		type="button">
		{liveSummary && (
			<span
				aria-hidden
				className="inline-block size-1.5 rounded-full bg-lumi-cyan animate-pulse motion-reduce:animate-none shrink-0"
			/>
		)}
		<ChevronDown aria-hidden className="size-3.5 shrink-0" strokeWidth={2} />
		<span className="truncate">{liveSummary ? `${liveSummary} · Jump to live` : "Jump to latest"}</span>
	</button>
))

ScrollToBottomBar.displayName = "ScrollToBottomBar"
