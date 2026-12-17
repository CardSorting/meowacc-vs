<!-- [LAYER: UI] -->
# KB-08: LUMI Webview and Buffered Streaming Diff Engine

## LUMI Calm-Comfort UX (`webview-ui/`)

LUMI (`webview-ui/docs/LUMI_UX.md`) uses session-comfort signals (`useLumiSessionComfort`), stable placeholders, notebook-style audit panels, and orb moods (`idle`, `waiting`, `success`, `still`, `held`).

## Buffered Streaming Diff Engine (Commits `bc28009` → `33a45d3`)

Across commits `bc28009`, `4a452bd`, `72667e9`, `2b82917`, `bb88e35`, `2fefb8f`, and `33a45d3`, **MEOWACC-VS** evolved a dedicated buffered diff playback pipeline:

```mermaid
flowchart LR
    Evt["Runtime Diff Events"] --> Queue["diffPlaybackQueue.ts"]
    Queue --> Hook["useBufferedDiffPlayback.ts"]
    Hook --> Card["StreamingDiffCard.tsx"]
    Card --> Header["StreamingDiffHeader.tsx + diffIntentSummary.ts"]
    Card --> Rows["StreamingDiffRows.tsx + intraLineDiff.ts"]
```

- **`diffPlaybackQueue.ts` & `useBufferedDiffPlayback.ts`**: Coordinates sequential edit reveal across streaming chunks, preventing premature reveal completion when awaiting buffer activation (`2fefb8f`).
- **`StreamingDiffHeader.tsx` & `diffIntentSummary.ts`**: Displays multi-file pill stats, intent summaries, and cadence bars (`2b82917`, `33a45d3`).
- **`StreamingDiffRows.tsx` & `intraLineDiff.ts`**: Renders collapsible hunk folding (`72667e9`) and token-level intra-line diffs (`4a452bd`).
- **`LiveLoopBanner.tsx`**: Displays active loop/turn status with `path:line` jump links (`48d9250`, `bc28009`).

## Verification

- [`webview-ui/src/components/chat/StreamingDiffCard.test.tsx`](../../webview-ui/src/components/chat/StreamingDiffCard.test.tsx)
- [`webview-ui/src/utils/__tests__/diffPlaybackQueue.test.ts`](../../webview-ui/src/utils/__tests__/diffPlaybackQueue.test.ts)
- [`webview-ui/src/utils/__tests__/streamingDiff.test.ts`](../../webview-ui/src/utils/__tests__/streamingDiff.test.ts)
- [`webview-ui/src/components/chat/chat-view/components/layout/LiveLoopBanner.test.tsx`](../../webview-ui/src/components/chat/chat-view/components/layout/LiveLoopBanner.test.tsx)
