import { boundUtf8Text, computeActivityPreviewDelta, computeWalkthroughProgressSummary, isSafeRelativePath, normalizeWalkthroughActivity, retainBoundedActivities, WALKTHROUGH_ACTIVITY_LIMIT, WALKTHROUGH_BYTE_LIMIT, WALKTHROUGH_TERMINAL_STATES, } from "./walkthroughActivityNormalizer";
export { boundUtf8Text, computeActivityPreviewDelta, computeWalkthroughProgressSummary, isSafeRelativePath, normalizeWalkthroughActivity, retainBoundedActivities, WALKTHROUGH_ACTIVITY_LIMIT, WALKTHROUGH_BYTE_LIMIT, WALKTHROUGH_TERMINAL_STATES, };
const LIVE_RUN_STATES = new Set(["running", "cancelling", "awaiting_approval"]);
function projectRawRun(run) {
    const deduped = new Map();
    let maxSeq = run.activityCount ?? 0;
    for (const raw of run.activities ?? []) {
        const norm = normalizeWalkthroughActivity(raw);
        if (!norm)
            continue;
        const existing = deduped.get(norm.activityId);
        if (!existing || existing.sequence < norm.sequence) {
            deduped.set(norm.activityId, {
                ...norm,
                startedSequence: existing ? existing.startedSequence : norm.startedSequence,
            });
        }
        if (norm.sequence > maxSeq)
            maxSeq = norm.sequence;
    }
    const activities = retainBoundedActivities(Array.from(deduped.values()));
    const isLive = LIVE_RUN_STATES.has(run.state);
    return {
        id: run.id,
        conversation: run.conversation,
        text: run.text,
        state: run.state,
        revision: typeof run.revision === "number" ? run.revision : 0,
        createdAt: run.createdAt,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        checkpointBefore: run.checkpointBefore,
        checkpointAfter: run.checkpointAfter,
        response: run.response,
        error: run.error,
        activitySequence: Math.max(0, ...activities.map((a) => a.sequence)),
        activityCount: Math.max(run.activityCount ?? 0, activities.length),
        activities,
        progressSummary: computeWalkthroughProgressSummary(activities, isLive),
        isLive,
    };
}
export function mergeProjectedRun(previous, incomingRaw) {
    const incomingRev = typeof incomingRaw.revision === "number" ? incomingRaw.revision : 0;
    if (incomingRev < previous.revision) {
        return previous;
    }
    const incoming = projectRawRun(incomingRaw);
    const entries = new Map();
    for (const item of [...previous.activities, ...incoming.activities]) {
        const existing = entries.get(item.activityId);
        if (!existing || existing.sequence < item.sequence) {
            entries.set(item.activityId, {
                ...item,
                startedSequence: existing ? existing.startedSequence : item.startedSequence,
            });
        }
    }
    const activities = retainBoundedActivities(Array.from(entries.values()));
    const maxSeq = Math.max(previous.activitySequence, incoming.activitySequence, ...activities.map((a) => a.sequence));
    const state = WALKTHROUGH_TERMINAL_STATES.has(previous.state) && !WALKTHROUGH_TERMINAL_STATES.has(incoming.state)
        ? previous.state
        : incoming.state;
    const isLive = LIVE_RUN_STATES.has(state);
    return {
        ...incoming,
        state,
        revision: Math.max(previous.revision, incoming.revision),
        activities,
        activitySequence: maxSeq,
        activityCount: Math.max(previous.activityCount, incoming.activityCount, entries.size),
        progressSummary: computeWalkthroughProgressSummary(activities, isLive),
        isLive,
    };
}
export function applyActivitiesToProjectedRun(run, rawActivities) {
    if (WALKTHROUGH_TERMINAL_STATES.has(run.state)) {
        return { changed: false, run, accepted: [] };
    }
    let clock = Math.max(run.activitySequence, ...run.activities.map((a) => a.sequence), 0);
    let count = Math.max(0, run.activityCount, run.activities.length);
    const entries = new Map();
    for (const item of run.activities) {
        const prev = entries.get(item.activityId);
        if (!prev || prev.sequence < item.sequence) {
            entries.set(item.activityId, item);
        }
    }
    let syntheticSeq = clock;
    const normalizedInputs = rawActivities.map((raw) => {
        if (typeof raw.sequence === "number" && Number.isFinite(raw.sequence)) {
            return raw;
        }
        syntheticSeq += 1;
        return { ...raw, sequence: syntheticSeq };
    });
    const parsed = normalizedInputs
        .map(normalizeWalkthroughActivity)
        .filter((x) => x !== null)
        .sort((a, b) => a.sequence - b.sequence);
    const accepted = [];
    for (const item of parsed) {
        if (item.sequence <= clock) {
            continue;
        }
        const prev = entries.get(item.activityId);
        const merged = prev
            ? { ...item, startedSequence: prev.startedSequence }
            : item;
        if (!prev) {
            count += 1;
        }
        entries.set(merged.activityId, merged);
        clock = merged.sequence;
        accepted.push(merged);
    }
    if (accepted.length === 0) {
        return { changed: false, run, accepted: [] };
    }
    const activities = retainBoundedActivities(Array.from(entries.values()));
    const isLive = LIVE_RUN_STATES.has(run.state);
    return {
        changed: true,
        accepted,
        run: {
            ...run,
            activities,
            activitySequence: clock,
            activityCount: count,
            progressSummary: computeWalkthroughProgressSummary(activities, isLive),
            isLive,
        },
    };
}
/**
 * Deterministic event sequence gate + WalkthroughProjection state store.
 * Drops duplicate/out-of-order frames, flags sequence gaps for snapshot recovery,
 * freezes terminal runs, and maintains bounded deterministic activity projections.
 */
