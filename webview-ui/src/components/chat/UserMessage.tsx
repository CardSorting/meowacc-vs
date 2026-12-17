/** [LAYER: UI] */
import { CheckpointRestoreRequest } from "@shared/proto/dietcode/checkpoints"
import { StringRequest } from "@shared/proto/dietcode/common"
import { DietCodeCheckpointRestore } from "@shared/WebviewMessage"
import { FileCode2, Reply } from "lucide-react"
import React, { forwardRef, useMemo, useRef, useState } from "react"
import DynamicTextArea from "react-textarea-autosize"
import Thumbnails from "@/components/common/Thumbnails"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { cn } from "@/lib/utils"
import { CheckpointsServiceClient, FileServiceClient } from "@/services/grpc-client"
import { highlightText } from "./task-header/Highlights"

const USER_CONTEXT_BLOCK_RE = /^\s*\[context\]\s*\n>\s*([\s\S]*?)\s*\n\[\/context\]\s*\n*([\s\S]*)$/
const USER_CODE_REF_RE = /^([^\s|]+:\d+)\s*\|\s*([+\- ]?)(.*)$/

function parseUserSteeringContext(raw?: string): { quote?: string; codeLoc?: string; codePrefix?: string; codeSnippet?: string; body: string } {
	if (!raw) return { body: "" }
	const match = USER_CONTEXT_BLOCK_RE.exec(raw)
	if (!match) return { body: raw }
	const quote = match[1]!.trim()
	const body = match[2]!.trim()
	const codeMatch = USER_CODE_REF_RE.exec(quote)
	if (codeMatch) {
		return {
			quote,
			codeLoc: codeMatch[1],
			codePrefix: codeMatch[2],
			codeSnippet: codeMatch[3],
			body,
		}
	}
	return { quote, body }
}

interface UserMessageProps {
	text?: string
	files?: string[]
	images?: string[]
	messageTs?: number // Timestamp for the message, needed for checkpoint restore
	sendMessageFromChatRow?: (text: string, images: string[], files: string[]) => void
}

