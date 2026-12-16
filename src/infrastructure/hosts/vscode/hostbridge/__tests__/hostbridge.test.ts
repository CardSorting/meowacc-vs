/** [LAYER: INFRASTRUCTURE] */
import { getDiffContentProvider, resetDiffContentProvider } from "@infrastructure/hosts/vscode/diffProvider"
import { createHostRpcClient } from "@infrastructure/hosts/vscode/hostbridge/client/host-rpc-client-base"
import { assertSafeExternalUrl } from "@infrastructure/hosts/vscode/hostbridge/env/openExternal"
import { HostBridgeRpcHandler } from "@infrastructure/hosts/vscode/hostbridge/handler"
import { createHostServiceRegistry } from "@infrastructure/hosts/vscode/hostbridge/service-registry"
import { RpcError, RpcErrorCode } from "@plumbing/errors"
import { describe, expect, it, vi } from "vitest"

vi.mock("vscode", () => ({
	env: { openExternal: vi.fn() },
	Uri: { parse: vi.fn((s: string) => s) },
	EventEmitter: class {
		public event = () => ({ dispose: () => {} })
		public fire = vi.fn()
		public dispose = vi.fn()
	},
}))

describe("HostBridgeRpcHandler, Client & URI Security (hardened)", () => {
	it("dispatches unary and streaming host RPCs with AbortSignal cancellation", async () => {
		const registry = createHostServiceRegistry("demo")
		const cleanupSpy = vi.fn()
		let signalAborted = false

		registry.registerMethod("greet", async (req: { name: string }) => ({
			greeting: `Hello, ${req.name}`,
		}))

		registry.registerMethod(
			"subscribeToTicks",
			async (_req, responseStream, requestId, signal) => {
				signal?.addEventListener("abort", () => {
					signalAborted = true
				})
				if (requestId) {
					handler.getRegistry().registerRequest(requestId, cleanupSpy)
				}
				await responseStream({ tick: 1 }, false)
				await responseStream({ tick: 2 }, false)
			},
			{ isStreaming: true },
		)

		const handler = new HostBridgeRpcHandler({
			"host.DemoService": {
				requestHandler: registry.handleRequest,
				streamingHandler: registry.handleStreamingRequest,
			},
		})

		const demoServiceDef = {
			name: "DemoService",
			fullName: "host.DemoService",
			methods: {
				greet: {
					name: "greet",
					requestType: { create: (v?: Partial<{ name: string }>) => ({ name: "", ...v }) },
					responseType: { create: (v?: Partial<{ greeting: string }>) => ({ greeting: "", ...v }) },
					requestStream: false,
					responseStream: false,
					options: {},
				},
				subscribeToTicks: {
					name: "subscribeToTicks",
					requestType: { create: () => ({}) },
					responseType: { create: (v?: Partial<{ tick: number }>) => ({ tick: 0, ...v }) },
					requestStream: false,
					responseStream: true,
					options: {},
				},
			},
		} as const

		const client = createHostRpcClient(demoServiceDef, handler)

		const res = await client.greet({ name: "World" })
		expect(res).toEqual({ greeting: "Hello, World" })

		const received: Array<{ tick: number }> = []
		const onComplete = vi.fn()

		const cancel = client.subscribeToTicks(
			{},
			{
				onResponse: (msg) => received.push(msg),
				onComplete,
			},
		)

		await new Promise((r) => setTimeout(r, 15))
		expect(received).toEqual([{ tick: 1 }, { tick: 2 }])

		cancel()
		expect(signalAborted).toBe(true)
		expect(cleanupSpy).toHaveBeenCalledTimes(1)
		expect(onComplete).toHaveBeenCalledTimes(1)
	})

	it("isolates synchronous throws in streaming handlers and enforces unary deadlines", async () => {
		const handler = new HostBridgeRpcHandler({
			"host.FaultyService": {
				requestHandler: async () => {
					await new Promise((r) => setTimeout(r, 200))
					return {}
				},
				streamingHandler: () => {
					throw new Error("sync boom")
				},
			},
		})

		await expect(
			handler.handleUnary("host.FaultyService", "slow", {}, { timeoutMs: 20 }),
		).rejects.toMatchObject({ code: RpcErrorCode.DEADLINE_EXCEEDED })

		const streamError = await new Promise<Error>((resolve) => {
			handler.handleStreaming("host.FaultyService", "broken", {}, "s1", {
				onResponse: () => {},
				onError: resolve,
			})
		})
		expect(streamError).toBeInstanceOf(RpcError)
		expect(streamError.message).toBe("sync boom")

		const missingError = await new Promise<Error>((resolve) => {
			handler.handleStreaming("host.DoesNotExist", "x", {}, "s2", {
				onResponse: () => {},
				onError: resolve,
			})
		})
		expect((missingError as RpcError).code).toBe(RpcErrorCode.UNIMPLEMENTED)
	})

	it("strictly allowlists external URL schemes in openExternal", () => {
		expect(assertSafeExternalUrl("https://example.com/docs").protocol).toBe("https:")
		expect(assertSafeExternalUrl("http://localhost:3000").protocol).toBe("http:")
		expect(assertSafeExternalUrl("mailto:dev@example.com").protocol).toBe("mailto:")

		expect(() => assertSafeExternalUrl("file:///etc/passwd")).toThrowError(RpcError)
		expect(() => assertSafeExternalUrl("javascript:alert(1)")).toThrowError(RpcError)
		expect(() => assertSafeExternalUrl("command:workbench.action.quit")).toThrowError(RpcError)

		try {
			assertSafeExternalUrl("file:///etc/passwd")
		} catch (error) {
			expect((error as RpcError).code).toBe(RpcErrorCode.PERMISSION_DENIED)
		}

		try {
			assertSafeExternalUrl("not a url")
		} catch (error) {
			expect((error as RpcError).code).toBe(RpcErrorCode.INVALID_ARGUMENT)
		}
	})

	it("resets MeowAccDiffContentProvider singleton cleanly on dispose", () => {
		const p1 = getDiffContentProvider()
		p1.dispose()
		const p2 = getDiffContentProvider()
		expect(p2).not.toBe(p1)
		resetDiffContentProvider()
	})
})
