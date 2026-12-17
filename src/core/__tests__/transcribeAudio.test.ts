// [LAYER: CORE]
import { afterEach, describe, expect, it, vi } from "vitest"
import { transcribeAudio } from "@core/controller/runtime/transcribeAudio"
import type { IController } from "@core/controller/types"
import {
	getAudioTranscriber,
	type IAudioTranscriber,
	registerAudioTranscriber,
} from "@domain/interfaces/index"
import { AudioTranscribeRequest } from "@shared/proto/dietcode/runtime"

function makeMockController(secrets: Record<string, string> = {}): IController {
	return {
		storage: {
			secrets: {
				get: (key: string) => secrets[key],
			},
		},
	} as unknown as IController
}

describe("RuntimeService.transcribeAudio handler", () => {
	const previousTranscriber = getAudioTranscriber()

	afterEach(() => {
		if (previousTranscriber) {
			registerAudioTranscriber(previousTranscriber)
		}
	})

	it("validates MIME type and base64 payload before invoking transcriber", async () => {
		const mockTranscribe = vi.fn()
		registerAudioTranscriber({ transcribe: mockTranscribe } as IAudioTranscriber)

		const badMime = await transcribeAudio(
			makeMockController(),
			AudioTranscribeRequest.create({ audioBase64: "YWJj", mimeType: "text/html" }),
		)
		expect(badMime.ok).toBe(false)
		expect(badMime.error).toContain("Unsupported audio format")
		expect(mockTranscribe).not.toHaveBeenCalled()

		const badB64 = await transcribeAudio(
			makeMockController(),
			AudioTranscribeRequest.create({ audioBase64: "!!!", mimeType: "audio/webm" }),
		)
		expect(badB64.ok).toBe(false)
		expect(badB64.error).toContain("valid base64")
		expect(mockTranscribe).not.toHaveBeenCalled()
	})

	it("routes decoded audio and secret keys to IAudioTranscriber and returns JSON transcript", async () => {
		const mockTranscribe = vi.fn().mockResolvedValue({
			text: "Refactor the terminal parser",
			provider: "groq",
			model: "whisper-large-v3-turbo",
			durationMs: 240,
		})
		registerAudioTranscriber({ transcribe: mockTranscribe } as IAudioTranscriber)

		const res = await transcribeAudio(
			makeMockController({ groqApiKey: "gsk_secret", openAiApiKey: "sk_secret", geminiApiKey: "AIza_secret" }),
			AudioTranscribeRequest.create({
				audioBase64: Buffer.from("fake-opus-bytes").toString("base64"),
				mimeType: "audio/webm;codecs=opus",
				language: "en",
			}),
		)

		expect(res.ok).toBe(true)
		expect(JSON.parse(res.json)).toEqual({
			text: "Refactor the terminal parser",
			provider: "groq",
			model: "whisper-large-v3-turbo",
			durationMs: 240,
		})
		expect(mockTranscribe).toHaveBeenCalledWith(
			expect.objectContaining({
				mimeType: "audio/webm",
				ext: ".webm",
				language: "en",
				apiKeys: {
					groqApiKey: "gsk_secret",
					openAiApiKey: "sk_secret",
					openAiNativeApiKey: undefined,
					geminiApiKey: "AIza_secret",
				},
			}),
			undefined,
		)
	})
})
