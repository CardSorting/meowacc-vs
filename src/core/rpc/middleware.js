/** [LAYER: CORE] */
import { RpcErrorCode, toRpcError } from "@plumbing/errors";
/**
 * Lightweight, zero-dependency per-method RPC telemetry collector.
 */
export class RpcMetrics {
    methods = new Map();
    recordStart(key) {
        const stats = this.getOrCreate(key);
        stats.calls++;
        stats.inFlight++;
    }
    recordEnd(key, durationMs, errorCode) {
        const stats = this.getOrCreate(key);
        stats.inFlight = Math.max(0, stats.inFlight - 1);
        stats.totalDurationMs += durationMs;
        if (durationMs > stats.maxDurationMs) {
            stats.maxDurationMs = durationMs;
        }
        if (errorCode) {
            stats.errors++;
            stats.errorsByCode[errorCode] = (stats.errorsByCode[errorCode] ?? 0) + 1;
        }
    }
    getSnapshot() {
        const out = {};
        for (const [key, stats] of this.methods.entries()) {
            const finished = Math.max(0, stats.calls - stats.inFlight);
            out[key] = {
                calls: stats.calls,
                errors: stats.errors,
                inFlight: stats.inFlight,
                totalDurationMs: stats.totalDurationMs,
                avgDurationMs: finished > 0 ? stats.totalDurationMs / finished : 0,
                maxDurationMs: stats.maxDurationMs,
                errorsByCode: { ...stats.errorsByCode },
            };
        }
        return out;
    }
    reset() {
        this.methods.clear();
    }
    getOrCreate(key) {
        let stats = this.methods.get(key);
        if (!stats) {
            stats = {
                calls: 0,
                errors: 0,
                inFlight: 0,
                totalDurationMs: 0,
                maxDurationMs: 0,
                errorsByCode: {},
            };
            this.methods.set(key, stats);
        }
        return stats;
    }
}
/**
 * Composable middleware that records per-method call counts, latencies, in-flight counts, and error codes.
 */
export function createMetricsMiddleware(metrics) {
    return async (context, _request, next) => {
        const key = `${context.service}.${context.method}`;
        const startedAt = performance.now();
        metrics.recordStart(key);
        try {
            await next();
            metrics.recordEnd(key, performance.now() - startedAt);
        }
        catch (error) {
            const rpcError = toRpcError(error, RpcErrorCode.INTERNAL);
            metrics.recordEnd(key, performance.now() - startedAt, rpcError.code);
            throw error;
        }
    };
}
//# sourceMappingURL=middleware.js.map