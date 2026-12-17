// [LAYER: PLUMBING]
import { describe, expect, it } from "vitest"
import {
	buildMultipartAudioBody,
	decodeBoundedAudioBase64,
	extractSafeProviderErrorDetail,
	getNativeCaptureSpecs,
	inspectPcmWavAudio,
	normalizeAudioMimeType,
	parseAvfoundationAudioDevice,
	parseDshowAudioDevice,
	resolveSttProviderOrder,
} from "../audio"

function buildTestPcmWav(durationMs: number, amplitude: number): Buffer {
	const sampleRate = 16000
	const sampleCount = Math.round((sampleRate * durationMs) / 1000)
	const dataSize = sampleCount * 2
	const buf = Buffer.alloc(44 + dataSize)
	buf.write("RIFF", 0, "ascii")
	buf.writeUInt32LE(36 + dataSize, 4)
	buf.write("WAVE", 8, "ascii")
	buf.write("fmt ", 12, "ascii")
	buf.writeUInt32LE(16, 16) // PCM fmt chunk size
	buf.writeUInt16LE(1, 20) // PCM format
	buf.writeUInt16LE(1, 22) // mono
	buf.writeUInt32LE(sampleRate, 24)
	buf.writeUInt32LE(sampleRate * 2, 28) // byte rate
	buf.writeUInt16LE(2, 32) // block align
	buf.writeUInt16LE(16, 34) // bits per sample
	buf.write("data", 36, "ascii")
	buf.writeUInt32LE(dataSize, 40)
	for (let i = 0; i < sampleCount; i += 1) {
		const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * amplitude * 32767)
		buf.writeInt16LE(sample, 44 + i * 2)
	}
	return buf
}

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
		const macSpecs = getNativeCaptureSpecs("darwin", "/tmp/a.wav", { darwinAvfoundationInput: ":1" })
		expect(macSpecs.map((s) => s.binary)).toEqual(["rec", "ffmpeg"])
		expect(macSpecs[1]?.stopMethod).toBe("stdin-q")
		expect(macSpecs[1]?.args).toContain(":1")

		const linuxSpecs = getNativeCaptureSpecs("linux", "/tmp/a.wav")
		expect(linuxSpecs.map((s) => s.binary)).toEqual(["pw-record", "parecord", "arecord", "rec", "ffmpeg", "ffmpeg"])
		expect(linuxSpecs[4]?.args).toContain("pulse")
		expect(linuxSpecs[5]?.args).toContain("alsa")

		const winSpecs = getNativeCaptureSpecs("win32", "C:\\temp\\a.wav", {
			win32DshowAudioDevice: "Microphone Array (Realtek(R) Audio)",
		})
		expect(winSpecs.map((s) => s.binary)).toEqual(["ffmpeg", "sox"])
		expect(winSpecs[0]?.args).toContain("dshow")
		expect(winSpecs[0]?.args).toContain("audio=Microphone Array (Realtek(R) Audio)")
	})

	it("parses macOS avfoundation and Windows dshow audio devices while skipping virtual loopback mics", () => {
		const macStderr = [
			"[AVFoundation indev @ 0x600001] AVFoundation video devices:",
			"[AVFoundation indev @ 0x600001] [0] FaceTime HD Camera",
			"[AVFoundation indev @ 0x600001] AVFoundation audio devices:",
			"[AVFoundation indev @ 0x600001] [0] BlackHole 2ch",
			"[AVFoundation indev @ 0x600001] [1] MacBook Pro Microphone",
		].join("\n")
		expect(parseAvfoundationAudioDevice(macStderr)).toBe(":1")
		expect(parseAvfoundationAudioDevice("")).toBe(":0")

		const winStderr = [
			'[dshow @ 000002] "VB-Audio Virtual Cable" (audio)',
			'[dshow @ 000002]   Alternative name "@device_cm_{123}"',
			'[dshow @ 000002] "Microphone Array (Realtek(R) Audio)" (audio)',
			'[dshow @ 000002]   Alternative name "@device_cm_{456}"',
		].join("\n")
		expect(parseDshowAudioDevice(winStderr)).toBe("Microphone Array (Realtek(R) Audio)")
		expect(parseDshowAudioDevice("no devices")).toBeNull()
	})

	it("inspects 16-bit PCM WAV buffers to detect digital silence vs spoken audio accurately", () => {
		const silentWav = buildTestPcmWav(1200, 0)
		const silentInfo = inspectPcmWavAudio(silentWav)
		expect(silentInfo).toMatchObject({ valid: true, durationMs: 1200, isSilent: true, peakLevel: 0 })

		const voiceWav = buildTestPcmWav(1000, 0.5)
		const voiceInfo = inspectPcmWavAudio(voiceWav)
		expect(voiceInfo.valid).toBe(true)
		expect(voiceInfo.durationMs).toBe(1000)
		expect(voiceInfo.isSilent).toBe(false)
		expect(voiceInfo.peakLevel).toBeGreaterThan(0.45)

		expect(inspectPcmWavAudio(Buffer.from("not-a-wav")).valid).toBe(false)
	})
})