const UserMessage: React.FC<UserMessageProps> = ({ text, images, files, messageTs, sendMessageFromChatRow }) => {
	const [isEditing, setIsEditing] = useState(false)
	const [editedText, setEditedText] = useState(text || "")
	const textAreaRef = useRef<HTMLTextAreaElement>(null)
	const { checkpointManagerErrorMessage } = useExtensionState()

	const parsedContext = useMemo(() => parseUserSteeringContext(editedText || text), [editedText, text])
	const highlightedText = useMemo(() => highlightText(parsedContext.body), [parsedContext.body])

	// Create refs for the buttons to check in the blur handler
	const restoreAllButtonRef = useRef<HTMLButtonElement>(null)
	const restoreChatButtonRef = useRef<HTMLButtonElement>(null)
	const restoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

	React.useEffect(() => {
		if (!isEditing) {
			setEditedText(text || "")
		}
	}, [text, isEditing])

	React.useEffect(() => {
		return () => {
			if (restoreTimerRef.current !== null) {
				clearTimeout(restoreTimerRef.current)
				restoreTimerRef.current = null
			}
		}
	}, [])

	const handleClick = () => {
		if (!isEditing) {
			setIsEditing(true)
		}
	}

	// Select all text when entering edit mode
	React.useEffect(() => {
		if (isEditing && textAreaRef.current) {
			textAreaRef.current.select()
		}
	}, [isEditing])

	const handleRestoreWorkspace = async (type: DietCodeCheckpointRestore) => {
		const delay = type === "task" ? 500 : 1000 // Delay for task and workspace restore
		setIsEditing(false)

		if (text === editedText) {
			return
		}

		try {
			await CheckpointsServiceClient.checkpointRestore(
				CheckpointRestoreRequest.create({
					number: messageTs,
					restoreType: type,
					offset: 1,
				}),
			)

			if (restoreTimerRef.current !== null) {
				clearTimeout(restoreTimerRef.current)
			}
			restoreTimerRef.current = setTimeout(() => {
				restoreTimerRef.current = null
				sendMessageFromChatRow?.(editedText, images || [], files || [])
			}, delay)
		} catch (err) {
			console.error("Checkpoint restore error:", err)
		}
	}

	const handleBlur = (e: React.FocusEvent<HTMLTextAreaElement>) => {
		// Check if focus is moving to one of our button elements
		if (e.relatedTarget === restoreAllButtonRef.current || e.relatedTarget === restoreChatButtonRef.current) {
			// Don't close edit mode if focus is moving to one of our buttons
			return
		}

		// Otherwise, close edit mode and discard unsent draft
		setEditedText(text || "")
		setIsEditing(false)
	}

	const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Escape") {
			e.stopPropagation()
			setEditedText(text || "")
			setIsEditing(false)
		} else if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !checkpointManagerErrorMessage) {
			e.preventDefault()
			handleRestoreWorkspace("taskAndWorkspace")
		} else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
			e.preventDefault()
			handleRestoreWorkspace("task")
		}
	}

	const handleKeyDownContainer = (e: React.KeyboardEvent) => {
		if (isEditing || e.target !== e.currentTarget) {
			return
		}
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault()
			handleClick()
		}
	}

	return (
		<div
			className={cn(
				"px-3 py-2.5 my-2 rounded-lg border border-border/40 break-words",
				isEditing ? "bg-input-background" : "bg-[var(--vscode-button-background)] text-[var(--vscode-button-foreground)]",
			)}
			onClick={handleClick}
			onKeyDown={handleKeyDownContainer}
			role="button"
			style={{
				whiteSpace: "pre-line",
			}}
			tabIndex={isEditing ? -1 : 0}>
			{isEditing ? (
				<>
					<DynamicTextArea
						autoFocus
						onBlur={(e) => handleBlur(e)}
						onChange={(e) => setEditedText(e.target.value)}
						onKeyDown={handleKeyDown}
						ref={textAreaRef}
						style={{
							width: "100%",
							backgroundColor: "var(--vscode-input-background)",
							color: "var(--vscode-input-foreground)",
							borderColor: "var(--vscode-input-border)",
							border: "1px solid",
							borderRadius: "2px",
							padding: "6px",
							fontFamily: "inherit",
							fontSize: "inherit",
							lineHeight: "inherit",
							boxSizing: "border-box",
							resize: "none",
							overflowX: "hidden",
							overflowY: "scroll",
							scrollbarWidth: "none",
						}}
						value={editedText}
					/>
					<div style={{ display: "flex", gap: "8px", marginTop: "8px", justifyContent: "flex-end" }}>
						{!checkpointManagerErrorMessage && (
							<RestoreButton
								isPrimary={false}
								label="Undo files & resend"
								onClick={handleRestoreWorkspace}
								ref={restoreAllButtonRef}
								title="Undo file changes and resend your edited message"
								type="taskAndWorkspace"
							/>
						)}
						<RestoreButton
							isPrimary={true}
							label="Resend"
							onClick={handleRestoreWorkspace}
							ref={restoreChatButtonRef}
							title="Resend your edited message from this point"
							type="task"
						/>
					</div>
				</>
			) : (
				<div className="flex flex-col gap-1.5">
					{parsedContext.quote && (
						<div
							className="flex items-start gap-1.5 rounded-md px-2 py-1 bg-black/15 dark:bg-black/25 border border-white/15 text-xs"
							data-testid="user-message-context-pill"
							onClick={(e) => {
								if (parsedContext.codeLoc) {
									e.stopPropagation()
									FileServiceClient.openFileRelativePath(
										StringRequest.create({ value: parsedContext.codeLoc }),
									).catch(() => undefined)
								}
							}}>
							{parsedContext.codeLoc ? (
								<FileCode2 aria-hidden className="size-3.5 shrink-0 mt-0.5 opacity-85" />
							) : (
								<Reply aria-hidden className="size-3 shrink-0 mt-0.5 opacity-80" />
							)}
							{parsedContext.codeLoc ? (
								<div className="min-w-0 flex-1 flex flex-col gap-0.5">
									<span
										className="font-mono text-[10px] font-semibold underline decoration-white/40 cursor-pointer truncate"
										data-testid="user-message-code-loc"
										title={`Open ${parsedContext.codeLoc}`}>
										{parsedContext.codeLoc}
									</span>
									<code className="font-mono text-[11px] opacity-90 truncate bg-transparent">
										{parsedContext.codePrefix}
										{parsedContext.codeSnippet}
									</code>
								</div>
							) : (
								<span className="text-[11px] opacity-90 line-clamp-2 min-w-0 flex-1">{parsedContext.quote}</span>
							)}
						</div>
					)}
					<span className="text-sm" style={{ display: "block" }}>
						{highlightedText}
					</span>
				</div>
			)}
			{((images && images.length > 0) || (files && files.length > 0)) && (
				<Thumbnails files={files ?? []} images={images ?? []} style={{ marginTop: "8px" }} />
			)}
		</div>
	)
}

// Reusable button component for restore actions
interface RestoreButtonProps {
	type: DietCodeCheckpointRestore
	label: string
	isPrimary: boolean
	onClick: (type: DietCodeCheckpointRestore) => void
	title?: string
}

const RestoreButton = forwardRef<HTMLButtonElement, RestoreButtonProps>(({ type, label, isPrimary, onClick, title }, ref) => {
	const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
		e.stopPropagation()
		onClick(type)
	}

	return (
		<button
			onClick={handleClick}
			ref={ref}
			style={{
				backgroundColor: isPrimary
					? "var(--vscode-button-background)"
					: "var(--vscode-button-secondaryBackground, var(--vscode-descriptionForeground))",
				color: isPrimary
					? "var(--vscode-button-foreground)"
					: "var(--vscode-button-secondaryForeground, var(--vscode-foreground))",
				border: "none",
				padding: "4px 8px",
				borderRadius: "2px",
				fontSize: "9px",
				cursor: "pointer",
			}}
			title={title}
			type="button">
			{label}
		</button>
	)
})

export default UserMessage
