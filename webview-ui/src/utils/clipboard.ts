/** [LAYER: UI] */
/**
 * Copies text to the clipboard safely across VS Code webviews and sandboxed frames.
 * Uses the async Clipboard API when available, falling back to an off-screen textarea
 * + execCommand("copy") if the Clipboard API is unavailable or denied.
 * Never throws; returns true if the copy succeeded.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
	if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
		try {
			await navigator.clipboard.writeText(text)
			return true
		} catch {
			// Fall through to legacy textarea fallback
		}
	}

	if (typeof document === "undefined" || !document.body) {
		return false
	}

	const textarea = document.createElement("textarea")
	textarea.value = text
	textarea.setAttribute("readonly", "")
	textarea.style.position = "fixed"
	textarea.style.top = "-9999px"
	textarea.style.left = "-9999px"
	textarea.style.opacity = "0"

	const activeElement = document.activeElement as HTMLElement | null
	document.body.appendChild(textarea)
	try {
		textarea.focus()
		textarea.select()
		const ok = typeof document.execCommand === "function" && document.execCommand("copy")
		return Boolean(ok)
	} catch {
		return false
	} finally {
		document.body.removeChild(textarea)
		if (activeElement && typeof activeElement.focus === "function") {
			activeElement.focus()
		}
	}
}
