<!-- [LAYER: UI] -->
# PB-002: Chat History WAL Corruption and Lock Recovery

- **Playbook ID**: PB-002
- **Related ADR / KB**: [ADR-0003](../adr/ADR-0003-zenith-crash-safe-chat-history-storage.md), [KB-04](../knowledgebase/04-zenith-chat-history-storage.md)

## Triage at a glance

| Signal | Required safety invariant |
|---|---|
| Elevated `corruptWalRecords`, `truncatedTornTailBytes`, `quarantinedFiles`, or `compactionSkippedLowDisk` in `ChatHistoryStoreStats`. | Never delete `.wal` or shard files manually before `ChatHistoryDoctor` runs `.bak` / sealed-WAL recovery. |

## Remediation steps

1. Check free disk space against `minFreeDiskBytes` (`64 MiB` default); free disk space if `compactionSkippedLowDisk > 0`.
2. Restart the extension host or call `chatHistory.syncFromDisk()` so `ChatHistoryDoctor` truncates torn WAL tails, restores `.baklink` backups, and sweeps stale `.tmp.*` files.
3. Inspect quarantined artifacts if any corrupt records were isolated, and confirm `authoritativeSeq` advances on subsequent writes.

## Verification

```bash
npm test -- src/infrastructure/storage/__tests__/chatHistoryStore.test.ts src/infrastructure/storage/__tests__/chatHistoryCoherence.test.ts
```
