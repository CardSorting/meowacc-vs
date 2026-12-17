<!-- [LAYER: UI] -->
# KB-04: Zenith Chat History Storage Engine

## Overview

**MEOWACC-VS** replaces monolithic VS Code `globalState` blobs with the **Zenith Chat History Storage Engine** ([`ChatHistoryStore`](../../src/infrastructure/storage/chat-history-store.ts)), implementing [`IChatHistoryStore`](../../src/domain/interfaces/index.ts).

## Storage Components

| Module | Responsibility |
| :--- | :--- |
| [`chat-history-store.ts`](../../src/infrastructure/storage/chat-history-store.ts) | Orchestrates sharded reads/writes, `IntrusiveLru` RAM cache (`24` entries / `16 MiB` default), write coalescing, and favorite-preserving disk eviction (`256 MiB` default). |
| [`chat-index-wal.ts`](../../src/infrastructure/storage/chat-index-wal.ts) | Append-only index WAL with automatic compaction (`64` records threshold) and low-disk circuit breaker (`64 MiB` min free). |
| [`chat-wal-codec.ts`](../../src/infrastructure/storage/chat-wal-codec.ts) | CRC32-framed binary WAL record codec (`56d11aa` extraction) detecting bit-rot and torn tails. |
| [`chat-shard-io.ts`](../../src/infrastructure/storage/chat-shard-io.ts) | Per-task JSON/compressed transcript shard I/O with atomic `.baklink` swap and SHA-256 deduplication. |
| [`chat-history-doctor.ts`](../../src/infrastructure/storage/chat-history-doctor.ts) | Startup repair, `.bak` fallback, torn-tail truncation, corrupt WAL quarantine, and stale `.tmp.*` sweep. |
| [`cross-process-lock.ts`](../../src/infrastructure/storage/cross-process-lock.ts) & [`storage-coherence.ts`](../../src/infrastructure/storage/storage-coherence.ts) | Multi-window file locking and external disk-sync coherence (`externalSyncs`, `authoritativeSeq`). |
| [`taskHistory.ts`](../../src/core/controller/taskHistory.ts) | Single-flight legacy migration from `globalState.taskHistory` and `workspaceState.taskMessages:*`. |

## Verification

- [`src/infrastructure/storage/__tests__/chatHistoryStore.test.ts`](../../src/infrastructure/storage/__tests__/chatHistoryStore.test.ts) (`11` tests): >64 KiB WAL streaming, CRC32 bit-rot recovery, `.bak` & sealed WAL recovery, low-disk circuit breaker, favorite-preserving eviction.
- [`src/infrastructure/storage/__tests__/chatHistoryCoherence.test.ts`](../../src/infrastructure/storage/__tests__/chatHistoryCoherence.test.ts) (`10` tests): Cross-process coherence and multi-writer serialization.
- [`src/core/__tests__/taskHistoryMigration.test.ts`](../../src/core/__tests__/taskHistoryMigration.test.ts) (`1` test): Legacy storage migration with single-flight safety.
