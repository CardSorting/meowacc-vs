<!-- [LAYER: UI] -->
# Zenith Storage and Walkthrough Internals

- **Zenith Storage (`ChatHistoryStore`)**: Combines per-task shards (`ChatShardIo`), CRC32-framed index WAL (`ChatIndexWal` + `chat-wal-codec.ts`), atomic `.baklink` swaps, `CrossProcessLock`, and `IntrusiveLru` caching. Startup recovery is handled by `ChatHistoryDoctor`.
- **Walkthrough & Telemetry**: `executionTelemetry.ts` decomposes turn duration into `queueMs`, `processingMs`, `toolExecMs`, `externalWaitMs`, and `approvalWaitMs`. `walkthroughProjection.ts` + `walkthroughActivityNormalizer.ts` project runtime events into Sovereign Studio cards.

See [KB-04](../knowledgebase/04-zenith-chat-history-storage.md) and [KB-07](../knowledgebase/07-execution-telemetry-walkthrough-and-studio.md).
