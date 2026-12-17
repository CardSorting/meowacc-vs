/** [LAYER: UI] */

const ANSI_OSC_REGEX = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g
const ANSI_CSI_REGEX = /\x1b\[[0-?]*[ -/]*[@-~]/g
const ANSI_ESC_REGEX = /\x1b[@-Z\\-_]/g
const CONTROL_CHAR_REGEX = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g

const MAX_DISPLAY_CHARS = 64 * 1024
const HEAD_SLICE_CHARS = 24 * 1024
const TAIL_SLICE_CHARS = 36 * 1024

/**
 * Sanitizes raw terminal output from macOS, Linux, and Windows shells for crisp, safe UI display:
 * - Strips ANSI CSI/OSC/ESC escape sequences
 * - Normalizes Windows CRLF (`\r\n`) to `\n`
 * - Collapses interactive carriage-return progress overwrites (`10%\r50%\r100%` -> `100%`)
 * - Removes stray NUL / control bytes while preserving newlines, tabs, and Unicode
 * - Bounds extreme multi-megabyte outputs (head + tail) so runaway commands never freeze the webview
 */
export function sanitizeTerminalOutput(raw: string): string {
	if (!raw) return ""
	let text = raw
		.replace(ANSI_OSC_REGEX, "")
		.replace(ANSI_CSI_REGEX, "")
		.replace(ANSI_ESC_REGEX, "")
		.replace(/\r\n/g, "\n")

	if (text.includes("\r")) {
		text = text
			.split("\n")
			.map((line) => {
				if (!line.includes("\r")) return line
				const parts = line.split("\r")
				for (let i = parts.length - 1; i >= 0; i--) {
					if (parts[i]!.length > 0) return parts[i]!
				}
				return ""
			})
			.join("\n")
	}

	text = text.replace(CONTROL_CHAR_REGEX, "")

	if (text.length > MAX_DISPLAY_CHARS) {
		const omitted = text.length - HEAD_SLICE_CHARS - TAIL_SLICE_CHARS
		return `${text.slice(0, HEAD_SLICE_CHARS)}\n… [${omitted.toLocaleString()} characters omitted from middle] …\n${text.slice(-TAIL_SLICE_CHARS)}`
	}

	return text
}

export function formatCommandRowTitle(
	messageType: "ask" | "say",
	approvalPrompt: string,
	execStatus: string | undefined,
	isExecuting: boolean,
	isCompleted: boolean,
): string {
	if (messageType === "ask") return approvalPrompt
	if (execStatus === "stopping") return "Stopping command…"
	if (isExecuting) return "Running in the terminal…"
	if (execStatus === "failed") return "That command failed."
	if (execStatus === "cancelled") return "Command stopped."
	if (execStatus === "not_started") return "Command was not run."
	return isCompleted ? "I ran that in the terminal." : "Running a command…"
}
