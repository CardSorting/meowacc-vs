/** [LAYER: UI] */
import type { HistoryItem } from "@shared/HistoryItem"
import { StringArrayRequest, StringRequest } from "@shared/proto/dietcode/common"
import { TaskFavoriteRequest } from "@shared/proto/dietcode/task"
import { Search, Star, Trash2, X } from "lucide-react"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Virtuoso } from "react-virtuoso"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { cn } from "@/lib/utils"
import { TaskServiceClient } from "@/services/grpc-client"

interface InlineHistoryPanelProps {
	onClose: () => void
}

type HistoryFilter = "all" | "saved"

const formatWhen = (timestamp: number) => {
	const date = new Date(timestamp)
	const today = new Date()
	const yesterday = new Date()
	yesterday.setDate(yesterday.getDate() - 1)

	if (today.toDateString() === date.toDateString()) {
		return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
	}
	if (yesterday.toDateString() === date.toDateString()) {
		return "Yesterday"
	}
	return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

const HistoryRow = memo(
	({
		item,
		isHighlighted,
		isConfirmingDelete,
		onOpen,
		onToggleFavorite,
		onRequestDelete,
		onCancelDelete,
		onConfirmDelete,
	}: {
		item: HistoryItem
		isHighlighted: boolean
		isConfirmingDelete: boolean
		onOpen: (id: string) => void
		onToggleFavorite: (id: string, isFavorited: boolean) => void
		onRequestDelete: (id: string) => void
		onCancelDelete: () => void
		onConfirmDelete: (id: string) => void
	}) => (
		<div
			className={cn(
				"group flex items-center gap-1 px-2 py-1.5 border-b border-border/20 transition-colors",
				isHighlighted
					? "bg-accent/20"
					: "hover:bg-[color-mix(in_srgb,var(--vscode-list-hoverBackground)_80%,transparent)]",
			)}
			data-highlighted={isHighlighted || undefined}>
			<button
				className="flex-1 min-w-0 text-left bg-transparent border-0 p-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focusBorder rounded-sm"
				onClick={() => onOpen(item.id)}
				type="button">
				<p className="text-xs text-foreground m-0 line-clamp-2 leading-snug">{item.task}</p>
			</button>

			<div className="flex items-center gap-1 shrink-0">
				{isConfirmingDelete ? (
					<div className="flex items-center gap-1">
						<button
							aria-label={`Confirm delete ${item.task}`}
							className="text-[10px] px-1.5 py-0.5 rounded border border-error/60 bg-error/15 text-error hover:bg-error/25 cursor-pointer"
							onClick={() => onConfirmDelete(item.id)}
							type="button">
							Delete
						</button>
						<button
							aria-label="Cancel delete"
							className="text-[10px] px-1.5 py-0.5 rounded border border-border/50 bg-transparent text-muted-foreground hover:text-foreground cursor-pointer"
							onClick={onCancelDelete}
							type="button">
							Cancel
						</button>
					</div>
				) : (
					<>
						<button
							aria-label={item.isFavorited ? "Remove from saved" : "Save chat"}
							aria-pressed={Boolean(item.isFavorited)}
							className={cn(
								"p-1 rounded bg-transparent border-0 cursor-pointer transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focusBorder",
								item.isFavorited
									? "opacity-100 text-[var(--vscode-button-background)]"
									: "opacity-0 group-hover:opacity-70 group-focus-within:opacity-70 hover:!opacity-100 text-muted-foreground",
							)}
							onClick={() => onToggleFavorite(item.id, !item.isFavorited)}
							title={item.isFavorited ? "Remove from saved" : "Save chat"}
							type="button">
							<Star
								aria-hidden
								className={cn("size-3", item.isFavorited && "fill-[var(--vscode-button-background)]")}
							/>
						</button>
						<button
							aria-label={`Delete chat: ${item.task}`}
							className="p-1 rounded bg-transparent border-0 cursor-pointer opacity-0 group-hover:opacity-70 group-focus-within:opacity-70 hover:!opacity-100 text-muted-foreground hover:text-error transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focusBorder"
							onClick={() => onRequestDelete(item.id)}
							title="Delete chat"
							type="button">
							<Trash2 aria-hidden className="size-3" />
						</button>
						<span className="text-[10px] text-muted-foreground whitespace-nowrap ml-0.5">
							{formatWhen(item.ts)}
						</span>
					</>
				)}
			</div>
		</div>
	),
)
HistoryRow.displayName = "HistoryRow"

/**
 * Inline conversation list — lives inside ChatView (no full-screen overlay).
 * Familiar Raycast/Linear/ChatGPT sidebar ergonomics: instant focus, arrow-key nav,
 * Saved filter, inline star & two-step delete, Esc clears search then closes.
 */
export const InlineHistoryPanel = memo(({ onClose }: InlineHistoryPanelProps) => {
	const { taskHistory, navigateToChat } = useExtensionState()
	const [searchQuery, setSearchQuery] = useState("")
	const [filter, setFilter] = useState<HistoryFilter>("all")
	const [highlightedIndex, setHighlightedIndex] = useState(-1)
	const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const searchInputRef = useRef<HTMLInputElement>(null)

	useEffect(() => {
		searchInputRef.current?.focus()
	}, [])

	const validHistory = useMemo(
		() => taskHistory.filter((item) => item.ts && item.task).sort((a, b) => b.ts - a.ts),
		[taskHistory],
	)

	const savedCount = useMemo(() => validHistory.filter((item) => item.isFavorited).length, [validHistory])

	const items = useMemo(() => {
		const filtered = filter === "saved" ? validHistory.filter((item) => item.isFavorited) : validHistory
		const q = searchQuery.trim().toLowerCase()
		if (!q) {
			return filtered
		}
		return filtered.filter((item) => item.task.toLowerCase().includes(q))
	}, [validHistory, filter, searchQuery])

	useEffect(() => {
		setHighlightedIndex(items.length > 0 && searchQuery.trim() ? 0 : -1)
	}, [items.length, searchQuery, filter])

	const handleOpen = useCallback(
		(id: string) => {
			setActionError(null)
			TaskServiceClient.showTaskWithId(StringRequest.create({ value: id }))
				.then(() => onClose())
				.catch((error) => {
					console.error("Error showing task:", error)
					setActionError("Could not open that conversation. Please try again.")
				})
		},
		[onClose],
	)

	const handleToggleFavorite = useCallback((taskId: string, isFavorited: boolean) => {
		setActionError(null)
		TaskServiceClient.toggleTaskFavorite(TaskFavoriteRequest.create({ taskId, isFavorited })).catch((error) => {
			console.error("Failed to toggle favorite:", error)
			setActionError("Could not update saved status.")
		})
	}, [])

	const handleConfirmDelete = useCallback((taskId: string) => {
		setActionError(null)
		setPendingDeleteId(null)
		TaskServiceClient.deleteTasksWithIds(StringArrayRequest.create({ value: [taskId] })).catch((error) => {
			console.error("Failed to delete task:", error)
			setActionError("Could not delete that conversation.")
		})
	}, [])

	const handleStartNewChat = useCallback(() => {
		TaskServiceClient.clearTask({})
			.catch((error) => console.error("Failed to clear task:", error))
			.finally(() => {
				onClose()
				navigateToChat()
			})
	}, [navigateToChat, onClose])

	const handleSearchKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLInputElement>) => {
			if (event.key === "ArrowDown") {
				if (items.length > 0) {
					event.preventDefault()
					setHighlightedIndex((prev) => (prev < items.length - 1 ? prev + 1 : 0))
				}
			} else if (event.key === "ArrowUp") {
				if (items.length > 0) {
					event.preventDefault()
					setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : items.length - 1))
				}
			} else if (event.key === "Enter" && highlightedIndex >= 0 && highlightedIndex < items.length) {
				event.preventDefault()
				handleOpen(items[highlightedIndex].id)
			} else if (event.key === "Escape") {
				event.preventDefault()
				if (searchQuery) {
					setSearchQuery("")
				} else {
					onClose()
				}
			}
		},
		[handleOpen, highlightedIndex, items, onClose, searchQuery],
	)

	return (
		<div className="flex flex-col flex-1 min-h-0 overflow-hidden" data-testid="inline-history-panel">
			<div className="px-2 pt-1.5 pb-2 shrink-0 space-y-1.5 border-b border-border/20">
				<div className="relative flex items-center">
					<Search aria-hidden className="size-3.5 text-muted-foreground absolute left-2.5 pointer-events-none" />
					<input
						aria-label="Search chats"
						className="w-full rounded-md border border-editor-widget-border/60 bg-input-background pl-8 pr-7 py-1.5 text-xs text-foreground placeholder:text-description/70 focus:outline-none focus:ring-1 focus:ring-focusBorder"
						data-testid="history-search-input"
						onChange={(e) => setSearchQuery(e.target.value)}
						onKeyDown={handleSearchKeyDown}
						placeholder="Search chats… (↑↓ to navigate, Enter to open)"
						ref={searchInputRef}
						type="text"
						value={searchQuery}
					/>
					{searchQuery && (
						<button
							aria-label="Clear search"
							className="absolute right-2 text-muted-foreground hover:text-foreground cursor-pointer bg-transparent border-0 p-0.5"
							onClick={() => setSearchQuery("")}
							type="button">
							<X className="size-3.5" />
						</button>
					)}
				</div>

				<div className="flex items-center justify-between gap-2">
					<div aria-label="Filter conversations" className="flex items-center gap-1" role="group">
						<button
							aria-pressed={filter === "all"}
							className={cn(
								"text-[11px] px-2 py-0.5 rounded-full border cursor-pointer transition-colors",
								filter === "all"
									? "border-foreground/50 bg-selection text-foreground font-medium"
									: "border-border/40 bg-transparent text-muted-foreground hover:text-foreground",
							)}
							onClick={() => setFilter("all")}
							type="button">
							All ({validHistory.length})
						</button>
						<button
							aria-pressed={filter === "saved"}
							className={cn(
								"text-[11px] px-2 py-0.5 rounded-full border cursor-pointer transition-colors flex items-center gap-1",
								filter === "saved"
									? "border-foreground/50 bg-selection text-foreground font-medium"
									: "border-border/40 bg-transparent text-muted-foreground hover:text-foreground",
							)}
							onClick={() => setFilter("saved")}
							type="button">
							<Star aria-hidden className="size-2.5" />
							Saved ({savedCount})
						</button>
					</div>
					{searchQuery.trim() && (
						<span className="text-[10px] text-muted-foreground">
							{items.length} {items.length === 1 ? "match" : "matches"}
						</span>
					)}
				</div>

				{actionError && (
					<p className="m-0 text-[11px] text-error" role="alert">
						{actionError}
					</p>
				)}
			</div>

			{items.length === 0 ? (
				<div className="flex-1 flex flex-col items-center justify-center gap-2 px-4 text-center">
					<p className="text-xs text-muted-foreground m-0">
						{searchQuery
							? "No chats match your search."
							: filter === "saved"
								? "No saved conversations yet."
								: "No past conversations yet."}
					</p>
					{(searchQuery || filter === "saved") && (
						<button
							className="text-xs underline bg-transparent border-0 p-0 cursor-pointer text-foreground/80 hover:text-foreground"
							onClick={() => {
								setSearchQuery("")
								setFilter("all")
							}}
							type="button">
							Show all chats
						</button>
					)}
				</div>
			) : (
				<>
					<Virtuoso
						className="flex-1"
						data={items}
						itemContent={(index) => (
							<HistoryRow
								isConfirmingDelete={pendingDeleteId === items[index].id}
								isHighlighted={index === highlightedIndex}
								item={items[index]}
								onCancelDelete={() => setPendingDeleteId(null)}
								onConfirmDelete={handleConfirmDelete}
								onOpen={handleOpen}
								onRequestDelete={setPendingDeleteId}
								onToggleFavorite={handleToggleFavorite}
							/>
						)}
					/>
					<p className="shrink-0 px-3 py-2 m-0 text-center text-[10px] text-muted-foreground border-t border-border/20">
						Select a chat to continue, or{" "}
						<button
							className="underline bg-transparent border-0 p-0 cursor-pointer text-inherit hover:text-foreground"
							onClick={handleStartNewChat}
							type="button">
							start a new chat
						</button>
					</p>
				</>
			)}
		</div>
	)
})

InlineHistoryPanel.displayName = "InlineHistoryPanel"
