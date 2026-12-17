// [LAYER: INFRASTRUCTURE]
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { registerDomainSecurityGuard } from "@domain/interfaces/index"
import { AudioTranscriber } from "../transcriber"

describe("AudioTranscriber cloud fallback & auth fail-fast", () => {
	const originalFetch = globalThis.fetch

	beforeEach(() => {
		registerDomainSecurityGuard({
			resolveSafeWorkspacePath: async () => null,
			assertPublicHttpUrl: async (rawUrl: string) => new URL(rawUrl),
			assertSafeBrowserCdpUrl: async (rawUrl: string) => new URL(rawUrl),
			readBoundedText: async (response: Response) => response.text(),
			assertSafeGitPath: (p: string) => p,
			assertSafeGitRef: (r: string) => r,
		})
	})

	afterEach(() => {
		globalThis.fetch = originalFetch
		vi.restoreAllMocks()
	})

	it("fails over Groq 500 -> OpenAI 401 fail-fast (skipping whisper-1) -> Gemini 200 with header key", async () => {
		const calls: Array<{ url: string; headers: Record<string, string> }> = []
		globalThis.fetch = vi.fn().mockImplementation(async (input: string | URL, init?: RequestInit) => {
			const url = String(input)
			const headers = (init?.headers ?? {}) as Record<string, string>
			calls.push({ url, headers })

			if (url.includes("api.groq.com")) {
				return new Response(JSON.stringify({ error: { message: "Groq overloaded" } }), { status: 503 })
			}
			if (url.includes("api.openai.com")) {
				return new Response(JSON.stringify({ error: { message: "Incorrect API key provided" } }), { status: 401 })
			}
			if (url.includes("generativelanguage.googleapis.com")) {
				return new Response(
					JSON.stringify({
						candidates: [{ content: { parts: [{ text: "Deploy the streaming diff fix." }] } }],
					}),
					{ status: 200 },
				)
			}
			return new Response("not found", { status: 404 })
		}) as unknown as typeof fetch

		const transcriber = new AudioTranscriber()
		const result = await transcriber.transcribe({
			audio: Buffer.from("fake-wav-data"),
			mimeType: "audio/wav",
			ext: ".wav",
			language: "en",
			prompt: "StreamingDiffCard",
			apiKeys: {
				groqApiKey: "gsk_test",
				openAiApiKey: "sk_bad",
				geminiApiKey: "AIza_good",
			},
		})

		expect(result.provider).toBe("gemini")
		expect(result.model).toBe("gemini-2.5-flash")
		expect(result.text).toBe("Deploy the streaming diff fix.")

		// Groq tried both models (2 calls on 503), OpenAI failed fast on 401 (1 call only!), Gemini succeeded on 1st call
		const groqCalls = calls.filter((c) => c.url.includes("api.groq.com"))
		const openaiCalls = calls.filter((c) => c.url.includes("api.openai.com"))
		const geminiCalls = calls.filter((c) => c.url.includes("generativelanguage.googleapis.com"))
		expect(groqCalls).toHaveLength(2)
		expect(openaiCalls).toHaveLength(1)
		expect(geminiCalls).toHaveLength(1)
		// Security invariant: Gemini API key MUST be passed via header, NEVER in URL query string
		expect(geminiCalls[0]?.url).not.toContain("AIza_good")
		expect(geminiCalls[0]?.headers["x-goog-api-key"]).toBe("AIza_good")
	})
})
