<!-- [LAYER: UI] -->
# ADR-0005: Buffered Diff Playback Queue and Streaming Edit Reveal

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: MEOWACC-VS Webview Engineering
- **Related work**: Commits `bc28009`, `4a452bd`, `72667e9`, `2b82917`, `bb88e35`, `2fefb8f`, `33a45d3`; [PM-002](../post-mortems/PM-002-premature-diff-reveal-completion-in-buffered-playback.md); [KB-08](../knowledgebase/08-lumi-webview-and-streaming-diff-engine.md)

## Status

Accepted.

## Context

Raw streaming file edits arrive in irregular token bursts, causing layout thrash, unreadable diffs, and race conditions where reveal animations finish before the buffer activates.

## Decision

Introduce a queue-coordinated buffered playback pipeline (`diffPlaybackQueue.ts`, `useBufferedDiffPlayback.ts`, `StreamingDiffHeader.tsx`, `StreamingDiffRows.tsx`, `intraLineDiff.ts`, `diffIntentSummary.ts`) with hunk folding, cadence indicators, and explicit buffer-activation state before marking reveal complete (`2fefb8f`).

### Options considered

- **Direct unbuffered React state updates per chunk**: Rejected due to flicker and dropped intermediate diff states.

## Consequences

### Positive

- Smooth, legible streaming diff reveal with multi-file pill stats and intra-line highlights.

### Negative / trade-offs

- Adds playback queue state machine complexity; covered by dedicated unit tests.

## Verification

- [`webview-ui/src/components/chat/StreamingDiffCard.test.tsx`](../../webview-ui/src/components/chat/StreamingDiffCard.test.tsx)
- [`webview-ui/src/utils/__tests__/diffPlaybackQueue.test.ts`](../../webview-ui/src/utils/__tests__/diffPlaybackQueue.test.ts)
- [`webview-ui/src/utils/__tests__/streamingDiff.test.ts`](../../webview-ui/src/utils/__tests__/streamingDiff.test.ts)
