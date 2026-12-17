// [LAYER: CORE]
import { afterEach, describe, expect, it, vi } from "vitest"
import { controlVoiceCapture } from "@core/controller/runtime/controlVoiceCapture"
import { transcribeAudio } from "@core/controller/runtime/transcribeAudio"
import type { IController } from "@core/controller/types"
import {
	getAudioTranscriber,
	getNativeVoiceCapture,
	type IAudioTranscriber,
	type INativeVoiceCapture,
	registerAudioTranscriber,
	registerNativeVoiceCapture,
} from "@domain/interfaces/index"
import { AudioTranscribeRequest, VoiceCaptureRequest } from "@shared/proto/dietcode/runtime"

function makeMockController(secrets: Record<string, string> = {}): IController {
	return {
		storage: {
			secrets: {
				get: (key: string) => secrets[key],
			},
		},
	} as unknown as IController
}

describe("RuntimeService.transcribeAudio & controlVoiceCapture handlers", () => {
	const previousTranscriber = getAudioTranscriber()
	const previousCapture = getNativeVoiceCapture()

	afterEach(() => {
		if (previousTranscriber) {
			registerAudioTranscriber(previousTranscriber)
		}
		if (previousCapture) {
			registerNativeVoiceCapture(previousCapture)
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

	it("handles controlVoiceCapture start, stop -> transcribe, cancel, and status cleanly", async () => {
		const mockCapture: INativeVoiceCapture = {
			start: vi.fn().mockResolvedValue({ backend: "ffmpeg" }),
			stop: vi.fn().mockResolvedValue({
				audio: Buffer.from("RIFF-wav-bytes"),
				mimeType: "audio/wav",
				ext: ".wav",
				backend: "ffmpeg",
				durationMs: 1400,
			}),
			cancel: vi.fn().mockResolvedValue(undefined),
			getStatus: vi.fn().mockReturnValue({ capturing: false, available: true, availableBackend: "ffmpeg" }),
			getLastRecording: vi.fn().mockReturnValue(null),
			clearLastRecording: vi.fn(),
			dispose: vi.fn().mockResolvedValue(undefined),
		}
		const mockTranscribe = vi.fn().mockResolvedValue({
			text: "Hello from host mic",
			provider: "openai",
			model: "gpt-4o-mini-transcribe",
			durationMs: 310,
		})
		registerNativeVoiceCapture(mockCapture)
		registerAudioTranscriber({ transcribe: mockTranscribe } as IAudioTranscriber)

		const controller = makeMockController({ openAiApiKey: "sk_host" })

		const started = await controlVoiceCapture(controller, VoiceCaptureRequest.create({ action: "start" }))
		expect(started.ok).toBe(true)
		expect(JSON.parse(started.json)).toEqual({ capturing: true, backend: "ffmpeg" })

		const stopped = await controlVoiceCapture(
			controller,
			VoiceCaptureRequest.create({ action: "stop", language: "en", prompt: "MEOWACC" }),
		)
		expect(stopped.ok).toBe(true)
		expect(JSON.parse(stopped.json)).toMatchObject({
			text: "Hello from host mic",
			provider: "openai",
			backend: "ffmpeg",
		})
		expect(mockCapture.clearLastRecording).toHaveBeenCalledTimes(1)

		const cancelled = await controlVoiceCapture(controller, VoiceCaptureRequest.create({ action: "cancel" }))
		expect(cancelled.ok).toBe(true)
		expect(mockCapture.cancel).toHaveBeenCalledTimes(1)
	})

	it("rejects digitally silent PCM WAV recordings before calling Whisper and supports zero-loss host retry", async () => {
		// Build a 1.2s silent 16kHz 16-bit mono PCM WAV buffer
		const dataSize = 16000 * 1.2 * 2
		const silentWav = Buffer.alloc(44 + dataSize)
		silentWav.write("RIFF", 0, "ascii")
		silentWav.writeUInt32LE(36 + dataSize, 4)
		silentWav.write("WAVE", 8, "ascii")
		silentWav.write("fmt ", 12, "ascii")
		silentWav.writeUInt32LE(16, 16)
		silentWav.writeUInt16LE(1, 20)
		silentWav.writeUInt16LE(1, 22)
		silentWav.writeUInt32LE(16000, 24)
		silentWav.writeUInt32LE(32000, 28)
		silentWav.writeUInt16LE(2, 32)
		silentWav.writeUInt16LE(16, 34)
		silentWav.write("data", 36, "ascii")
		silentWav.writeUInt32LE(dataSize, 40)

		const spokenRecording = {
			audio: Buffer.from("RIFF-spoken-payload"),
			mimeType: "audio/wav",
			ext: ".wav",
			backend: "ffmpeg",
			durationMs: 1500,
		}
		let retained: typeof spokenRecording | null = null
		const mockCapture: INativeVoiceCapture = {
			start: vi.fn().mockResolvedValue({ backend: "ffmpeg" }),
			stop: vi
				.fn()
				.mockResolvedValueOnce({ ...spokenRecording, audio: silentWav })
				.mockImplementationOnce(async () => {
					retained = spokenRecording
					return spokenRecording
				}),
			cancel: vi.fn().mockResolvedValue(undefined),
			getStatus: vi.fn().mockReturnValue({ capturing: false, available: true, availableBackend: "ffmpeg" }),
			getLastRecording: vi.fn(() => retained),
			clearLastRecording: vi.fn(() => {
				retained = null
			}),
			dispose: vi.fn().mockResolvedValue(undefined),
		}
		const mockTranscribe = vi
			.fn()
			.mockRejectedValueOnce(new Error("Groq 503 overloaded"))
			.mockResolvedValueOnce({
				text: "Retried host transcript",
				provider: "groq",
				model: "whisper-large-v3-turbo",
				durationMs: 180,
			})
		registerNativeVoiceCapture(mockCapture)
		registerAudioTranscriber({ transcribe: mockTranscribe } as IAudioTranscriber)

		const controller = makeMockController({ groqApiKey: "gsk_host" })

		// 1. Silent WAV must be rejected before hitting transcriber (prevents Whisper hallucinations)
		const silentRes = await controlVoiceCapture(controller, VoiceCaptureRequest.create({ action: "stop" }))
		expect(silentRes.ok).toBe(false)
		expect(silentRes.error).toContain("No microphone signal detected")
		expect(JSON.parse(silentRes.json)).toMatchObject({ silent: true, retryable: false })
		expect(mockTranscribe).not.toHaveBeenCalled()

		// 2. Spoken recording fails transiently -> retained for action="retry"
		const failedRes = await controlVoiceCapture(controller, VoiceCaptureRequest.create({ action: "stop" }))
		expect(failedRes.ok).toBe(false)
		expect(failedRes.error).toContain("Groq 503 overloaded")
		expect(JSON.parse(failedRes.json)).toEqual({ retryable: true })
		expect(retained).not.toBeNull()

		// 3. Retry succeeds with retained recording and clears buffer afterwards
		const retriedRes = await controlVoiceCapture(controller, VoiceCaptureRequest.create({ action: "retry" }))
		expect(retriedRes.ok).toBe(true)
		expect(JSON.parse(retriedRes.json)).toMatchObject({ text: "Retried host transcript", backend: "ffmpeg" })
		expect(retained).toBeNull()
	})
})
