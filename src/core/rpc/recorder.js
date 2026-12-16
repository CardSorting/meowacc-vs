export class NoopRpcRecorder {
    recordRequest(_request) { }
    recordResponse(_requestId, _response) { }
}
/**
 * Memory-bounded ring-buffer RPC traffic recorder for debugging, diagnostics, and tests.
 */
export class InMemoryRpcRecorder {
    entries = new Map();
    maxEntries;
    maxResponsesPerEntry;
    filter;
    totalRecorded = 0;
    evictedEntries = 0;
    constructor(options = {}) {
        this.maxEntries = Math.max(1, options.maxEntries ?? 500);
        this.maxResponsesPerEntry = Math.max(1, options.maxResponsesPerEntry ?? 100);
        this.filter = options.filter;
    }
    recordRequest(request) {
        if (this.filter && !this.filter(request)) {
            return;
        }
        this.totalRecorded++;
        if (this.entries.size >= this.maxEntries && !this.entries.has(request.request_id)) {
            const oldestKey = this.entries.keys().next().value;
            if (oldestKey !== undefined) {
                this.entries.delete(oldestKey);
                this.evictedEntries++;
            }
        }
        this.entries.set(request.request_id, {
            requestId: request.request_id,
            service: request.service,
            method: request.method,
            isStreaming: request.is_streaming,
            request: request.message,
            responses: [],
            droppedResponses: 0,
            startedAtMs: Date.now(),
            status: "pending",
        });
    }
    recordResponse(requestId, response) {
        const entry = this.entries.get(requestId);
        if (!entry) {
            return;
        }
        if (entry.responses.length >= this.maxResponsesPerEntry) {
            entry.responses.shift();
            entry.droppedResponses++;
        }
        entry.responses.push(response);
        entry.durationMs = Date.now() - entry.startedAtMs;
        if (response.error) {
            entry.status = "error";
        }
        else if (!response.is_streaming) {
            entry.status = "completed";
        }
    }
    getEntries() {
        return Array.from(this.entries.values());
    }
    getStats() {
        let pending = 0;
        let completed = 0;
        let errored = 0;
        for (const entry of this.entries.values()) {
            if (entry.status === "pending")
                pending++;
            else if (entry.status === "completed")
                completed++;
            else
                errored++;
        }
        return {
            totalRecorded: this.totalRecorded,
            evictedEntries: this.evictedEntries,
            retainedEntries: this.entries.size,
            pending,
            completed,
            errored,
        };
    }
    clear() {
        this.entries.clear();
        this.totalRecorded = 0;
        this.evictedEntries = 0;
    }
}
//# sourceMappingURL=recorder.js.map