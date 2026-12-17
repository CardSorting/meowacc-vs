// [LAYER: PLUMBING]
import { describe, expect, it } from "vitest"
import {
	buildMultipartAudioBody,
	decodeBoundedAudioBase64,
	extractSafeProviderErrorDetail,
	getNativeCaptureSpecs,
	normalizeAudioMimeType,
	resolveSttProviderOrder,
} from "../audio"

describe("audio plumbing for speech-to-text", () => {
	it("normalizes audio MIME types with codec parameters and rejects non-audio MIME types", () => {
		expect(normalizeAudioMimeType("audio/webm;codecs=opus")).toEqual({ mimeType: "audio/webm", ext: ".webm" })
		expect(normalizeAudioMimeType("AUDIO/MP4")).toEqual({ mimeType: "audio/mp4", ext: ".m4a" })
		expect(normalizeAudioMimeType("audio/wav")).toEqual({ mimeType: "audio/wav", ext: ".wav" })
		expect(normalizeAudioMimeType("text/plain")).toBeNull()
		expect(normalizeAudioMimeType("application/javascript")).toBeNull()
		expect(normalizeAudioMimeType("")).toBeNull()
	})

	it("decodes bounded base64 payloads, strips data URIs, and rejects oversized or corrupt input", () => {
		const sample = Buffer.from("RIFF-wave-sample", "utf8")
		const b64 = sample.toString("base64")
		expect(decodeBoundedAudioBase64(b64).equals(sample)).toBe(true)
		expect(decodeBoundedAudioBase64(`data:audio/webm;base64,${b64}`).equals(sample)).toBe(true)

		expect(() => decodeBoundedAudioBase64("")).toThrow(/empty/i)
		expect(() => decodeBoundedAudioBase64("not!valid@base64")).toThrow(/valid base64/i)
		expect(() => decodeBoundedAudioBase64(b64, 4)).toThrow(/exceeds maximum/i)
	})

	it("orders Groq Whisper before OpenAI and Gemini and extracts sanitized provider errors", () => {
		const allThree = resolveSttProviderOrder({ groqApiKey: "gsk_123", openAiApiKey: "sk_456", geminiApiKey: "AIza_789" })
		expect(allThree.map((r) => r.provider)).toEqual(["groq", "openai", "gemini"])
		expect(allThree[0]?.models[0]).toBe("whisper-large-v3-turbo")
		expect(allThree[1]?.models).toEqual(["gpt-4o-mini-transcribe", "whisper-1"])
		expect(allThree[2]?.models).toEqual(["gemini-2.5-flash", "gemini-2.0-flash"])

		const nativeOnly = resolveSttProviderOrder({ openAiNativeApiKey: "sk_native" })
		expect(nativeOnly).toHaveLength(1)
		expect(nativeOnly[0]?.provider).toBe("openai")
		expect(nativeOnly[0]?.apiKey).toBe("sk_native")

		expect(resolveSttProviderOrder({})).toEqual([])
		expect(extractSafeProviderErrorDetail(JSON.stringify({ error: { message: "Invalid API key" } }), 401)).toBe(
			"Invalid API key",
		)
		expect(extractSafeProviderErrorDetail("plain gateway error", 502)).toBe("HTTP 502")
	})

	it("builds RFC 7578 multipart audio bodies and sanitizes unsafe filenames", () => {
		const body = buildMultipartAudioBody({
			boundary: "BOUND123",
			audio: Buffer.from("abc", "utf8"),
			filename: 'bad"\r\nname.webm',
			mimeType: "audio/webm",
			fields: { model: "whisper-1", language: "en", prompt: undefined },
		})
		const text = body.toString("utf8")
		expect(text).toContain('--BOUND123\r\nContent-Disposition: form-data; name="model"\r\n\r\nwhisper-1\r\n')
		expect(text).toContain('filename="bad___name.webm"')
		expect(text).toContain("Content-Type: audio/webm\r\n\r\nabc\r\n--BOUND123--\r\n")
	})

	it("builds cross-platform 16kHz PCM WAV native capture specs for darwin, linux, and win32", () => {
		const macSpecs = getNativeCaptureSpecs("darwin", "/tmp/a.wav")
		expect(macSpecs.map((s) => s.binary)).toEqual(["rec", "ffmpeg"])
		expect(macSpecs[1]?.stopMethod).toBe("stdin-q")

		const linuxSpecs = getNativeCaptureSpecs("linux", "/tmp/a.wav")
		expect(linuxSpecs.map((s) => s.binary)).toEqual(["pw-record", "parecord", "arecord", "rec", "ffmpeg"])

		const winSpecs = getNativeCaptureSpecs("win32", "C:\\temp\\a.wav")
		expect(winSpecs.map((s) => s.binary)).toEqual(["ffmpeg", "sox"])
		expect(winSpecs[0]?.args).toContain("dshow")
	})
})
