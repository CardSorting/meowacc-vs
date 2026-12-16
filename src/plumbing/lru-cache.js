/** [LAYER: PLUMBING] */
/**
 * Pure, stateless O(1) intrusive-arena doubly-linked LRU cache with simultaneous
 * entry-count and byte-budget eviction, slot recycling (zero tombstone growth),
 * and built-in hit/miss/eviction telemetry.
 *
 * Adapted from dreambees-alpha's `src/plumbing/lru.rs` (`IntrusiveLru`).
 */
const NIL = -1;
export class IntrusiveLru {
    maxEntries;
    maxBytes;
    nodes = [];
    freeSlots = [];
    index = new Map();
    head = NIL;
    tail = NIL;
    _totalBytes = 0;
    _hits = 0;
    _misses = 0;
    _evictions = 0;
    constructor(maxEntries, maxBytes) {
        this.maxEntries = Math.max(1, Math.floor(maxEntries));
        this.maxBytes = Math.max(0, Math.floor(maxBytes));
    }
    get len() {
        return this.index.size;
    }
    get isEmpty() {
        return this.index.size === 0;
    }
    get totalBytes() {
        return this._totalBytes;
    }
    get hits() {
        return this._hits;
    }
    get misses() {
        return this._misses;
    }
    get evictions() {
        return this._evictions;
    }
    get arenaCapacity() {
        return this.nodes.length;
    }
    recordMiss() {
        this._misses += 1;
    }
    /** Looks up `key`, promoting it to MRU head in O(1). */
    get(key) {
        const slot = this.index.get(key);
        if (slot === undefined) {
            this._misses += 1;
            return undefined;
        }
        this.moveToFront(slot);
        this._hits += 1;
        return this.nodes[slot]?.value;
    }
    /** Peeks at `key` without modifying recency or hit/miss counters. */
    peek(key) {
        const slot = this.index.get(key);
        if (slot === undefined) {
            return undefined;
        }
        return this.nodes[slot]?.value;
    }
    /** Peeks at the accounted byte size for `key` without modifying recency or counters. */
    peekBytes(key) {
        const slot = this.index.get(key);
        if (slot === undefined) {
            return undefined;
        }
        return this.nodes[slot]?.bytes;
    }
    /**
     * Inserts or replaces `key` with byte accounting `bytes`.
     * If `maxBytes === 0` or `bytes > maxBytes`, removes any existing entry for `key`
     * and skips caching so oversized payloads never blow the RAM budget.
     */
    insert(key, value, bytes) {
        const safeBytes = Math.max(0, Math.floor(bytes));
        const existingSlot = this.index.get(key);
        if (existingSlot !== undefined) {
            this.index.delete(key);
            this.unlinkAndFree(existingSlot);
        }
        if (this.maxBytes === 0 || safeBytes > this.maxBytes) {
            return;
        }
        while (this.index.size >= this.maxEntries || this._totalBytes + safeBytes > this.maxBytes) {
            if (this.tail === NIL) {
                break;
            }
            const victim = this.unlinkAndFree(this.tail);
            if (victim) {
                this.index.delete(victim.key);
                this._evictions += 1;
            }
        }
        const node = {
            key,
            value,
            bytes: safeBytes,
            prev: NIL,
            next: NIL,
        };
        let slot;
        const reused = this.freeSlots.pop();
        if (reused !== undefined) {
            this.nodes[reused] = node;
            slot = reused;
        }
        else {
            slot = this.nodes.length;
            this.nodes.push(node);
        }
        this._totalBytes += safeBytes;
        this.index.set(key, slot);
        this.pushFront(slot);
    }
    /** Removes `key` in O(1), recycling its arena slot immediately. */
    remove(key) {
        const slot = this.index.get(key);
        if (slot === undefined) {
            return undefined;
        }
        this.index.delete(key);
        return this.unlinkAndFree(slot)?.value;
    }
    /** Clears all cached entries while preserving cumulative hit/miss/eviction telemetry. */
    clear() {
        this.nodes.length = 0;
        this.freeSlots.length = 0;
        this.index.clear();
        this.head = NIL;
        this.tail = NIL;
        this._totalBytes = 0;
    }
    getStats() {
        return {
            entries: this.index.size,
            maxEntries: this.maxEntries,
            totalBytes: this._totalBytes,
            maxBytes: this.maxBytes,
            hits: this._hits,
            misses: this._misses,
            evictions: this._evictions,
            arenaCapacity: this.nodes.length,
        };
    }
    pushFront(slot) {
        const node = this.nodes[slot];
        if (!node) {
            return;
        }
        const oldHead = this.head;
        node.prev = NIL;
        node.next = oldHead;
        if (oldHead !== NIL) {
            const headNode = this.nodes[oldHead];
            if (headNode) {
                headNode.prev = slot;
            }
        }
        else {
            this.tail = slot;
        }
        this.head = slot;
    }
    moveToFront(slot) {
        if (this.head === slot) {
            return;
        }
        const node = this.nodes[slot];
        if (!node) {
            return;
        }
        const { prev, next } = node;
        if (prev !== NIL) {
            const prevNode = this.nodes[prev];
            if (prevNode) {
                prevNode.next = next;
            }
        }
        if (next !== NIL) {
            const nextNode = this.nodes[next];
            if (nextNode) {
                nextNode.prev = prev;
            }
        }
        else {
            this.tail = prev;
        }
        this.pushFront(slot);
    }
    unlinkAndFree(slot) {
        const node = this.nodes[slot];
        if (!node) {
            return undefined;
        }
        this.nodes[slot] = undefined;
        this._totalBytes = Math.max(0, this._totalBytes - node.bytes);
        if (node.prev !== NIL) {
            const prevNode = this.nodes[node.prev];
            if (prevNode) {
                prevNode.next = node.next;
            }
        }
        else {
            this.head = node.next;
        }
        if (node.next !== NIL) {
            const nextNode = this.nodes[node.next];
            if (nextNode) {
                nextNode.prev = node.prev;
            }
        }
        else {
            this.tail = node.prev;
        }
        this.freeSlots.push(slot);
        return node;
    }
}
//# sourceMappingURL=lru-cache.js.map