/** [LAYER: UI] */
import { mentionRegex } from "@shared/context-mentions"
import type React from "react"
import { useCallback } from "react"
import {
	ContextMenuOptionType,
	getContextMenuOptionIndex,
	getContextMenuOptions,
	removeMention,
	type SearchResult,
} from "@/utils/context-mentions"
import { isSafari } from "@/utils/platformUtils"
import {
	getMatchingSlashCommands,
	removeSlashCommand,
	type SlashCommand,
	slashCommandDeleteRegex,
} from "@/utils/slash-commands"

const DEFAULT_CONTEXT_MENU_OPTION = getContextMenuOptionIndex(ContextMenuOptionType.File)

interface UseChatTextAreaKeyDownParams {
	inputValue: string
	setInputValue: (value: string) => void
	sendingDisabled: boolean
	selectedImages: string[]
	selectedFiles: string[]
	onSend: (value?: string) => void
	textAreaRef: React.MutableRefObject<HTMLTextAreaElement | null>
	cursorPosition: number
	setCursorPosition: React.Dispatch<React.SetStateAction<number>>
	setIntendedCursorPosition: React.Dispatch<React.SetStateAction<number | null>>
	showSlashCommandsMenu: boolean
	setShowSlashCommandsMenu: React.Dispatch<React.SetStateAction<boolean>>
	slashCommandsQuery: string
	setSlashCommandsQuery: React.Dispatch<React.SetStateAction<string>>
	selectedSlashCommandsIndex: number
	setSelectedSlashCommandsIndex: React.Dispatch<React.SetStateAction<number>>
	handleSlashCommandsSelect: (command: SlashCommand) => void
	showContextMenu: boolean
	setShowContextMenu: React.Dispatch<React.SetStateAction<boolean>>
	searchQuery: string
	setSearchQuery: React.Dispatch<React.SetStateAction<string>>
	selectedMenuIndex: number
	setSelectedMenuIndex: React.Dispatch<React.SetStateAction<number>>
	selectedType: ContextMenuOptionType | null
	setSelectedType: React.Dispatch<React.SetStateAction<ContextMenuOptionType | null>>
	handleMentionSelect: (type: ContextMenuOptionType, value?: string) => void
	queryItems: any[]
	fileSearchResults: SearchResult[]
	justDeletedSpaceAfterMention: boolean
	setJustDeletedSpaceAfterMention: React.Dispatch<React.SetStateAction<boolean>>
	justDeletedSpaceAfterSlashCommand: boolean
	setJustDeletedSpaceAfterSlashCommand: React.Dispatch<React.SetStateAction<boolean>>
	localWorkflowToggles: Record<string, boolean>
	globalWorkflowToggles: Record<string, boolean>
	remoteWorkflowToggles?: Record<string, boolean>
	remoteConfigSettings?: any
	mcpServers: any[]
}

