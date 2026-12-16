import { InMemoryRpcRecorder, RpcHandler, RpcMetrics, SubscriptionManager, abortableSleep, createMetricsMiddleware, defineMethodDescriptor, } from "@core/rpc/index";
import { RpcRequestRegistry } from "@plumbing/rpc-request-registry";
import { RpcError, RpcErrorCode } from "@plumbing/errors";
import { Logger } from "@infrastructure/logger";
import { describe, expect, it, vi } from "vitest";
describe("RpcHandler, RpcRequestRegistry, Metrics & Subscriptions (hardened)", () => {
    const mockController = {};
    function createHarness(handlers, options) {
        const posted = [];
        const postMessage = options?.postMessage ??
            vi.fn(async (msg) => {
                posted.push(msg);
                return true;
            });
        const registry = new RpcRequestRegistry();
        const recorder = new InMemoryRpcRecorder({ maxEntries: options?.maxRecordedEntries ?? 500 });
        const rpcHandler = new RpcHandler({
            serviceHandlers: handlers,
            registry,
            recorder,
            maxConcurrentRequests: options?.maxConcurrentRequests,
            middlewares: options?.middlewares,
        });
        return { posted, postMessage, registry, recorder, rpcHandler };
    }
    it("handles unary requests, executes middleware in onion order, and NEVER aborts signal on clean completion", async () => {
        const trace = [];
        let abortedOnCleanUnary = false;
        let abortedOnCleanStream = false;
        const mw1 = async (_ctx, _req, next) => {
            trace.push("mw1:before");
            await next();
            trace.push("mw1:after");
        };
        const mw2 = async (_ctx, _req, next) => {
            trace.push("mw2:before");
            await next();
            trace.push("mw2:after");
        };
        const metrics = new RpcMetrics();
        const { posted, postMessage, recorder, rpcHandler } = createHarness({
            "app.DemoService": {
                echo: defineMethodDescriptor({
                    isStreaming: false,
                    handler: async (_c, req, ctx) => {
                        ctx?.signal.addEventListener("abort", () => {
                            abortedOnCleanUnary = true;
                        });
                        trace.push("handler");
                        return { echoed: req.text };
                    },
                }),
                finite: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async (_c, _req, stream, _id, ctx) => {
                        ctx?.signal.addEventListener("abort", () => {
                            abortedOnCleanStream = true;
                        });
                        await stream({ v: 1 }, true);
                    },
                }),
            },
        }, { middlewares: [createMetricsMiddleware(metrics), mw1, mw2] });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "echo",
            message: { text: "hello" },
            request_id: "req-1",
            is_streaming: false,
        });
        expect(trace).toEqual(["mw1:before", "mw2:before", "handler", "mw2:after", "mw1:after"]);
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "finite",
            message: {},
            request_id: "req-2",
            is_streaming: true,
        });
        expect(abortedOnCleanUnary).toBe(false);
        expect(abortedOnCleanStream).toBe(false);
        expect(posted[0]).toEqual({
            type: "grpc_response",
            grpc_response: {
                message: { echoed: "hello" },
                request_id: "req-1",
            },
        });
        expect(recorder.getEntries()[0]?.status).toBe("completed");
        const snap = metrics.getSnapshot();
        expect(snap["app.DemoService.echo"]?.calls).toBe(1);
        expect(snap["app.DemoService.echo"]?.errors).toBe(0);
        expect(snap["app.DemoService.echo"]?.inFlight).toBe(0);
    });
    it("returns structured RpcErrorCode for malformed envelopes, unknown services, unary/stream mismatch, and handler errors", async () => {
        const { posted, postMessage, rpcHandler } = createHarness({
            "app.DemoService": {
                unaryOnly: defineMethodDescriptor({
                    isStreaming: false,
                    handler: async () => {
                        throw new RpcError(RpcErrorCode.NOT_FOUND, "item missing", { id: 42 });
                    },
                }),
                streamOnly: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async () => { },
                }),
            },
        });
        await rpcHandler.handleRequest(mockController, postMessage, null);
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.Missing",
            method: "x",
            message: {},
            request_id: "r1",
            is_streaming: false,
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "streamOnly",
            message: {},
            request_id: "r2",
            is_streaming: false,
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "unaryOnly",
            message: {},
            request_id: "r3",
            is_streaming: true,
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "unaryOnly",
            message: {},
            request_id: "r4",
            is_streaming: false,
        });
        expect(posted[0]?.grpc_response.error_code).toBe(RpcErrorCode.INVALID_ARGUMENT);
        expect(posted[1]?.grpc_response.error_code).toBe(RpcErrorCode.UNIMPLEMENTED);
        expect(posted[2]?.grpc_response.error_code).toBe(RpcErrorCode.INVALID_ARGUMENT);
        expect(posted[3]?.grpc_response.error_code).toBe(RpcErrorCode.INVALID_ARGUMENT);
        expect(posted[4]?.grpc_response.error_code).toBe(RpcErrorCode.NOT_FOUND);
        expect(posted[4]?.grpc_response.error_details).toEqual({ id: 42 });
    });
    it("auto-aborts streaming producers when the webview transport closes (postMessage returns false)", async () => {
        let signalAborted = false;
        let emitCount = 0;
        const { registry, rpcHandler } = createHarness({
            "app.DemoService": {
                emit: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async (_c, _req, stream, _id, ctx) => {
                        ctx?.signal.addEventListener("abort", () => {
                            signalAborted = true;
                        });
                        for (let i = 0; i < 5; i++) {
                            if (ctx?.signal.aborted) {
                                break;
                            }
                            emitCount++;
                            await stream({ i }, false);
                        }
                    },
                }),
            },
        }, {
            postMessage: async () => false, // Simulate disposed webview transport
        });
        await rpcHandler.handleRequest(mockController, async () => false, {
            service: "app.DemoService",
            method: "emit",
            message: {},
            request_id: "dead-transport-1",
            is_streaming: true,
        });
        expect(signalAborted).toBe(true);
        expect(emitCount).toBe(1);
        expect(registry.size).toBe(0);
    });
    it("rejects duplicate active request_ids, enforces maxConcurrentRequests, and bounds recorder memory", async () => {
        const { posted, postMessage, recorder, rpcHandler } = createHarness({
            "app.DemoService": {
                subscribeToA: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async (_c, _req, stream) => {
                        await stream({ ok: true }, false);
                    },
                }),
            },
        }, { maxConcurrentRequests: 1, maxRecordedEntries: 2 });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "subscribeToA",
            message: {},
            request_id: "sub-1",
            is_streaming: true,
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "subscribeToA",
            message: {},
            request_id: "sub-1",
            is_streaming: true,
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "subscribeToA",
            message: {},
            request_id: "sub-2",
            is_streaming: true,
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "subscribeToA",
            message: {},
            request_id: "sub-3",
            is_streaming: true,
        });
        expect(posted[1]?.grpc_response.error_code).toBe(RpcErrorCode.ALREADY_EXISTS);
        expect(posted[2]?.grpc_response.error_code).toBe(RpcErrorCode.RESOURCE_EXHAUSTED);
        const stats = recorder.getStats();
        expect(stats.retainedEntries).toBe(2);
        expect(stats.evictedEntries).toBeGreaterThanOrEqual(1);
        rpcHandler.dispose();
    });
    it("auto-terminates 0-chunk finite streams and blocks late emissions after errors", async () => {
        let capturedStream;
        const { posted, postMessage, registry, rpcHandler } = createHarness({
            "app.DemoService": {
                emptyStream: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async () => { },
                }),
                failingStream: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async (_c, _req, stream) => {
                        capturedStream = stream;
                        await stream({ step: 1 }, false);
                        throw new Error("mid-stream failure");
                    },
                }),
            },
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "emptyStream",
            message: {},
            request_id: "empty-1",
            is_streaming: true,
        });
        expect(posted[0]).toEqual({
            type: "grpc_response",
            grpc_response: {
                request_id: "empty-1",
                is_streaming: false,
            },
        });
        expect(registry.hasRequest("empty-1")).toBe(false);
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "failingStream",
            message: {},
            request_id: "fail-1",
            is_streaming: true,
        });
        await capturedStream?.({ step: 2 }, false);
        expect(posted.slice(1)).toEqual([
            {
                type: "grpc_response",
                grpc_response: {
                    message: { step: 1 },
                    request_id: "fail-1",
                    is_streaming: true,
                    sequence_number: 0,
                },
            },
            {
                type: "grpc_response",
                grpc_response: {
                    error: "mid-stream failure",
                    error_code: RpcErrorCode.INTERNAL,
                    error_details: undefined,
                    request_id: "fail-1",
                    is_streaming: false,
                },
            },
        ]);
    });
    it("enforces server-side unary deadlines via AbortSignal and DEADLINE_EXCEEDED", async () => {
        let observedAbort = false;
        const { posted, postMessage, rpcHandler } = createHarness({
            "app.DemoService": {
                slow: defineMethodDescriptor({
                    isStreaming: false,
                    handler: async (_c, _req, ctx) => {
                        const completed = await abortableSleep(5000, ctx?.signal);
                        observedAbort = !completed;
                        return { done: true };
                    },
                }),
            },
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "slow",
            message: {},
            request_id: "timeout-1",
            is_streaming: false,
            timeout_ms: 25,
        });
        await new Promise((r) => setTimeout(r, 15));
        expect(observedAbort).toBe(true);
        expect(posted).toHaveLength(1);
        expect(posted[0]?.grpc_response.error_code).toBe(RpcErrorCode.DEADLINE_EXCEEDED);
    });
    it("supports scope-based bulk cancellation for webview view re-resolution", async () => {
        const cleanupViewA = vi.fn();
        const cleanupViewB = vi.fn();
        const { postMessage, registry, rpcHandler } = createHarness({
            "app.DemoService": {
                subscribeToEvents: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async (_c, req, _stream, requestId) => {
                        if (requestId) {
                            registry.registerRequest(requestId, req.view === "A" ? cleanupViewA : cleanupViewB);
                        }
                    },
                }),
            },
        });
        await rpcHandler.handleRequest(mockController, postMessage, { service: "app.DemoService", method: "subscribeToEvents", message: { view: "A" }, request_id: "a1", is_streaming: true }, { scopeId: "view-A" });
        await rpcHandler.handleRequest(mockController, postMessage, { service: "app.DemoService", method: "subscribeToEvents", message: { view: "B" }, request_id: "b1", is_streaming: true }, { scopeId: "view-B" });
        expect(rpcHandler.cancelScope("view-A")).toBe(1);
        expect(cleanupViewA).toHaveBeenCalledTimes(1);
        expect(cleanupViewB).not.toHaveBeenCalled();
        expect(registry.hasRequest("a1")).toBe(false);
        expect(registry.hasRequest("b1")).toBe(true);
        rpcHandler.dispose();
    });
    it("prevents stale initial state snapshots from overwriting newer concurrent broadcasts", async () => {
        const manager = new SubscriptionManager("state", { mode: "state" });
        const received = [];
        let resolveInitial;
        const initialPromise = new Promise((resolve) => {
            resolveInitial = resolve;
        });
        const subscribePromise = manager.subscribe(async (evt) => {
            received.push(evt);
        }, () => initialPromise);
        await manager.broadcast({ version: 2 });
        resolveInitial({ version: 1 });
        await subscribePromise;
        expect(received).toEqual([{ version: 2 }]);
    });
    it("redacts tokens, URL credentials, registered secrets, and handles circular objects in Logger", () => {
        const logs = [];
        const unsub = Logger.subscribe((msg) => logs.push(msg));
        const unreg = Logger.registerSecret("my-ultra-secret-value");
        const circular = { ok: true };
        circular.self = circular;
        Logger.error("Failed: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig https://alice:hunter2@db.internal/x api_key=sk-1234567890abcdefghijklmnop my-ultra-secret-value", circular);
        unsub();
        unreg();
        expect(logs).toHaveLength(1);
        expect(logs[0]).not.toContain("eyJhbGciOiJIUzI1NiJ9");
        expect(logs[0]).not.toContain("hunter2");
        expect(logs[0]).not.toContain("sk-1234567890abcdefghijklmnop");
        expect(logs[0]).not.toContain("my-ultra-secret-value");
        expect(logs[0]).toContain("[Circular]");
        expect(logs[0]).toContain("[REDACTED]");
    });
    it("does not leak registry entries when stream encodeResponse throws on isLast, and handles sync add/cleanup", async () => {
        const { posted, postMessage, registry, rpcHandler } = createHarness({
            "app.DemoService": {
                brokenEncode: defineMethodDescriptor({
                    isStreaming: true,
                    encodeResponse: () => {
                        throw new Error("serialization failed");
                    },
                    handler: async (_c, _req, stream) => {
                        await stream({ bad: true }, true);
                    },
                }),
            },
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "brokenEncode",
            message: {},
            request_id: "enc-1",
            is_streaming: true,
        });
        expect(registry.size).toBe(0);
        expect(posted).toHaveLength(1);
        expect(posted[0]?.grpc_response.error_code).toBe(RpcErrorCode.INTERNAL);
        expect(posted[0]?.grpc_response.error).toContain("serialization failed");
        // Synchronous add() + immediate synchronous cleanup() must not leak subscriber
        const manager = new SubscriptionManager("sync");
        const unsubscribe = manager.add(async () => { });
        expect(manager.size).toBe(1);
        unsubscribe();
        expect(manager.size).toBe(0);
    });
    it("suppresses already-queued sendChain frames once transport fails and supports graceful drain()", async () => {
        const postSpy = vi.fn(async () => false);
        const { rpcHandler: streamHandler } = createHarness({
            "app.DemoService": {
                burst: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async (_c, _req, stream) => {
                        // Queue 3 chunks concurrently without awaiting each individually
                        const p1 = stream({ n: 1 }, false);
                        const p2 = stream({ n: 2 }, false);
                        const p3 = stream({ n: 3 }, true);
                        await Promise.all([p1, p2, p3]);
                    },
                }),
            },
        });
        await streamHandler.handleRequest(mockController, postSpy, {
            service: "app.DemoService",
            method: "burst",
            message: {},
            request_id: "burst-1",
            is_streaming: true,
        });
        // Only chunk 1 attempted postMessage; queued chunks 2 & 3 were suppressed after delivered === false!
        expect(postSpy).toHaveBeenCalledTimes(1);
        // Graceful drain(): waits for in-flight unary call, rejects new calls with UNAVAILABLE, cancels persistent sub
        let releaseUnary;
        const unaryFinished = new Promise((r) => {
            releaseUnary = r;
        });
        let subAborted = false;
        const { posted, postMessage, rpcHandler } = createHarness({
            "app.DemoService": {
                inFlight: defineMethodDescriptor({
                    isStreaming: false,
                    handler: async () => {
                        await unaryFinished;
                        return { ok: true };
                    },
                }),
                subscribeToIdle: defineMethodDescriptor({
                    isStreaming: true,
                    handler: async (_c, _req, _stream, _id, ctx) => {
                        ctx?.signal.addEventListener("abort", () => {
                            subAborted = true;
                        });
                    },
                }),
            },
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "subscribeToIdle",
            message: {},
            request_id: "drain-sub",
            is_streaming: true,
        });
        const unaryPromise = rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "inFlight",
            message: {},
            request_id: "drain-unary",
            is_streaming: false,
        });
        const drainPromise = rpcHandler.drain(2000);
        // New calls during drain are rejected immediately with UNAVAILABLE
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "inFlight",
            message: {},
            request_id: "drain-rejected",
            is_streaming: false,
        });
        expect(posted[0]?.grpc_response.error_code).toBe(RpcErrorCode.UNAVAILABLE);
        // Release the in-flight unary call — drain finishes cleanly and cancels the persistent subscription
        releaseUnary();
        await Promise.all([unaryPromise, drainPromise]);
        expect(posted[1]?.grpc_response.message).toEqual({ ok: true });
        expect(subAborted).toBe(true);
    });
    it("blocks prototype-polluting service/method names and tolerates failing postMessage on cancel", async () => {
        const { posted, postMessage, registry, rpcHandler } = createHarness({
            "app.DemoService": {
                ok: defineMethodDescriptor({ isStreaming: false, handler: async () => ({}) }),
            },
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "constructor",
            method: "toString",
            message: {},
            request_id: "proto-1",
            is_streaming: false,
        });
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "toString",
            message: {},
            request_id: "proto-2",
            is_streaming: false,
        });
        expect(posted[0]?.grpc_response.error_code).toBe(RpcErrorCode.UNIMPLEMENTED);
        expect(posted[1]?.grpc_response.error_code).toBe(RpcErrorCode.UNIMPLEMENTED);
        // Cancel ack throwing on closed webview must not throw out of handleCancel
        registry.registerRequest("c-fail", () => { });
        await expect(rpcHandler.handleCancel(async () => {
            throw new Error("webview closed");
        }, { request_id: "c-fail" })).resolves.toBeUndefined();
        // Overflowing 32-bit timeout_ms is rejected as INVALID_ARGUMENT instead of overflowing to 1ms
        await rpcHandler.handleRequest(mockController, postMessage, {
            service: "app.DemoService",
            method: "ok",
            message: {},
            request_id: "overflow-timeout",
            is_streaming: false,
            timeout_ms: 1e15,
        });
        expect(posted[2]?.grpc_response.error_code).toBe(RpcErrorCode.INVALID_ARGUMENT);
    });
});
//# sourceMappingURL=rpc-handler.test.js.map