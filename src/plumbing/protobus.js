/** [LAYER: PLUMBING] */
/**
 * Returns true if an RPC method name represents a long-lived event subscription.
 * Subscription streams are exempt from idle timeouts on the client and age-based
 * stale purging on the server; they remain open until explicitly cancelled or disposed.
 */
export function isSubscriptionMethod(methodName) {
    const normalized = methodName.toLowerCase();
    return normalized.includes("subscribe") || normalized.includes("subscription");
}
//# sourceMappingURL=protobus.js.map