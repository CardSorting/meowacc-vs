<!-- [LAYER: UI] -->
# ADR-0003: Zenith Crash-Safe WAL and Sharded Chat History Storage

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: MEOWACC-VS Storage Engineering
- **Related work**: Commits `4505a6c`, `56d11aa`; [KB-04](../knowledgebase/04-zenith-chat-history-storage.md)

## Status

Accepted.

## Context

Storing all chat transcripts inside VS Code `globalState` or `workspaceState` causes unbounded JSON serialization overhead, risk of total history loss on a partial write, and cross-window overwrite races.

## Decision

Implement [`ChatHistoryStore`](../../src/infrastructure/storage/chat-history-store.ts) with per-task sharded storage (`ChatShardIo`), CRC32-framed append-only index WAL (`ChatIndexWal` + `chat-wal-codec.ts`), atomic `.baklink` swaps, `CrossProcessLock`, `StorageCoherence`, `ChatHistoryDoctor` startup recovery, `IntrusiveLru` RAM caching, and favorite-preserving disk eviction.

### Options considered

- **Single JSON file or `globalState` only**: Rejected due to O(N) rewrite cost and crash corruption risk.

## Consequences

### Positive

- Survives torn tails, CRC32 bit-rot, and concurrent multi-window writes with transparent legacy migration (`taskHistory.ts`).

### Negative / trade-offs

- Higher implementation complexity; mitigated by `ChatHistoryDoctor` and 22 dedicated storage/migration tests.

## Verification

- [`src/infrastructure/storage/__tests__/chatHistoryStore.test.ts`](../../src/infrastructure/storage/__tests__/chatHistoryStore.test.ts)
- [`src/infrastructure/storage/__tests__/chatHistoryCoherence.test.ts`](../../src/infrastructure/storage/__tests__/chatHistoryCoherence.test.ts)
- [`src/core/__tests__/taskHistoryMigration.test.ts`](../../src/core/__tests__/taskHistoryMigration.test.ts)
