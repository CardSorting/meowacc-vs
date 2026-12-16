/** [LAYER: UI] */
/**
 * LUMI voice helpers — warm, collaborative microcopy.
 *
 * Design principles:
 * - Can someone keep this open all day without feeling managed by it?
 * - Does this interface reduce tension?
 * - Does this reduce cognitive tension right now? (tired-developer test)
 * - Sustainable pace — not velocity, hustle, or optimization pressure.
 * - Recoverable cognition — observations and possibilities, not judgment.
 * - Archival artifacts — project notes, not infrastructure telemetry.
 */

/** Stable placeholders — no rotation; quiet availability. */
const PLACEHOLDER_WITH_TASK = "Message LUMI…"
const PLACEHOLDER_STEERING = "Add a follow-up or steer the task…"
const PLACEHOLDER_IDLE_GAP = "Still working — add a follow-up anytime…"
const PLACEHOLDER_EMPTY = "Ask anything…"
const PLACEHOLDER_LONG_SESSION = "Still here."
const PLACEHOLDER_NIGHT = "…"

export function pickChatPlaceholder(
	hasTask: boolean,
	_seed: number,
	sessionMinutes = 0,
	isNightDesk = false,
	agentActive = false,
	idleGap = false,
): string {
	if (isNightDesk) {
		return PLACEHOLDER_NIGHT
	}
	if (sessionMinutes >= 90) {
		return PLACEHOLDER_LONG_SESSION
	}
	if (!hasTask) {
		return PLACEHOLDER_EMPTY
	}
	if (agentActive && idleGap) {
		return PLACEHOLDER_IDLE_GAP
	}
	if (agentActive) {
		return PLACEHOLDER_STEERING
	}
	return PLACEHOLDER_WITH_TASK
}

/** Gentle recovery lines after failure — stable per message timestamp. */
const RECOVERY_LINES = [
	"We can try another way.",
	"That didn't work, but I have another idea.",
	"I think I found a better approach.",
	"No rush — we can keep exploring.",
] as const

export function pickRecoveryLine(seed: number): string {
	return RECOVERY_LINES[Math.abs(seed) % RECOVERY_LINES.length]
}

/** Calm copy when LUMI is uncertain or stuck. */
const STUCK_LINES = [
	"This one's a little tricky.",
	"I'm not fully sure yet.",
	"I found a couple possible directions.",
	"We'll figure it out.",
] as const

export function pickStuckLine(seed: number): string {
	return STUCK_LINES[Math.abs(seed) % STUCK_LINES.length]
}

/** Soft approval prompts — invitation, not permission gates. */
export const APPROVAL = {
	editFile: "Want me to apply these changes?",
	deleteFile: "I can remove this file if you'd like.",
	newFile: "Want me to add this file?",
	readFile: "I can take a look at this file.",
	listFiles: "Want me to browse the files here?",
	listRecursive: "Want me to look through the files here?",
	definitions: "Want me to check definitions in this folder?",
	searchPrefix: "Want me to search this folder for",
	webFetch: "Want me to open this page?",
	webSearch: "Want me to search the web for:",
	command: "Want me to try this in the terminal?",
	browser: "Want me to open the browser?",
	condense: "Want me to tidy up our chat?",
	mcpPrefix: "Want me to use a tool on",
} as const