export class WalkthroughProjectionStore {
    lastSeq = 0;
    conversation;
    runs = [];
    previousActivitiesByRun = new Map();
    gateEventSeq(seq) {
        if (typeof seq !== "number" || !Number.isFinite(seq) || seq <= 0) {
            return "accept";
        }
        const normalized = Math.trunc(seq);
        if (normalized <= this.lastSeq) {
            return "drop_stale";
        }
        if (this.lastSeq > 0 && normalized > this.lastSeq + 1) {
            this.lastSeq = normalized;
            return "gap_resync";
        }
        this.lastSeq = normalized;
        return "accept";
    }
    applySnapshot(snapshot) {
        const snapSeq = typeof snapshot.seq === "number" && Number.isFinite(snapshot.seq) ? Math.trunc(snapshot.seq) : 0;
        if (snapSeq > 0 && snapSeq < this.lastSeq) {
            return false;
        }
        if (snapSeq > this.lastSeq) {
            this.lastSeq = snapSeq;
        }
        if (snapshot.conversation) {
            this.conversation = snapshot.conversation;
        }
        const prevById = new Map(this.runs.map((r) => [r.id, r]));
        const incomingRuns = Array.isArray(snapshot.runs) ? snapshot.runs : [];
        const nextRuns = [];
        for (const raw of incomingRuns) {
            if (!raw?.id)
                continue;
            const prev = prevById.get(raw.id);
            nextRuns.push(prev ? mergeProjectedRun(prev, raw) : projectRawRun(raw));
        }
        if (nextRuns.length > 0) {
            this.runs = this.trimRuns(nextRuns);
        }
        return true;
    }
    applyRun(run) {
        const idx = this.runs.findIndex((r) => r.id === run.id);
        let projected;
        if (idx !== -1) {
            projected = mergeProjectedRun(this.runs[idx], run);
            this.runs[idx] = projected;
        }
        else {
            projected = projectRawRun(run);
            this.runs.push(projected);
        }
        this.runs = this.trimRuns(this.runs);
        return projected;
    }
    applyActivities(runId, rawActivities) {
        let idx = this.runs.findIndex((r) => r.id === runId);
        if (idx === -1) {
            this.runs.push(projectRawRun({ id: runId, state: "running", revision: 0, activities: [] }));
            idx = this.runs.length - 1;
        }
        const res = applyActivitiesToProjectedRun(this.runs[idx], rawActivities);
        if (res.changed) {
            this.runs[idx] = res.run;
        }
        let prevMap = this.previousActivitiesByRun.get(runId);
        if (!prevMap) {
            prevMap = new Map();
            this.previousActivitiesByRun.set(runId, prevMap);
        }
        const delta = computeActivityPreviewDelta(res.run.activities, prevMap, false);
        return { ...res, delta };
    }
    getPreferredRun(pinnedRunId) {
        if (pinnedRunId) {
            const pinned = this.runs.find((r) => r.id === pinnedRunId);
            if (pinned)
                return pinned;
        }
        for (let i = this.runs.length - 1; i >= 0; i--) {
            if (LIVE_RUN_STATES.has(this.runs[i].state))
                return this.runs[i];
        }
        for (let i = this.runs.length - 1; i >= 0; i--) {
            if (this.runs[i].state !== "queued")
                return this.runs[i];
        }
        return this.runs[0];
    }
    getState() {
        return {
            lastSeq: this.lastSeq,
            conversation: this.conversation,
            preferredRunId: this.getPreferredRun()?.id,
            runs: this.runs,
        };
    }
    reset() {
        this.lastSeq = 0;
        this.conversation = undefined;
        this.runs = [];
        this.previousActivitiesByRun.clear();
    }
    trimRuns(runs) {
        const terminalIds = new Set(runs
            .filter((r) => WALKTHROUGH_TERMINAL_STATES.has(r.state))
            .slice(-12)
            .map((r) => r.id));
        return runs.filter((r) => !WALKTHROUGH_TERMINAL_STATES.has(r.state) || terminalIds.has(r.id));
    }
}
//# sourceMappingURL=walkthroughProjection.js.map