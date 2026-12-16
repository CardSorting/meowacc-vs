// [LAYER: UI]
import { type Context, useContext } from "react"

/**
 * Read a required React context, throwing a descriptive error outside its provider.
 */
export function useRequiredContext<T>(ctx: Context<T | undefined>, hookName: string, providerName: string): T {
	const value = useContext(ctx)
	if (value === undefined) {
		throw new Error(`${hookName} must be used within a ${providerName}`)
	}
	return value
}
