<!-- [LAYER: UI] -->
# PM-002: Premature Diff Reveal Completion in `useBufferedDiffPlayback`

- **Date**: 2026-12-16
- **Severity**: SEV-2
- **Status**: Resolved (`2fefb8f`, `33a45d3`)
- **Affected zones**: UI
- **Related ADR / playbook**: [ADR-0005](../adr/ADR-0005-buffered-diff-playback-queue-and-streaming-reveal.md), [KB-08](../knowledgebase/08-lumi-webview-and-streaming-diff-engine.md)

## Summary

Following the introduction of `useBufferedDiffPlayback.ts` in commit `bb88e35` (`18:03:39 -0700`), a timing race allowed the diff reveal state machine to mark completion prematurely while still awaiting buffer activation. Commit `2fefb8f` (`18:05:31 -0700`) fixed the guard (`+6/-4` lines), followed by `diffPlaybackQueue.ts` in `33a45d3`.

## Root cause

Completion detection did not distinguish between "buffer drained after activation" and "buffer not yet activated", causing early termination during streaming handoff.

## Action items

| Action | Owner role | Priority | Status | Verification |
|---|---|---|---|---|
| Gate completion on explicit buffer activation | Webview | High | Done (`2fefb8f`) | `StreamingDiffCard.test.tsx` |
| Extract queue coordinator `diffPlaybackQueue.ts` | Webview | Medium | Done (`33a45d3`) | `diffPlaybackQueue.test.ts` |

## Lessons learned

Streaming reveal state machines must model pre-activation, active-buffering, and drained-complete states explicitly.

## Verification

- `npm run test:webview -- src/components/chat/StreamingDiffCard.test.tsx src/utils/__tests__/diffPlaybackQueue.test.ts`
