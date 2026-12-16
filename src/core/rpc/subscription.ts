/** [LAYER: CORE] */
import { getDomainLogger } from "@domain/interfaces/index"
import type { StreamingResponseHandler } from "@domain/rpc-types"
import type { RpcRequestRegistry } from "@plumbing/rpc-request-registry"

interface SubscribeOptions {
	registry?: RpcRequestRegistry
	requestId?: string
	signal?: AbortSignal
}

interface SubscriptionManagerOptions {
	/**
	 * Delivery ordering mode when a broadcast races with `getInitialEvent`:
	 * - `"state"` (default): snapshots are full replacements; if a newer broadcast arrives while
	 *   computing the initial snapshot, the stale initial snapshot is skipped in favor of the broadcast.
	 * - `"event"`: append-only events; initial event is delivered first followed by buffered broadcasts.
	 */
	mode?: "state" | "event"
	/** Maximum queued events per subscriber while awaiting `getInitialEvent` in `"event"` mode. Defaults to 1024. */
	maxPendingQueueSize?: number
}

interface SubscriberEntry<TEvent> {
	stream: StreamingResponseHandler<TEvent>
	ready: boolean
	active: boolean
	pendingQueue: TEvent[]
	serialChain: Promise<void>
	sequence: number
	cleanup: () => void
}

const DEFAULT_MAX_PENDING_QUEUE_SIZE = 1024

/**
 * Race-free, ordered fan-out manager for persistent streaming RPC subscriptions.
 *
 * Guarantees:
 * - Per-subscriber serialized delivery (frames never arrive out of order under concurrent broadcasts).
 * - Epoch-checked initial snapshot delivery: in `"state"` mode, a slow initial snapshot can NEVER
 *   overwrite a newer broadcast that arrived while the initial snapshot was loading.
 * - Bounded pending queue in `"event"` mode to prevent memory growth during slow initial loads.
 * - Synchronous unsubscribe safety on `add()`, `AbortSignal`, `RpcRequestRegistry`, or stream error.
 */
export class SubscriptionManager<TEvent> {
	private readonly subscribers = new Set<SubscriberEntry<TEvent>>()
	private readonly mode: "state" | "event"
	private readonly maxPendingQueueSize: number
	private broadcastEpoch = 0

	constructor(
		private readonly topicName: string,
		options: SubscriptionManagerOptions = {},
	) {
		this.mode = options.mode ?? "state"
		this.maxPendingQueueSize = Math.max(1, options.maxPendingQueueSize ?? DEFAULT_MAX_PENDING_QUEUE_SIZE)
	}

	/**
	 * Subscribes a stream with race-free optional initial event delivery and automatic lifecycle cleanup.
	 */
	public async subscribe(
		responseStream: StreamingResponseHandler<TEvent>,
		getInitialEvent?: () => Promise<TEvent> | TEvent,
		options: SubscribeOptions = {},
	): Promise<() => void> {
		const entry = this.registerEntry(responseStream, !getInitialEvent, options)
		if (!entry) {
			return () => {}
		}

		if (getInitialEvent) {
			const startEpoch = this.broadcastEpoch
			try {
				const initialEvent = await getInitialEvent()
				if (!entry.active) {
					return entry.cleanup
				}

				const queued = entry.pendingQueue.splice(0, entry.pendingQueue.length)
				entry.ready = true

				if (this.mode === "state" && this.broadcastEpoch > startEpoch && queued.length > 0) {
					for (const event of queued) {
						this.enqueueDelivery(entry, event)
					}
				} else {
					this.enqueueDelivery(entry, initialEvent)
					for (const event of queued) {
						this.enqueueDelivery(entry, event)
					}
				}

				await entry.serialChain
			} catch (error) {
				getDomainLogger().error(`[SubscriptionManager:${this.topicName}] Failed to compute initial event:`, error)
				entry.cleanup()
				throw error
			}
		}

		return entry.cleanup
	}

	/**
	 * Synchronous low-level subscription registration (prefer `subscribe()` when sending an initial snapshot).
	 * Calling the returned cleanup immediately on the next line is guaranteed to unsubscribe synchronously.
	 */
	public add(
		responseStream: StreamingResponseHandler<TEvent>,
		registry?: RpcRequestRegistry,
		requestId?: string,
		signal?: AbortSignal,
	): () => void {
		const entry = this.registerEntry(responseStream, true, { registry, requestId, signal })
		return entry ? entry.cleanup : () => {}
	}

	public async broadcast(event: TEvent): Promise<void> {
		this.broadcastEpoch++
		const deliveries: Promise<void>[] = []

		for (const entry of Array.from(this.subscribers)) {
			if (!entry.active) {
				continue
			}
			if (!entry.ready) {
				if (this.mode === "state") {
					entry.pendingQueue = [event]
				} else {
					if (entry.pendingQueue.length >= this.maxPendingQueueSize) {
						entry.pendingQueue.shift()
					}
					entry.pendingQueue.push(event)
				}
				continue
			}
			deliveries.push(this.enqueueDelivery(entry, event))
		}

		await Promise.all(deliveries)
	}

	public get size(): number {
		return this.subscribers.size
	}

	public clear(): void {
		for (const entry of Array.from(this.subscribers)) {
			entry.cleanup()
		}
		this.subscribers.clear()
	}

	public dispose(): void {
		this.clear()
	}

	private registerEntry(
		responseStream: StreamingResponseHandler<TEvent>,
		readyImmediately: boolean,
		options: SubscribeOptions,
	): SubscriberEntry<TEvent> | null {
		if (options.signal?.aborted) {
			return null
		}

		const entry: SubscriberEntry<TEvent> = {
			stream: responseStream,
			ready: readyImmediately,
			active: true,
			pendingQueue: [],
			serialChain: Promise.resolve(),
			sequence: 0,
			cleanup: () => {},
		}

		const cleanup = () => {
			if (!entry.active) {
				return
			}
			entry.active = false
			entry.pendingQueue.length = 0
			this.subscribers.delete(entry)
			options.signal?.removeEventListener("abort", cleanup)
		}
		entry.cleanup = cleanup

		this.subscribers.add(entry)
		options.signal?.addEventListener("abort", cleanup, { once: true })

		if (options.registry && options.requestId) {
			options.registry.registerRequest(
				options.requestId,
				cleanup,
				{ topic: this.topicName },
				responseStream,
				{ persistent: true },
			)
		}

		return entry
	}

	private enqueueDelivery(entry: SubscriberEntry<TEvent>, event: TEvent): Promise<void> {
		const delivery = entry.serialChain.then(async () => {
			if (!entry.active) {
				return
			}
			try {
				await entry.stream(event, false, entry.sequence++)
			} catch (error) {
				getDomainLogger().error(`[SubscriptionManager:${this.topicName}] Failed to deliver event:`, error)
				entry.cleanup()
			}
		})
		entry.serialChain = delivery
		return delivery
	}
}
