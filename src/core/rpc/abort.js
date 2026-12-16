/** [LAYER: CORE] */
/**
 * Sleeps for `ms` milliseconds, resolving immediately if `signal` aborts
 * (without leaking timers). Returns `true` if the full delay elapsed,
 * or `false` if woken early by abort.
 */
export function abortableSleep(ms, signal) {
    if (signal?.aborted) {
        return Promise.resolve(false);
    }
    if (ms <= 0) {
        return Promise.resolve(true);
    }
    return new Promise((resolve) => {
        const onAbort = () => {
            clearTimeout(timer);
            resolve(false);
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve(true);
        }, ms);
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}
//# sourceMappingURL=abort.js.map