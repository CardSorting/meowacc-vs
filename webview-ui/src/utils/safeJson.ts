/** [LAYER: UI] */
/**
 * Parses JSON safely without throwing on truncated, partial, or malformed strings.
 * Falls back if the input is empty, invalid JSON, or parses to null/undefined.
 */
export function safeJsonParse<T>(raw: string | undefined | null, fallback: T): T {
	if (!raw) {
		return fallback
	}
	try {
		const parsed = JSON.parse(raw)
		return parsed == null ? fallback : (parsed as T)
	} catch {
		return fallback
	}
}
