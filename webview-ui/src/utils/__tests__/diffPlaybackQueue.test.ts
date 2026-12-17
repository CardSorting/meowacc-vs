/** [LAYER: UI] */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { diffPlaybackQueue } from "../diffPlaybackQueue"

describe("diffPlaybackQueue", () => {
	beforeEach(() => {
		diffPlaybackQueue.clear()
	})

	it("enforces strictly single-active FIFO ordering and hands off cleanly on finish", () => {
		diffPlaybackQueue.enqueue({ rowId: "r1", label: "src/a.ts", added: 5, removed: 1 })
		diffPlaybackQueue.enqueue({ rowId: "r2", label: "src/b.ts", added: 3, removed: 2 })
		diffPlaybackQueue.enqueue({ rowId: "r3", label: "src/c.ts", added: 8, removed: 0 })

		const snap1 = diffPlaybackQueue.getSnapshot()
		expect(snap1.activeRowId).toBe("r1")
		expect(snap1.totalCount).toBe(3)
		expect(snap1.queuedCount).toBe(2)
		expect(snap1.batchTotal).toBe(3)
		expect(diffPlaybackQueue.getPosition("r1")).toEqual({ index: 0, total: 3, isActive: true, isQueued: false })
		expect(diffPlaybackQueue.getPosition("r2")).toEqual({ index: 1, total: 3, isActive: false, isQueued: true })

		// Metadata update in-place must NOT shift queue order
		diffPlaybackQueue.enqueue({ rowId: "r1", label: "src/a.ts", added: 9, removed: 1 })
		expect(diffPlaybackQueue.getSnapshot().activeRowId).toBe("r1")
		expect(diffPlaybackQueue.getSnapshot().activeItem?.added).toBe(9)

		// Finish r1 -> hands baton to r2 and preserves batch progress
		diffPlaybackQueue.finish("r1")
		const snap2 = diffPlaybackQueue.getSnapshot()
		expect(snap2.activeRowId).toBe("r2")
		expect(snap2.completedInBatch).toBe(1)
		expect(snap2.batchTotal).toBe(3)

		diffPlaybackQueue.finish("r2")
		diffPlaybackQueue.finish("r3")
		const snapEmpty = diffPlaybackQueue.getSnapshot()
		expect(snapEmpty.activeRowId).toBeNull()
		expect(snapEmpty.totalCount).toBe(0)
		expect(snapEmpty.completedInBatch).toBe(0)
		expect(snapEmpty.batchTotal).toBe(0)
	})

	it("supports promote (Play now), unregister on unmount without deadlock, skipActive, and skipAll", () => {
		const skip1 = vi.fn()
		const skip2 = vi.fn()
		const skip3 = vi.fn()
		diffPlaybackQueue.enqueue({ rowId: "r1", label: "a.ts", onForceSkip: skip1 })
		diffPlaybackQueue.enqueue({ rowId: "r2", label: "b.ts", onForceSkip: skip2 })
		diffPlaybackQueue.enqueue({ rowId: "r3", label: "c.ts", onForceSkip: skip3 })

		// Promote r3 to head
		diffPlaybackQueue.promote("r3")
		expect(diffPlaybackQueue.getSnapshot().activeRowId).toBe("r3")

		// Unmounting active head releases slot to next entry without deadlocking
		diffPlaybackQueue.unregister("r3")
		expect(diffPlaybackQueue.getSnapshot().activeRowId).toBe("r1")

		// skipActive skips r1 and advances to r2
		diffPlaybackQueue.skipActive()
		expect(skip1).toHaveBeenCalledTimes(1)
		expect(diffPlaybackQueue.getSnapshot().activeRowId).toBe("r2")

		// Re-add r3 and skipAll flushes everything
		diffPlaybackQueue.enqueue({ rowId: "r3", label: "c.ts", onForceSkip: skip3 })
		diffPlaybackQueue.skipAll()
		expect(skip2).toHaveBeenCalledTimes(1)
		expect(skip3).toHaveBeenCalledTimes(1)
		expect(diffPlaybackQueue.getSnapshot().totalCount).toBe(0)
	})
})
