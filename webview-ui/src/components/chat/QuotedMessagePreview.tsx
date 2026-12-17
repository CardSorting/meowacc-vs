/** [LAYER: UI] */
import { FileCode2, Reply, X } from "lucide-react"
import type React from "react"
import { cn } from "@/lib/utils"

interface QuotedMessagePreviewProps {
	text: string
	onDismiss: () => void
	isFocused?: boolean
	isSteeringMode?: boolean
}

const CODE_LINE_QUOTE_RE = /^([^\s|]+:\d+)\s*\|\s*([+\- ]?)(.*)$/

/** Inline reply / diff-line steer preview above the input — no floating layer. */
const QuotedMessagePreview: React.FC<QuotedMessagePreviewProps> = ({
	text,
	onDismiss,
	isFocused,
	isSteeringMode = false,
}) => {
	const codeMatch = CODE_LINE_QUOTE_RE.exec(text.trim())

	return (
		<div
			className={cn(
				"mx-2.5 mb-1 flex items-start gap-1.5 rounded-lg border px-2 py-1.5 transition-colors duration-150",
				isSteeringMode
					? "border-lumi/40 dark:border-lumi-cyan/40 bg-lumi/[0.06] dark:bg-lumi-cyan/[0.06]"
					: "border-border/30 bg-[color-mix(in_srgb,var(--vscode-input-background)_85%,var(--vscode-toolbar-hoverBackground))]",
				isFocused &&
					(isSteeringMode
						? "border-lumi/65 dark:border-lumi-cyan/65"
						: "border-[color-mix(in_srgb,var(--vscode-focusBorder)_40%,var(--vscode-input-border))]"),
			)}
			data-testid="quoted-message-preview">
			{codeMatch ? (
				<FileCode2
					aria-hidden
					className={cn(
						"size-3.5 shrink-0 mt-0.5",
						isSteeringMode ? "text-lumi dark:text-lumi-cyan" : "text-muted-foreground",
					)}
					strokeWidth={2}
				/>
			) : (
				<Reply aria-hidden className="size-3 shrink-0 mt-0.5 text-muted-foreground" strokeWidth={2} />
			)}
			{codeMatch ? (
				<div className="flex-1 min-w-0 flex flex-col gap-0.5" title={text}>
					<div className="flex items-center gap-1.5 min-w-0">
						{isSteeringMode && (
							<span className="text-[10px] font-medium text-lumi dark:text-lumi-cyan shrink-0">
								Steering on
							</span>
						)}
						<span
							className="font-mono text-[10px] font-semibold text-foreground/90 truncate"
							data-testid="quoted-code-location">
							{codeMatch[1]}
						</span>
					</div>
					<code
						className={cn(
							"font-mono text-[11px] leading-snug truncate block",
							codeMatch[2] === "+" && "text-emerald-700 dark:text-emerald-300",
							codeMatch[2] === "-" && "text-red-700 dark:text-red-300",
							codeMatch[2] !== "+" && codeMatch[2] !== "-" && "text-foreground/85",
						)}
						data-testid="quoted-code-snippet">
						{codeMatch[2]}
						{codeMatch[3]}
					</code>
				</div>
			) : (
				<p className="flex-1 min-w-0 m-0 text-xs leading-snug line-clamp-2 text-foreground/90" title={text}>
					{text}
				</p>
			)}
			<button
				aria-label="Remove quoted message"
				className="shrink-0 p-0.5 rounded hover:bg-accent/20 text-muted-foreground hover:text-foreground border-0 bg-transparent cursor-pointer"
				onClick={onDismiss}
				type="button">
				<X aria-hidden className="size-3.5" strokeWidth={2} />
			</button>
		</div>
	)
}

export default QuotedMessagePreview