export function useChatTextAreaKeyDown(params: UseChatTextAreaKeyDownParams) {
	const {
		inputValue, setInputValue, sendingDisabled, selectedImages, selectedFiles, onSend, textAreaRef,
		cursorPosition, setCursorPosition, setIntendedCursorPosition, showSlashCommandsMenu,
		setShowSlashCommandsMenu, slashCommandsQuery, setSlashCommandsQuery, selectedSlashCommandsIndex,
		setSelectedSlashCommandsIndex, handleSlashCommandsSelect, showContextMenu, setShowContextMenu,
		searchQuery, setSearchQuery, selectedMenuIndex, setSelectedMenuIndex, selectedType, setSelectedType,
		handleMentionSelect, queryItems, fileSearchResults, justDeletedSpaceAfterMention,
		setJustDeletedSpaceAfterMention, justDeletedSpaceAfterSlashCommand,
		setJustDeletedSpaceAfterSlashCommand, localWorkflowToggles, globalWorkflowToggles,
		remoteWorkflowToggles, remoteConfigSettings, mcpServers,
	} = params

		const handleKeyDown = useCallback(
			(event: React.KeyboardEvent<HTMLTextAreaElement>) => {
				const isSelectAllShortcut =
					(event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "a"
				if (isSelectAllShortcut) {
					event.preventDefault()
					event.stopPropagation()
					const textArea = event.currentTarget
					textArea.setSelectionRange(0, textArea.value.length)
					setCursorPosition(0)
					return
				}

				if (showSlashCommandsMenu) {
					if (event.key === "Escape") {
						setShowSlashCommandsMenu(false)
						setSlashCommandsQuery("")
						return
					}

					if (event.key === "ArrowUp" || event.key === "ArrowDown") {
						event.preventDefault()
						setSelectedSlashCommandsIndex((prevIndex) => {
							const direction = event.key === "ArrowUp" ? -1 : 1
							// Get commands with workflow toggles
							const allCommands = getMatchingSlashCommands(
								slashCommandsQuery,
								localWorkflowToggles,
								globalWorkflowToggles,
								remoteWorkflowToggles,
								remoteConfigSettings?.remoteGlobalWorkflows,
								mcpServers,
							)

							if (allCommands.length === 0) {
								return prevIndex
							}

							// Calculate total command count
							const totalCommandCount = allCommands.length

							// Create wraparound navigation - moves from last item to first and vice versa
							const newIndex = (prevIndex + direction + totalCommandCount) % totalCommandCount
							return newIndex
						})
						return
					}

					if ((event.key === "Enter" || event.key === "Tab") && selectedSlashCommandsIndex !== -1) {
						event.preventDefault()
						const commands = getMatchingSlashCommands(
							slashCommandsQuery,
							localWorkflowToggles,
							globalWorkflowToggles,
							remoteWorkflowToggles,
							remoteConfigSettings?.remoteGlobalWorkflows,
							mcpServers,
						)
						if (commands.length > 0) {
							handleSlashCommandsSelect(commands[selectedSlashCommandsIndex])
						}
						return
					}
				}
				if (showContextMenu) {
					if (event.key === "Escape") {
						setShowContextMenu(false)
						setSelectedType(null)
						setSelectedMenuIndex(DEFAULT_CONTEXT_MENU_OPTION)
						setSearchQuery("")
						return
					}

					if (event.key === "ArrowUp" || event.key === "ArrowDown") {
						event.preventDefault()
						setSelectedMenuIndex((prevIndex) => {
							const direction = event.key === "ArrowUp" ? -1 : 1
							const options = getContextMenuOptions(searchQuery, selectedType, queryItems, fileSearchResults)
							const optionsLength = options.length

							if (optionsLength === 0) {
								return prevIndex
							}

							// Find selectable options (non-URL types)
							const selectableOptions = options.filter(
								(option) =>
									option.type !== ContextMenuOptionType.URL && option.type !== ContextMenuOptionType.NoResults,
							)

							if (selectableOptions.length === 0) {
								return -1 // No selectable options
							}

							// Find the index of the next selectable option
							const currentSelectableIndex = selectableOptions.indexOf(options[prevIndex])

							const newSelectableIndex =
								(currentSelectableIndex + direction + selectableOptions.length) % selectableOptions.length

							// Find the index of the selected option in the original options array
							return options.indexOf(selectableOptions[newSelectableIndex])
						})
						return
					}
					if ((event.key === "Enter" || event.key === "Tab") && selectedMenuIndex !== -1) {
						event.preventDefault()
						const selectedOption = getContextMenuOptions(searchQuery, selectedType, queryItems, fileSearchResults)[
							selectedMenuIndex
						]
						if (
							selectedOption &&
							selectedOption.type !== ContextMenuOptionType.URL &&
							selectedOption.type !== ContextMenuOptionType.NoResults
						) {
							// Use label if it contains workspace prefix, otherwise use value
							const mentionValue = selectedOption.label?.includes(":") ? selectedOption.label : selectedOption.value
							handleMentionSelect(selectedOption.type, mentionValue)
						}
						return
					}
				}

				// Safari does not support InputEvent.isComposing (always false), so we need to fallback to keyCode === 229 for it
				const isComposing = isSafari ? event.nativeEvent.keyCode === 229 : (event.nativeEvent?.isComposing ?? false)
				if (event.key === "Enter" && !event.shiftKey && !isComposing) {
					event.preventDefault()

					if (!sendingDisabled) {
						onSend()
					}
				}

				if (event.key === "Backspace" && !isComposing) {
					const charBeforeCursor = inputValue[cursorPosition - 1]
					const charAfterCursor = inputValue[cursorPosition + 1]

					const charBeforeIsWhitespace =
						charBeforeCursor === " " || charBeforeCursor === "\n" || charBeforeCursor === "\r\n"
					const charAfterIsWhitespace =
						charAfterCursor === " " || charAfterCursor === "\n" || charAfterCursor === "\r\n"

					// Check if we're right after a space that follows a mention or slash command
					if (
						charBeforeIsWhitespace &&
						inputValue.slice(0, cursorPosition - 1).match(new RegExp(`${mentionRegex.source}$`))
					) {
						// File mention handling
						const newCursorPosition = cursorPosition - 1
						if (!charAfterIsWhitespace) {
							event.preventDefault()
							textAreaRef.current?.setSelectionRange(newCursorPosition, newCursorPosition)
							setCursorPosition(newCursorPosition)
						}
						setCursorPosition(newCursorPosition)
						setJustDeletedSpaceAfterMention(true)
						setJustDeletedSpaceAfterSlashCommand(false)
					} else if (charBeforeIsWhitespace && inputValue.slice(0, cursorPosition - 1).match(slashCommandDeleteRegex)) {
						// New slash command handling
						const newCursorPosition = cursorPosition - 1
						if (!charAfterIsWhitespace) {
							event.preventDefault()
							textAreaRef.current?.setSelectionRange(newCursorPosition, newCursorPosition)
							setCursorPosition(newCursorPosition)
						}
						setCursorPosition(newCursorPosition)
						setJustDeletedSpaceAfterSlashCommand(true)
						setJustDeletedSpaceAfterMention(false)
					}
					// Handle the second backspace press for mentions or slash commands
					else if (justDeletedSpaceAfterMention) {
						const { newText, newPosition } = removeMention(inputValue, cursorPosition)
						if (newText !== inputValue) {
							event.preventDefault()
							setInputValue(newText)
							setIntendedCursorPosition(newPosition)
						}
						setJustDeletedSpaceAfterMention(false)
						setShowContextMenu(false)
					} else if (justDeletedSpaceAfterSlashCommand) {
						// New slash command deletion
						const { newText, newPosition } = removeSlashCommand(inputValue, cursorPosition)
						if (newText !== inputValue) {
							event.preventDefault()
							setInputValue(newText)
							setIntendedCursorPosition(newPosition)
						}
						setJustDeletedSpaceAfterSlashCommand(false)
						setShowSlashCommandsMenu(false)
					}
					// Default case - reset flags if none of the above apply
					else {
						setJustDeletedSpaceAfterMention(false)
						setJustDeletedSpaceAfterSlashCommand(false)
					}
				}
			},
			[
				onSend,
				showContextMenu,
				searchQuery,
				selectedMenuIndex,
				handleMentionSelect,
				selectedType,
				inputValue,
				cursorPosition,
				setInputValue,
				justDeletedSpaceAfterMention,
				queryItems,
				fileSearchResults,
				showSlashCommandsMenu,
				selectedSlashCommandsIndex,
				slashCommandsQuery,
				handleSlashCommandsSelect,
				sendingDisabled,
				globalWorkflowToggles,
				justDeletedSpaceAfterSlashCommand,
				localWorkflowToggles,
				mcpServers,
				remoteConfigSettings?.remoteGlobalWorkflows,
				remoteWorkflowToggles,
			],
		)

	return handleKeyDown
}
