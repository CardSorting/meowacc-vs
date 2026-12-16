/**
 * Pure favorite-preserving retention eviction policy for `ChatHistoryStore`.
 */
export function parsePositiveEnvMb(envVar) {
    const raw = process.env[envVar];
    if (!raw) {
        return undefined;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return undefined;
    }
    return Math.floor(parsed * 1024 * 1024);
}
/**
 * Computes which chats to evict when inserting `incoming` at index 0:
 * 1. Enforces `maxHistoryItems` by evicting oldest non-favorited entries first (never index 0).
 * 2. Enforces `maxTotalDiskBytes` by evicting oldest non-favorited entries (preserving favorites & index 0).
 */
export function planRetentionEvictions(existingItems, incoming, objectSizes, maxHistoryItems, maxTotalDiskBytes) {
    const next = existingItems.filter((h) => h.id !== incoming.id);
    next.unshift(incoming);
    const evicted = [];
    const projectedBytes = () => next.reduce((sum, entry) => sum + (objectSizes.get(entry.id) ?? entry.size ?? 0), 0);
    const pickVictimIndex = (allowFavorites) => {
        for (let i = next.length - 1; i >= 1; i--) {
            if (allowFavorites || !next[i]?.isFavorited) {
                return i;
            }
        }
        return -1;
    };
    while (next.length > maxHistoryItems) {
        let victimIdx = pickVictimIndex(false);
        if (victimIdx === -1) {
            victimIdx = pickVictimIndex(true);
        }
        if (victimIdx === -1) {
            break;
        }
        const [removed] = next.splice(victimIdx, 1);
        if (removed) {
            evicted.push(removed.id);
        }
    }
    if (maxTotalDiskBytes > 0) {
        while (next.length > 1 && projectedBytes() > maxTotalDiskBytes) {
            const victimIdx = pickVictimIndex(false);
            if (victimIdx === -1) {
                break;
            }
            const [removed] = next.splice(victimIdx, 1);
            if (removed) {
                evicted.push(removed.id);
            }
        }
    }
    return evicted;
}
//# sourceMappingURL=chat-history-policy.js.map