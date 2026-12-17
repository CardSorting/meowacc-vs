/** [LAYER: UI] */
import { StringRequest } from "@shared/proto/dietcode/common"
import { FileSearchRequest, FileSearchType } from "@shared/proto/dietcode/file"
import type React from "react"
import { forwardRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import DynamicTextArea from "react-textarea-autosize"
import ContextMenu from "@/components/chat/ContextMenu"
import SlashCommandMenu from "@/components/chat/SlashCommandMenu"
import Thumbnails from "@/components/common/Thumbnails"
import {
	getUnsupportedProvider,
	normalizeApiConfiguration,
} from "@/components/settings/utils/providerUtils"
import { Icon } from "@/components/ui/icons"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { cn } from "@/lib/utils"
import { FileServiceClient } from "@/services/grpc-client"
import {
	ContextMenuOptionType,
	getContextMenuOptionIndex,
	insertMention,
	insertMentionDirectly,
	type SearchResult,
	shouldShowContextMenu,
} from "@/utils/context-mentions"
import {
	insertSlashCommand,
	type SlashCommand,
	shouldShowSlashCommandsMenu,
} from "@/utils/slash-commands"
import { buildTranscriptionContextPrompt, insertTranscriptAtCursor } from "@/utils/speechToText"
import { ChatInputActions } from "./ChatInputActions"
import { useChatTextAreaHandlers } from "./useChatTextAreaHandlers"
import { useSpeechToText } from "./useSpeechToText"
import { VoiceInputBar, VoiceToggleButton } from "./VoiceInputBar"


// Set to "File" option by default
const DEFAULT_CONTEXT_MENU_OPTION = getContextMenuOptionIndex(ContextMenuOptionType.File)

interface ChatTextAreaProps {
	inputValue: string
	activeQuote: string | null
	setInputValue: (value: string) => void
	sendingDisabled: boolean
	placeholderText: string
	selectedFiles: string[]
	selectedImages: string[]
	setSelectedImages: React.Dispatch<React.SetStateAction<string[]>>
	setSelectedFiles: React.Dispatch<React.SetStateAction<string[]>>
	onSend: (value?: string) => void
	onSelectFilesAndImages: () => void
	shouldDisableFilesAndImages: boolean
	onHeightChange?: (height: number) => void
	onFocusChange?: (isFocused: boolean) => void
	isSteeringMode?: boolean
}

interface GitCommit {
	type: ContextMenuOptionType.Git
	value: string
	label: string
	description: string
}

const ChatTextArea = forwardRef<HTMLTextAreaElement, ChatTextAreaProps>(
	(
		{
			inputValue,
			setInputValue,
			sendingDisabled,
			placeholderText,
			selectedFiles,
			selectedImages,
			setSelectedImages,
			setSelectedFiles,
			onSend,
			onSelectFilesAndImages,
			shouldDisableFilesAndImages,
			onHeightChange,
			onFocusChange,
			isSteeringMode = false,
		},
		ref,
	) => {
		const {
			mode,
			apiConfiguration,
			localWorkflowToggles,
			globalWorkflowToggles,
			remoteWorkflowToggles,
			remoteConfigSettings,
			navigateToSettings,
			mcpServers,
		} = useExtensionState()
		const [isDraggingOver, setIsDraggingOver] = useState(false)
		const [isInputFocused, setIsInputFocused] = useState(false)
		const [gitCommits, setGitCommits] = useState<GitCommit[]>([])
		const [showSlashCommandsMenu, setShowSlashCommandsMenu] = useState(false)
		const [selectedSlashCommandsIndex, setSelectedSlashCommandsIndex] = useState(0)
		const [slashCommandsQuery, setSlashCommandsQuery] = useState("")
		const slashCommandsMenuContainerRef = useRef<HTMLDivElement>(null)

		const [showContextMenu, setShowContextMenu] = useState(false)
		const [cursorPosition, setCursorPosition] = useState(0)
		const [searchQuery, setSearchQuery] = useState("")
		const textAreaRef = useRef<HTMLTextAreaElement | null>(null)
		const [isMouseDownOnMenu, setIsMouseDownOnMenu] = useState(false)
		const [selectedMenuIndex, setSelectedMenuIndex] = useState(-1)
		const [selectedType, setSelectedType] = useState<ContextMenuOptionType | null>(null)
		const [justDeletedSpaceAfterMention, setJustDeletedSpaceAfterMention] = useState(false)
		const [justDeletedSpaceAfterSlashCommand, setJustDeletedSpaceAfterSlashCommand] = useState(false)
		const [intendedCursorPosition, setIntendedCursorPosition] = useState<number | null>(null)
		const contextMenuContainerRef = useRef<HTMLDivElement>(null)

		const [pendingInsertions, setPendingInsertions] = useState<string[]>([])
		const _shiftHoldTimerRef = useRef<NodeJS.Timeout | null>(null)
		const [showUnsupportedFileError, setShowUnsupportedFileError] = useState(false)
		const unsupportedFileTimerRef = useRef<NodeJS.Timeout | null>(null)
		const [showDimensionError, setShowDimensionError] = useState(false)
		const dimensionErrorTimerRef = useRef<NodeJS.Timeout | null>(null)

		const [fileSearchResults, setFileSearchResults] = useState<SearchResult[]>([])
		const [searchLoading, setSearchLoading] = useState(false)

		// Fetch git commits when Git is selected or when typing a hash
		useEffect(() => {
			if (selectedType === ContextMenuOptionType.Git || /^[a-f0-9]+$/i.test(searchQuery)) {
				FileServiceClient.searchCommits(StringRequest.create({ value: searchQuery || "" }))
					.then((response) => {
						if (response.commits) {
							const commits: GitCommit[] = response.commits.map(
								(commit: { hash: string; shortHash: string; subject: string; author: string; date: string }) => ({
									type: ContextMenuOptionType.Git,
									value: commit.hash,
									label: commit.subject,
									description: `${commit.shortHash} by ${commit.author} on ${commit.date}`,
								}),
							)
							setGitCommits(commits)
						}
					})
					.catch((error) => {
						console.error("Error searching commits:", error)
					})
			}
		}, [selectedType, searchQuery])

		const queryItems = useMemo(() => {
			return [
				{ type: ContextMenuOptionType.Problems, value: "problems" },
				{ type: ContextMenuOptionType.Terminal, value: "terminal" },
				...gitCommits,
			]
		}, [gitCommits])

		useEffect(() => {
			const handleClickOutside = (event: MouseEvent) => {
				if (contextMenuContainerRef.current && !contextMenuContainerRef.current.contains(event.target as Node)) {
					setShowContextMenu(false)
				}
			}

			if (showContextMenu) {
				document.addEventListener("mousedown", handleClickOutside)
			}

			return () => {
				document.removeEventListener("mousedown", handleClickOutside)
			}
		}, [showContextMenu])

		useEffect(() => {
			const handleClickOutsideSlashMenu = (event: MouseEvent) => {
				if (
					slashCommandsMenuContainerRef.current &&
					!slashCommandsMenuContainerRef.current.contains(event.target as Node)
				) {
					setShowSlashCommandsMenu(false)
				}
			}

			if (showSlashCommandsMenu) {
				document.addEventListener("mousedown", handleClickOutsideSlashMenu)
			}

			return () => {
				document.removeEventListener("mousedown", handleClickOutsideSlashMenu)
			}
		}, [showSlashCommandsMenu])

		const handleMentionSelect = useCallback(
			(type: ContextMenuOptionType, value?: string) => {
				if (type === ContextMenuOptionType.NoResults) {
					return
				}

				if (
					type === ContextMenuOptionType.File ||
					type === ContextMenuOptionType.Folder ||
					type === ContextMenuOptionType.Git
				) {
					if (!value) {
						setSelectedType(type)
						setSearchQuery("")
						setSelectedMenuIndex(0)

						// Trigger search with the selected type
						if (type === ContextMenuOptionType.File || type === ContextMenuOptionType.Folder) {
							setSearchLoading(true)

							// Map ContextMenuOptionType to FileSearchType enum
							let searchType: FileSearchType | undefined
							if (type === ContextMenuOptionType.File) {
								searchType = FileSearchType.FILE
							} else if (type === ContextMenuOptionType.Folder) {
								searchType = FileSearchType.FOLDER
							}

							FileServiceClient.searchFiles(
								FileSearchRequest.create({
									query: "",
									mentionsRequestId: "",
									selectedType: searchType,
								}),
							)
								.then((results) => {
									setFileSearchResults((results.results || []) as SearchResult[])
									setSearchLoading(false)
								})
								.catch((error) => {
									console.error("Error searching files:", error)
									setFileSearchResults([])
									setSearchLoading(false)
								})
						}
						return
					}
				}

				setShowContextMenu(false)
				setSelectedType(null)
				const queryLength = searchQuery.length
				setSearchQuery("")

				if (textAreaRef.current) {
					let insertValue = value || ""
					if (type === ContextMenuOptionType.URL) {
						insertValue = value || ""
					} else if (type === ContextMenuOptionType.File || type === ContextMenuOptionType.Folder) {
						insertValue = value || ""
					} else if (type === ContextMenuOptionType.Problems) {
						insertValue = "problems"
					} else if (type === ContextMenuOptionType.Terminal) {
						insertValue = "terminal"
					} else if (type === ContextMenuOptionType.Git) {
						insertValue = value || ""
					}

					const { newValue, mentionIndex } = insertMention(
						textAreaRef.current.value,
						cursorPosition,
						insertValue,
						queryLength,
					)

					setInputValue(newValue)
					const newCursorPosition = newValue.indexOf(" ", mentionIndex + insertValue.length) + 1
					setCursorPosition(newCursorPosition)
					setIntendedCursorPosition(newCursorPosition)
					// textAreaRef.current.focus()

					// scroll to cursor
					setTimeout(() => {
						if (textAreaRef.current) {
							textAreaRef.current.blur()
							textAreaRef.current.focus()
						}
					}, 0)
				}
			},
			[setInputValue, cursorPosition, searchQuery],
		)

		const handleSlashCommandsSelect = useCallback(
			(command: SlashCommand) => {
				setShowSlashCommandsMenu(false)
				const queryLength = slashCommandsQuery.length
				setSlashCommandsQuery("")

				if (textAreaRef.current) {
					const { newValue, commandIndex } = insertSlashCommand(
						textAreaRef.current.value,
						command.name,
						queryLength,
						cursorPosition,
					)
					const newCursorPosition = newValue.indexOf(" ", commandIndex + 1 + command.name.length) + 1

					setInputValue(newValue)
					setCursorPosition(newCursorPosition)
					setIntendedCursorPosition(newCursorPosition)

					setTimeout(() => {
						if (textAreaRef.current) {
							textAreaRef.current.blur()
							textAreaRef.current.focus()
						}
					}, 0)
				}
			},
			[setInputValue, slashCommandsQuery, cursorPosition],
		)

		// Effect to set cursor position after state updates
		useLayoutEffect(() => {
			if (intendedCursorPosition !== null && textAreaRef.current) {
				textAreaRef.current.setSelectionRange(intendedCursorPosition, intendedCursorPosition)
				setIntendedCursorPosition(null) // Reset the state after applying
			}
		}, [intendedCursorPosition])

		useEffect(() => {
			if (pendingInsertions.length === 0 || !textAreaRef.current) {
				return
			}

			const path = pendingInsertions[0]
			const currentTextArea = textAreaRef.current
			const currentValue = currentTextArea.value
			const currentCursorPos =
				intendedCursorPosition ??
				(currentTextArea.selectionStart >= 0 ? currentTextArea.selectionStart : currentValue.length)

			const { newValue, mentionIndex } = insertMentionDirectly(currentValue, currentCursorPos, path)

			setInputValue(newValue)

			const newCursorPosition = mentionIndex + path.length + 2
			setIntendedCursorPosition(newCursorPosition)

			setPendingInsertions((prev) => prev.slice(1))
		}, [pendingInsertions, setInputValue, intendedCursorPosition])

		const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null)

		const currentSearchQueryRef = useRef<string>("")

		const handleInputChange = useCallback(
			(e: React.ChangeEvent<HTMLTextAreaElement>) => {
				const newValue = e.target.value
				const newCursorPosition = e.target.selectionStart
				setInputValue(newValue)
				setCursorPosition(newCursorPosition)
				let showMenu = shouldShowContextMenu(newValue, newCursorPosition)
				const showSlashCommandsMenu = shouldShowSlashCommandsMenu(newValue, newCursorPosition)

				// we do not allow both menus to be shown at the same time
				// the slash commands menu has precedence bc its a narrower component
				if (showSlashCommandsMenu) {
					showMenu = false
				}

				setShowSlashCommandsMenu(showSlashCommandsMenu)
				setShowContextMenu(showMenu)

				if (showSlashCommandsMenu) {
					// Find the slash nearest to cursor (before cursor position)
					const beforeCursor = newValue.slice(0, newCursorPosition)
					const slashIndex = beforeCursor.lastIndexOf("/")
					const query = newValue.slice(slashIndex + 1, newCursorPosition)
					setSlashCommandsQuery(query)
					setSelectedSlashCommandsIndex(0)
				} else {
					setSlashCommandsQuery("")
					setSelectedSlashCommandsIndex(0)
				}

				if (showMenu) {
					const lastAtIndex = newValue.lastIndexOf("@", newCursorPosition - 1)
					const query = newValue.slice(lastAtIndex + 1, newCursorPosition)
					setSearchQuery(query)
					currentSearchQueryRef.current = query

					if (query.length > 0) {
						setSelectedMenuIndex(0)

						// Clear any existing timeout
						if (searchTimeoutRef.current) {
							clearTimeout(searchTimeoutRef.current)
						}

						setSearchLoading(true)

						const searchType =
							selectedType === ContextMenuOptionType.File
								? FileSearchType.FILE
								: selectedType === ContextMenuOptionType.Folder
									? FileSearchType.FOLDER
									: undefined

						// Parse workspace hint from query (e.g., "@frontend:/filename")
						let workspaceHint: string | undefined
						let searchQuery = query
						const workspaceHintMatch = query.match(/^([\w-]+):\/(.*)$/)
						if (workspaceHintMatch) {
							workspaceHint = workspaceHintMatch[1]
							searchQuery = workspaceHintMatch[2]
						}

						// Set a timeout to debounce the search requests
						searchTimeoutRef.current = setTimeout(() => {
							FileServiceClient.searchFiles(
								FileSearchRequest.create({
									query: searchQuery,
									mentionsRequestId: query,
									selectedType: searchType,
									workspaceHint: workspaceHint,
								}),
							)
								.then((results) => {
									setFileSearchResults((results.results || []) as SearchResult[])
									setSearchLoading(false)
								})
								.catch((error) => {
									console.error("Error searching files:", error)
									setFileSearchResults([])
									setSearchLoading(false)
								})
						}, 200) // 200ms debounce
					} else {
						setSelectedMenuIndex(DEFAULT_CONTEXT_MENU_OPTION)
					}
				} else {
					setSearchQuery("")
					setSelectedMenuIndex(-1)
					setFileSearchResults([])
				}
			},
			[setInputValue, selectedType],
		)

		useEffect(() => {
			if (!showContextMenu) {
				setSelectedType(null)
			}
		}, [showContextMenu])

		const handleBlur = useCallback(() => {
			// Only hide the context menu if the user didn't click on it
			if (!isMouseDownOnMenu) {
				setShowContextMenu(false)
				setShowSlashCommandsMenu(false)
			}
			onFocusChange?.(false)
			setIsInputFocused(false)
		}, [isMouseDownOnMenu, onFocusChange])

		const handleMenuMouseDown = useCallback(() => {
			setIsMouseDownOnMenu(true)
		}, [])

		const updateCursorPosition = useCallback(() => {
			if (textAreaRef.current) {
				setCursorPosition(textAreaRef.current.selectionStart)
			}
		}, [])

		const handleKeyUp = useCallback(
			(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
				if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
					updateCursorPosition()
				}
			},
			[updateCursorPosition],
		)

		const handleContextButtonClick = useCallback(() => {
			// Focus the textarea first
			textAreaRef.current?.focus()

			// If input is empty, just insert @
			if (!inputValue.trim()) {
				const event = {
					target: {
						value: "@",
						selectionStart: 1,
					},
				} as React.ChangeEvent<HTMLTextAreaElement>
				handleInputChange(event)
				return
			}

			// If input ends with space or is empty, just append @
			if (inputValue.endsWith(" ")) {
				const event = {
					target: {
						value: `${inputValue}@`,
						selectionStart: inputValue.length + 1,
					},
				} as React.ChangeEvent<HTMLTextAreaElement>
				handleInputChange(event)
				return
			}

			// Otherwise add space then @
			const event = {
				target: {
					value: `${inputValue} @`,
					selectionStart: inputValue.length + 2,
				},
			} as React.ChangeEvent<HTMLTextAreaElement>
			handleInputChange(event)
		}, [inputValue, handleInputChange])

		const handleModelButtonClick = () => {
			navigateToSettings("api-config")
		}

		// Get model display name
		const modelDisplayName = useMemo(() => {
			if (!apiConfiguration) {
				return "unknown"
			}
			const unavailableProvider = getUnsupportedProvider(apiConfiguration, mode)
			if (unavailableProvider) return `${unavailableProvider}: unavailable`
			const { selectedProvider, selectedModelId } = normalizeApiConfiguration(apiConfiguration, mode)
			return `${selectedProvider}:${selectedModelId}`
		}, [apiConfiguration, mode])

		const [voiceUndoSnapshot, setVoiceUndoSnapshot] = useState<{ prevValue: string; prevCursor: number } | null>(null)
		const voiceContextPrompt = useMemo(
			() => buildTranscriptionContextPrompt(inputValue, selectedFiles),
			[inputValue, selectedFiles],
		)

		const handleVoiceTranscript = useCallback(
			(transcript: string) => {
				const el = textAreaRef.current
				const selStart = el?.selectionStart ?? cursorPosition
				const selEnd = el?.selectionEnd ?? selStart
				setVoiceUndoSnapshot({ prevValue: inputValue, prevCursor: selStart })
				const { nextValue, nextCursor } = insertTranscriptAtCursor(inputValue, transcript, selStart, selEnd)
				setInputValue(nextValue)
				setCursorPosition(nextCursor)
				setIntendedCursorPosition(nextCursor)
				if (el) {
					el.focus()
				}
			},
			[cursorPosition, inputValue, setInputValue],
		)

		const handleUndoVoiceTranscript = useCallback(() => {
			if (!voiceUndoSnapshot) return
			setInputValue(voiceUndoSnapshot.prevValue)
			setCursorPosition(voiceUndoSnapshot.prevCursor)
			setIntendedCursorPosition(voiceUndoSnapshot.prevCursor)
			setVoiceUndoSnapshot(null)
			textAreaRef.current?.focus()
		}, [setInputValue, voiceUndoSnapshot])

		const speech = useSpeechToText({
			onTranscript: handleVoiceTranscript,
			contextPrompt: voiceContextPrompt,
			disabled: sendingDisabled,
		})

		// Global Alt+Shift+V toggles voice input; capture-phase Escape cancels active recording without cancelling the agent
		useEffect(() => {
			const onWindowKeyDown = (event: KeyboardEvent) => {
				if (event.key === "Escape" && (speech.status === "recording" || speech.status === "transcribing")) {
					event.preventDefault()
					event.stopPropagation()
					speech.cancelRecording()
					return
				}
				if (
					event.altKey &&
					event.shiftKey &&
					!event.ctrlKey &&
					!event.metaKey &&
					event.key.toLowerCase() === "v" &&
					!sendingDisabled
				) {
					event.preventDefault()
					speech.toggleRecording()
				}
			}
			window.addEventListener("keydown", onWindowKeyDown, true)
			return () => window.removeEventListener("keydown", onWindowKeyDown, true)
		}, [sendingDisabled, speech])

		// Function to show error message for unsupported files for drag and drop
		const { handlePaste, handleDragEnter, onDragOver, handleDragLeave, onDrop, handleKeyDown } = useChatTextAreaHandlers({
			inputValue, setInputValue, sendingDisabled, selectedImages, setSelectedImages, selectedFiles,
			shouldDisableFilesAndImages, onSend, textAreaRef, cursorPosition, setCursorPosition,
			setIntendedCursorPosition, isDraggingOver, setIsDraggingOver, setShowUnsupportedFileError,
			unsupportedFileTimerRef, setShowDimensionError, dimensionErrorTimerRef, showSlashCommandsMenu,
			setShowSlashCommandsMenu, slashCommandsQuery, setSlashCommandsQuery, selectedSlashCommandsIndex,
			setSelectedSlashCommandsIndex, handleSlashCommandsSelect, showContextMenu, setShowContextMenu,
			searchQuery, setSearchQuery, selectedMenuIndex, setSelectedMenuIndex, selectedType, setSelectedType,
			handleMentionSelect, queryItems, fileSearchResults, justDeletedSpaceAfterMention,
			setJustDeletedSpaceAfterMention, justDeletedSpaceAfterSlashCommand,
			setJustDeletedSpaceAfterSlashCommand, localWorkflowToggles, globalWorkflowToggles,
			remoteWorkflowToggles, remoteConfigSettings, mcpServers, setPendingInsertions,
		})

		return (
			<div>
				<div
					className="px-2.5 pt-1.5 pb-1.5 flex flex-col gap-1.5"
					onDragEnter={handleDragEnter}
					onDragLeave={handleDragLeave}
					onDragOver={onDragOver}
					onDrop={onDrop}
					role="presentation">
					<div
						className={cn(
							"chat-input-shell relative rounded-xl border border-[var(--vscode-input-border)] bg-[var(--vscode-input-background)] transition-colors duration-200",
							speech.status === "recording" && "border-red-500/55 shadow-[0_0_0_1px_rgba(239,68,68,0.18)]",
							isDraggingOver &&
								!showUnsupportedFileError &&
								"ring-2 ring-[var(--vscode-focusBorder)] border-transparent",
							isSteeringMode && !isDraggingOver && speech.status !== "recording" && "border-lumi-cyan/45",
							isInputFocused &&
								speech.status !== "recording" &&
								(isSteeringMode
									? "border-lumi-cyan/75 shadow-[0_0_0_1px_rgba(107,181,201,0.18)]"
									: "border-[color-mix(in_srgb,var(--vscode-focusBorder)_45%,var(--vscode-input-border))]"),
						)}>
						<VoiceInputBar
							audioLevel={speech.audioLevel}
							canRetry={speech.canRetry}
							canUndo={Boolean(voiceUndoSnapshot)}
							captureMode={speech.captureMode}
							elapsedMs={speech.elapsedMs}
							error={speech.error}
							hostBackend={speech.hostBackend}
							interimText={speech.interimText}
							justTranscribed={speech.justTranscribed}
							onCancel={speech.cancelRecording}
							onDismissError={speech.dismissError}
							onRetry={() => void speech.retryTranscription()}
							onStop={speech.stopRecording}
							onUndo={handleUndoVoiceTranscript}
							status={speech.status}
						/>
						{showDimensionError && (
							<div className="mx-3 mt-2 px-2 py-1 text-error text-xs border border-error rounded-md">
								Image dimensions exceed 7500px
							</div>
						)}
						{showUnsupportedFileError && (
							<div className="mx-3 mt-2 px-2 py-1 text-error text-xs border border-error rounded-md">
								Files other than images are currently disabled
							</div>
						)}
						{showSlashCommandsMenu && (
							<div className="px-1" ref={slashCommandsMenuContainerRef}>
								<SlashCommandMenu
									globalWorkflowToggles={globalWorkflowToggles}
									localWorkflowToggles={localWorkflowToggles}
									mcpServers={mcpServers}
									onMouseDown={handleMenuMouseDown}
									onSelect={handleSlashCommandsSelect}
									query={slashCommandsQuery}
									remoteWorkflows={remoteConfigSettings?.remoteGlobalWorkflows}
									remoteWorkflowToggles={remoteWorkflowToggles}
									selectedIndex={selectedSlashCommandsIndex}
									setSelectedIndex={setSelectedSlashCommandsIndex}
								/>
							</div>
						)}

						{showContextMenu && (
							<div className="px-1" ref={contextMenuContainerRef}>
								<ContextMenu
									dynamicSearchResults={fileSearchResults}
									isLoading={searchLoading}
									onMouseDown={handleMenuMouseDown}
									onSelect={handleMentionSelect}
									queryItems={queryItems}
									searchQuery={searchQuery}
									selectedIndex={selectedMenuIndex}
									selectedType={selectedType}
									setSelectedIndex={setSelectedMenuIndex}
								/>
							</div>
						)}
						<div className="flex items-end gap-1.5 px-2 py-1.5 min-w-0">
							<DynamicTextArea
								autoFocus={true}
								className={cn(
									"chat-input-textarea flex-1 min-w-0 resize-none border-0 bg-transparent shadow-none focus:outline-none focus:ring-0",
									showContextMenu || showSlashCommandsMenu ? "min-h-[40px]" : "min-h-[48px]",
									"px-1 py-0.5",
								)}
								data-testid="chat-input"
								maxRows={8}
								minRows={1}
								onBlur={handleBlur}
								onChange={handleInputChange}
								onFocus={() => {
									setIsInputFocused(true)
									onFocusChange?.(true)
								}}
								onHeightChange={onHeightChange}
								onKeyDown={handleKeyDown}
								onKeyUp={handleKeyUp}
								onMouseUp={updateCursorPosition}
								onPaste={handlePaste}
								onSelect={updateCursorPosition}
								placeholder={showUnsupportedFileError || showDimensionError ? "" : placeholderText}
								ref={(el) => {
									if (typeof ref === "function") {
										ref(el)
									} else if (ref) {
										ref.current = el
									}
									textAreaRef.current = el
								}}
								value={inputValue}
							/>
							<VoiceToggleButton
								disabled={sendingDisabled}
								onToggle={speech.toggleRecording}
								status={speech.status}
							/>
							<button
								aria-label={isSteeringMode ? "Steer agent" : "Send message"}
								className={cn(
									"flex items-center justify-center size-8 shrink-0 rounded-full transition-colors mb-0.5",
									sendingDisabled
										? "opacity-40 cursor-not-allowed text-muted-foreground"
										: isSteeringMode
											? "bg-lumi-cyan text-background hover:opacity-90 cursor-pointer"
											: "bg-lumi text-lumi-foreground hover:opacity-90 cursor-pointer",
								)}
								data-testid="send-button"
								disabled={sendingDisabled}
								onClick={() => {
									if (!sendingDisabled) {
										onSend()
									}
								}}
								title={isSteeringMode ? "Steer LUMI mid-turn (Enter)" : "Send (Enter)"}
								type="button">
								<Icon className="[svg]:size-4" name="send" size={16} />
							</button>
						</div>
					</div>
					{(selectedImages.length > 0 || selectedFiles.length > 0) && (
						<Thumbnails
							files={selectedFiles}
							images={selectedImages}
							setFiles={setSelectedFiles}
							setImages={setSelectedImages}
						/>
					)}
				</div>
				<div className="px-2.5 pb-1.5">
					<ChatInputActions
						attachDisabled={shouldDisableFilesAndImages}
						isSteeringMode={isSteeringMode}
						modelDisplayName={modelDisplayName}
						onAttachClick={() => {
							if (!shouldDisableFilesAndImages) {
								onSelectFilesAndImages()
							}
						}}
						onContextClick={handleContextButtonClick}
						onModelClick={handleModelButtonClick}
					/>
				</div>
			</div>
		)
	},
)

export default ChatTextArea
