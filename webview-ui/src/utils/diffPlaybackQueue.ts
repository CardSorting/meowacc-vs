/** [LAYER: UI] */

export interface DiffPlaybackQueueItem {
	rowId: string
	label: string
	added: number
	removed: number
}

export interface DiffPlaybackQueueSnapshot {
	activeRowId: string | null
	activeItem: DiffPlaybackQueueItem | null
	items: readonly DiffPlaybackQueueItem[]
	totalCount: number
	queuedCount: number
	completedInBatch: number
	batchTotal: number
}

interface QueueEntry extends DiffPlaybackQueueItem {
	onForceSkip?: () => void
}

const MAX_QUEUE_ENTRIES = 64

/**
 * Coordinated FIFO UI playback queue for buffered diff animations.
 *
 * Guarantees:
 * - Never slows down backend execution or IPC (strictly UI presentation layer).
 * - Strictly 1 diff card actively animates at a time so multi-file edit bursts stream cleanly
 *   one-by-one instead of colliding in a visual barrage.
 * - Zero deadlocks: unmounting any active/queued card releases its slot immediately.
 * - React `useSyncExternalStore`-compatible cached immutable snapshots.
 */
class DiffPlaybackQueue {
	private entries: QueueEntry[] = []
	private completedInBatch = 0
	private readonly listeners = new Set<() => void>()
	private snapshot: DiffPlaybackQueueSnapshot = {
		activeRowId: null,
		activeItem: null,
		items: [],
		totalCount: 0,
		queuedCount: 0,
		completedInBatch: 0,
		batchTotal: 0,
	}

	private rebuildSnapshot(): void {
		if (this.entries.length === 0) {
			this.completedInBatch = 0
		}
		const items: DiffPlaybackQueueItem[] = this.entries.map(({ rowId, label, added, removed }) => ({
			rowId,
			label,
			added,
			removed,
		}))
		const activeItem = items[0] ?? null
		const totalCount = items.length
		this.snapshot = {
			activeRowId: activeItem?.rowId ?? null,
			activeItem,
			items,
			totalCount,
			queuedCount: Math.max(0, totalCount - 1),
			completedInBatch: this.completedInBatch,
			batchTotal: totalCount > 0 ? this.completedInBatch + totalCount : 0,
		}
	}

	private emit(): void {
		this.rebuildSnapshot()
		for (const listener of this.listeners) {
			listener()
		}
	}

	public subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener)
		return () => {
			this.listeners.delete(listener)
		}
	}

	public getSnapshot = (): DiffPlaybackQueueSnapshot => this.snapshot

	public enqueue(item: {
		rowId: string
		label?: string
		added?: number
		removed?: number
		onForceSkip?: () => void
	}): void {
		const existing = this.entries.find((e) => e.rowId === item.rowId)
		if (existing) {
			let changed = false
			if (item.label !== undefined && existing.label !== item.label) {
				existing.label = item.label
				changed = true
			}
			if (item.added !== undefined && existing.added !== item.added) {
				existing.added = item.added
				changed = true
			}
			if (item.removed !== undefined && existing.removed !== item.removed) {
				existing.removed = item.removed
				changed = true
			}
			if (item.onForceSkip !== undefined) {
				existing.onForceSkip = item.onForceSkip
			}
			if (changed) this.emit()
			return
		}

		// Bound queue size cleanly: flush oldest non-active entry if at cap
		if (this.entries.length >= MAX_QUEUE_ENTRIES) {
			const evicted = this.entries.splice(1, 1)[0]
			evicted?.onForceSkip?.()
		}

		this.entries.push({
			rowId: item.rowId,
			label: item.label ?? "Workspace edit",
			added: item.added ?? 0,
			removed: item.removed ?? 0,
			onForceSkip: item.onForceSkip,
		})
		this.emit()
	}

	public finish(rowId: string): void {
		const idx = this.entries.findIndex((e) => e.rowId === rowId)
		if (idx === -1) return
		this.entries.splice(idx, 1)
		if (this.entries.length > 0) {
			this.completedInBatch += 1
		} else {
			this.completedInBatch = 0
		}
		this.emit()
	}

	public unregister(rowId: string): void {
		const idx = this.entries.findIndex((e) => e.rowId === rowId)
		if (idx === -1) return
		this.entries.splice(idx, 1)
		if (this.entries.length === 0) {
			this.completedInBatch = 0
		}
		this.emit()
	}

	public promote(rowId: string): void {
		const idx = this.entries.findIndex((e) => e.rowId === rowId)
		if (idx <= 0) return
		const [target] = this.entries.splice(idx, 1)
		if (!target) return
		this.entries.unshift(target)
		this.emit()
	}

	public skipActive(): void {
		const head = this.entries[0]
		if (!head) return
		const cb = head.onForceSkip
		this.entries.shift()
		if (this.entries.length > 0) {
			this.completedInBatch += 1
		} else {
			this.completedInBatch = 0
		}
		this.emit()
		cb?.()
	}

	public skipAll(): void {
		if (this.entries.length === 0) return
		const callbacks = this.entries.map((e) => e.onForceSkip).filter((fn): fn is () => void => Boolean(fn))
		this.entries = []
		this.completedInBatch = 0
		this.emit()
		for (const cb of callbacks) {
			cb()
		}
	}

	public getPosition(rowId: string): { index: number; total: number; isActive: boolean; isQueued: boolean } {
		const idx = this.entries.findIndex((e) => e.rowId === rowId)
		if (idx === -1) {
			return { index: -1, total: this.entries.length, isActive: false, isQueued: false }
		}
		return {
			index: idx,
			total: this.entries.length,
			isActive: idx === 0,
			isQueued: idx > 0,
		}
	}

	public clear(): void {
		this.entries = []
		this.completedInBatch = 0
		this.emit()
	}
}

export const diffPlaybackQueue = new DiffPlaybackQueue()
