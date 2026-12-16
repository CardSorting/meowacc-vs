/** [LAYER: UI] */
import { useEffect } from "react"

interface AppKeyboardShortcutsOptions {
	showSettings: boolean
	showMcp: boolean
	showAccount: boolean
	showWorktrees: boolean
	showHistory: boolean
	hideSettings: () => void
	closeMcpView: () => void
	hideAccount: () => void
	hideWorktrees: () => void
	hideHistory: () => void
	navigateToSettings: () => void
	navigateToHistory: () => void
}

function hasOpenFloatingMenu(): boolean {
	return Boolean(document.querySelector('[role="listbox"], [role="menu"], dialog[open]'))
}

function isEditableWithNonEmptyValue(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) {
		return false
	}
	if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
		return target.value.length > 0
	}
	if (target.tagName.toLowerCase() === "vscode-text-field") {
		const value = (target as HTMLElement & { value?: string }).value
		return Boolean(value && value.length > 0)
	}
	return target.isContentEditable && Boolean(target.textContent?.trim())
}

/**
 * Familiar IDE / workspace keyboard ergonomics:
 * - Esc closes the active overlay (after any open dropdown/search input handles it)
 * - Cmd/Ctrl + , toggles Settings (VS Code / macOS convention)
 * - Cmd/Ctrl + Shift + H toggles Past Chats when in chat
 */
export function useAppKeyboardShortcuts({
	showSettings,
	showMcp,
	showAccount,
	showWorktrees,
	showHistory,
	hideSettings,
	closeMcpView,
	hideAccount,
	hideWorktrees,
	hideHistory,
	navigateToSettings,
	navigateToHistory,
}: AppKeyboardShortcutsOptions): void {
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented) {
				return
			}

			const isMod = event.metaKey || event.ctrlKey

			// Cmd/Ctrl + , toggles Settings
			if (isMod && !event.altKey && !event.shiftKey && event.key === ",") {
				event.preventDefault()
				if (showSettings) {
					hideSettings()
				} else {
					navigateToSettings()
				}
				return
			}

			// Cmd/Ctrl + Shift + H toggles Past Chats
			if (isMod && event.shiftKey && !event.altKey && event.key.toLowerCase() === "h") {
				if (!showSettings && !showMcp && !showAccount && !showWorktrees) {
					event.preventDefault()
					if (showHistory) {
						hideHistory()
					} else {
						navigateToHistory()
					}
				}
				return
			}

			if (event.key !== "Escape" || isMod || event.altKey || event.shiftKey) {
				return
			}

			// Never hijack Escape when a dropdown/menu/dialog or a populated input is active
			if (hasOpenFloatingMenu() || isEditableWithNonEmptyValue(event.target)) {
				return
			}

			if (showSettings) {
				event.preventDefault()
				hideSettings()
			} else if (showMcp) {
				event.preventDefault()
				closeMcpView()
			} else if (showAccount) {
				event.preventDefault()
				hideAccount()
			} else if (showWorktrees) {
				event.preventDefault()
				hideWorktrees()
			} else if (showHistory) {
				event.preventDefault()
				hideHistory()
			}
		}

		window.addEventListener("keydown", handleKeyDown)
		return () => window.removeEventListener("keydown", handleKeyDown)
	}, [
		showSettings,
		showMcp,
		showAccount,
		showWorktrees,
		showHistory,
		hideSettings,
		closeMcpView,
		hideAccount,
		hideWorktrees,
		hideHistory,
		navigateToSettings,
		navigateToHistory,
	])
}
