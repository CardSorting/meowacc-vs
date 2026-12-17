<!-- [LAYER: UI] -->
# KB-09: Shell Command Execution and Worktrees

## Cross-Platform Shell & Path Integration (Commits `48d9250`, `6906871`, `f17e140`)

- **`src/plumbing/shell.ts`**: Pure, stateless shell command parsing and cross-platform path comparison helpers (`f17e140`), verified by [`src/plumbing/__tests__/shell.test.ts`](../../src/plumbing/__tests__/shell.test.ts).
- **`src/plumbing/pathLine.ts`**: Parses `file/path.ts:123` targets (`48d9250`) so `WindowService.openFile` and `MarkdownBlock` / `StreamingDiffCard` jump directly to the exact line number.
- **`src/core/runtime/eventTranslator.ts` & `terminalOutput.ts`**: Translates runtime command execution events into structured `CommandOutputRow` blocks with ANSI/output normalization (`6906871`).

## Git Worktrees & Diff Viewer

- **`WorktreeService`** ([`src/core/controller/worktree/index.ts`](../../src/core/controller/worktree/index.ts)): Creates, inspects, merges, and cleans up isolated Git worktrees using `ISecurityGuard.assertSafeGitRef` and `assertSafeGitPath`.
- **Virtual Diff Viewer (`meowacc-diff:`)**: [`src/infrastructure/hosts/vscode/diffProvider.ts`](../../src/infrastructure/hosts/vscode/diffProvider.ts) and HostBridge `WindowService.openDiff` render `checkpointDiff`, `taskCompletionViewChanges`, and `streamExplainChanges`.

## Verification

- [`src/plumbing/__tests__/shell.test.ts`](../../src/plumbing/__tests__/shell.test.ts)
- [`src/core/__tests__/eventTranslator.test.ts`](../../src/core/__tests__/eventTranslator.test.ts)
- [`webview-ui/src/components/chat/CommandOutputRow.test.tsx`](../../webview-ui/src/components/chat/CommandOutputRow.test.tsx)
