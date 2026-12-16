/** [LAYER: UI] */
export type SovereignStudioTab =
	| "overview"
	| "walkthrough"
	| "telemetry"
	| "joy"
	| "automation"
	| "checkpoints"
	| "memory"
	| "swarm"
	| "project"
	| "git"
	| "sidequery"

export function safeParseRuntimeJson<T>(res: { ok?: boolean; json?: string } | undefined, fallback: T): T {
	if (!res?.ok || !res.json) {
		return fallback
	}
	try {
		return JSON.parse(res.json) as T
	} catch {
		return fallback
	}
}
