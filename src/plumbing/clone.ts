/** [LAYER: PLUMBING] */

/**
 * Returns a defensive structured clone for non-primitive values.
 */
export function cloneValueSafe<T>(value: T): T {
	if (value === null || typeof value !== "object") {
		return value
	}
	return structuredClone(value)
}

/**
 * Registers a listener in a `Set` and returns an idempotent unsubscribe callback.
 */
export function subscribeSetListener<T>(listeners: Set<T>, listener: T): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}
