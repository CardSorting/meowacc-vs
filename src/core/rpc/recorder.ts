/** [LAYER: CORE] */
import type { RpcRequest, RpcResponse } from "@domain/messages"
import type { IRpcRecorder } from "@domain/rpc-types"

interface RpcRecordEntry {
	requestId: string
	service: string
	method: string
	isStreaming: boolean
	request: unknown
	responses: RpcResponse[]
	droppedResponses: number
	startedAtMs: number
	durationMs?: number
	status: "pending" | "completed" | "error"
}

interface RpcRecorderStats {
	totalRecorded: number
	evictedEntries: number
	retainedEntries: number
	pending: number
	completed: number
	errored: number
}

interface InMemoryRpcRecorderOptions {
	/** Maximum entries retained in the FIFO ring buffer before oldest entries are evicted. Defaults to 500. */
	maxEntries?: number
	/** Maximum responses stored per streaming entry before oldest chunks are dropped. Defaults to 100. */
	maxResponsesPerEntry?: number
	/** Optional predicate; return false to skip recording matching requests. */
	filter?: (request: RpcRequest) => boolean
}

export class NoopRpcRecorder implements IRpcRecorder {
	recordRequest(_request: RpcRequest): void {}
	recordResponse(_requestId: string, _response: RpcResponse): void {}
}

/**
 * Memory-bounded ring-buffer RPC traffic recorder for debugging, diagnostics, and tests.
 */
export class InMemoryRpcRecorder implements IRpcRecorder {
	private readonly entries = new Map<string, RpcRecordEntry>()
	private readonly maxEntries: number
	private readonly maxResponsesPerEntry: number
	private readonly filter?: (request: RpcRequest) => boolean
	private totalRecorded = 0
	private evictedEntries = 0

	constructor(options: InMemoryRpcRecorderOptions = {}) {
		this.maxEntries = Math.max(1, options.maxEntries ?? 500)
		this.maxResponsesPerEntry = Math.max(1, options.maxResponsesPerEntry ?? 100)
		this.filter = options.filter
	}

	recordRequest(request: RpcRequest): void {
		if (this.filter && !this.filter(request)) {
			return
		}

		this.totalRecorded++
		if (this.entries.size >= this.maxEntries && !this.entries.has(request.request_id)) {
			const oldestKey = this.entries.keys().next().value
			if (oldestKey !== undefined) {
				this.entries.delete(oldestKey)
				this.evictedEntries++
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
		})
	}

	recordResponse(requestId: string, response: RpcResponse): void {
		const entry = this.entries.get(requestId)
		if (!entry) {
			return
		}

		if (entry.responses.length >= this.maxResponsesPerEntry) {
			entry.responses.shift()
			entry.droppedResponses++
		}
		entry.responses.push(response)

		entry.durationMs = Date.now() - entry.startedAtMs
		if (response.error) {
			entry.status = "error"
		} else if (!response.is_streaming) {
			entry.status = "completed"
		}
	}

	getEntries(): RpcRecordEntry[] {
		return Array.from(this.entries.values())
	}

	getStats(): RpcRecorderStats {
		let pending = 0
		let completed = 0
		let errored = 0
		for (const entry of this.entries.values()) {
			if (entry.status === "pending") pending++
			else if (entry.status === "completed") completed++
			else errored++
		}
		return {
			totalRecorded: this.totalRecorded,
			evictedEntries: this.evictedEntries,
			retainedEntries: this.entries.size,
			pending,
			completed,
			errored,
		}
	}

	clear(): void {
		this.entries.clear()
		this.totalRecorded = 0
		this.evictedEntries = 0
	}
}
