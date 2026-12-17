// [LAYER: PLUMBING]

export const MAX_AUDIO_BYTES = 12 * 1024 * 1024
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/

const ALLOWED_AUDIO_MIME_TO_EXT: Record<string, string> = {
	"audio/webm": ".webm",
	"audio/mp4": ".m4a",
	"audio/m4a": ".m4a",
	"audio/x-m4a": ".m4a",
	"audio/ogg": ".ogg",
	"audio/wav": ".wav",
	"audio/x-wav": ".wav",
	"audio/wave": ".wav",
	"audio/mpeg": ".mp3",
	"audio/mp3": ".mp3",
	"audio/flac": ".flac",
}

export interface SttProviderRoute {
	provider: "groq" | "openai" | "gemini"
	apiKey: string
	endpointUrl: string
	models: readonly string[]
}

export function normalizeAudioMimeType(rawMime?: string): { mimeType: string; ext: string } | null {
	if (!rawMime || typeof rawMime !== "string") return null
	const base = rawMime.split(";")[0]?.trim().toLowerCase() ?? ""
	const ext = ALLOWED_AUDIO_MIME_TO_EXT[base]
	if (!ext) return null
	return { mimeType: base, ext }
}

/**
 * Validates and decodes base64-encoded audio with strict byte-size enforcement BEFORE allocation.
 */
export function decodeBoundedAudioBase64(rawBase64: string, maxBytes = MAX_AUDIO_BYTES): Buffer {
	const trimmed = rawBase64.trim()
	const payload = trimmed.startsWith("data:")
		? trimmed.slice(trimmed.indexOf(",") + 1).replace(/\s+/g, "")
		: trimmed.replace(/\s+/g, "")

	if (payload.length === 0) {
		throw new Error("Audio payload is empty.")
	}
	if (payload.length % 4 === 1 || !BASE64_PATTERN.test(payload)) {
		throw new Error("Audio payload is not valid base64.")
	}

	const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0
	const estimatedBytes = Math.floor((payload.length * 3) / 4) - padding
	if (estimatedBytes <= 0) {
		throw new Error("Audio payload is empty.")
	}
	if (estimatedBytes > maxBytes) {
		throw new Error(`Audio recording exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MiB).`)
	}

	const buf = Buffer.from(payload, "base64")
	if (buf.byteLength === 0) {
		throw new Error("Audio payload decoded to 0 bytes.")
	}
	if (buf.byteLength > maxBytes) {
		throw new Error(`Audio recording exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MiB).`)
	}
	return buf
}

/**
 * Deterministically orders cloud STT provider routes from already-configured API keys:
 * 1. Groq Whisper (`whisper-large-v3-turbo` -> `whisper-large-v3`) for sub-second latency
 * 2. OpenAI (`gpt-4o-mini-transcribe` -> `whisper-1`) for high-accuracy fallback
 * 3. Google Gemini (`gemini-2.5-flash` -> `gemini-2.0-flash`) native multimodal audio transcription
 */
export function resolveSttProviderOrder(keys: {
	groqApiKey?: string
	openAiApiKey?: string
	openAiNativeApiKey?: string
	geminiApiKey?: string
}): SttProviderRoute[] {
	const routes: SttProviderRoute[] = []
	const groq = keys.groqApiKey?.trim()
	if (groq) {
		routes.push({
			provider: "groq",
			apiKey: groq,
			endpointUrl: "https://api.groq.com/openai/v1/audio/transcriptions",
			models: ["whisper-large-v3-turbo", "whisper-large-v3"],
		})
	}
	const openai = keys.openAiApiKey?.trim() || keys.openAiNativeApiKey?.trim()
	if (openai) {
		routes.push({
			provider: "openai",
			apiKey: openai,
			endpointUrl: "https://api.openai.com/v1/audio/transcriptions",
			models: ["gpt-4o-mini-transcribe", "whisper-1"],
		})
	}
	const gemini = keys.geminiApiKey?.trim()
	if (gemini) {
		routes.push({
			provider: "gemini",
			apiKey: gemini,
			endpointUrl: "https://generativelanguage.googleapis.com/v1beta/models",
			models: ["gemini-2.5-flash", "gemini-2.0-flash"],
		})
	}
	return routes
}

/**
 * Extracts a concise, sanitized error detail from a provider JSON error body (capped at 160 chars).
 */
export function extractSafeProviderErrorDetail(rawBody: string, statusCode: number): string {
	try {
		const parsed = JSON.parse(rawBody) as { error?: { message?: string } | string; message?: string }
		const msg =
			typeof parsed.error === "string"
				? parsed.error
				: typeof parsed.error?.message === "string"
					? parsed.error.message
					: typeof parsed.message === "string"
						? parsed.message
						: ""
		const clean = msg.replace(/\s+/g, " ").trim()
		if (clean) {
			return clean.length > 160 ? `${clean.slice(0, 160)}…` : clean
		}
	} catch {
		// non-JSON error body
	}
	return `HTTP ${statusCode}`
}

/**
 * Builds an RFC 7578 `multipart/form-data` Buffer for audio upload without external dependencies.
 */
export function buildMultipartAudioBody(params: {
	boundary: string
	audio: Buffer
	filename: string
	mimeType: string
	fields: Record<string, string | undefined>
}): Buffer {
	const parts: Buffer[] = []
	const { boundary, audio, filename, mimeType, fields } = params
	const safeFilename = filename.replace(/["\r\n\\]/g, "_")

	for (const [key, value] of Object.entries(fields)) {
		if (value === undefined || value === "") continue
		parts.push(
			Buffer.from(
				`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
				"utf8",
			),
		)
	}

	parts.push(
		Buffer.from(
			`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safeFilename}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
			"utf8",
		),
	)
	parts.push(audio)
	parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"))
	return Buffer.concat(parts)
}

export interface NativeCaptureSpec {
	binary: string
	args: string[]
	stopMethod: "stdin-q" | "sigint"
}

/**
 * Parses `ffmpeg -f avfoundation -list_devices true -i ""` stderr output on macOS and returns
 * the best audio input index (preferring physical mics over virtual loopback devices like BlackHole/OBS).
 */
export function parseAvfoundationAudioDevice(stderrOutput: string): string {
	const lines = stderrOutput.split(/\r?\n/)
	let inAudioSection = false
	const devices: Array<{ index: string; name: string }> = []

	for (const line of lines) {
		if (/AVFoundation audio devices:/i.test(line)) {
			inAudioSection = true
			continue
		}
		if (/AVFoundation video devices:/i.test(line)) {
			inAudioSection = false
			continue
		}
		if (!inAudioSection) continue
		const m = /\[(\d+)\]\s+(.+)$/.exec(line)
		if (m?.[1] && m[2]) {
			devices.push({ index: m[1], name: m[2].trim() })
		}
	}

	if (devices.length === 0) return ":0"
	const nonVirtual = devices.find((d) => !/(blackhole|loopback|soundflower|virtual|teams|zoom|obs)/i.test(d.name))
	return `:${(nonVirtual ?? devices[0]!).index}`
}

/**
 * Parses `ffmpeg -f dshow -list_devices true -i dummy` stderr output on Windows and returns
 * the first DirectShow audio capture device name (required by dshow; `audio=default` does not exist).
 */
export function parseDshowAudioDevice(stderrOutput: string): string | null {
	const lines = stderrOutput.split(/\r?\n/)
	let inAudioSection = false
	const devices: string[] = []

	for (const line of lines) {
		if (/DirectShow audio devices/i.test(line)) {
			inAudioSection = true
			continue
		}
		if (/DirectShow video devices/i.test(line)) {
			inAudioSection = false
			continue
		}
		if (/Alternative name/i.test(line)) continue
		// Newer ffmpeg tags devices inline with `"Device Name" (audio)` even without section header
		const inlineAudio = /"([^"]+)"\s*\(audio\)/i.exec(line)
		if (inlineAudio?.[1]) {
			devices.push(inlineAudio[1].trim())
			continue
		}
		if (inAudioSection) {
			const quoted = /"([^"]+)"/.exec(line)
			if (quoted?.[1]) {
				devices.push(quoted[1].trim())
			}
		}
	}

	if (devices.length === 0) return null
	const nonVirtual = devices.find((name) => !/(vb-audio|virtual|cable output|stereo mix)/i.test(name))
	return nonVirtual ?? devices[0]!
}

export interface WavAudioInspection {
	valid: boolean
	durationMs: number
	peakLevel: number
	rmsLevel: number
	isSilent: boolean
}

/**
 * Inspects a 16-bit PCM RIFF/WAVE buffer to measure true duration, peak amplitude, and RMS energy,
 * allowing dead-silent/muted microphone recordings to be caught before Whisper hallucinates prose.
 */
export function inspectPcmWavAudio(wav: Buffer): WavAudioInspection {
	if (wav.byteLength < 44 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
		return { valid: false, durationMs: 0, peakLevel: 0, rmsLevel: 0, isSilent: false }
	}

	let offset = 12
	let sampleRate = 16000
	let channels = 1
	let bitsPerSample = 16
	let dataOffset = -1
	let dataSize = 0

	while (offset + 8 <= wav.byteLength) {
		const chunkId = wav.toString("ascii", offset, offset + 4)
		const chunkSize = wav.readUInt32LE(offset + 4)
		const payloadStart = offset + 8
		if (chunkId === "fmt " && payloadStart + 16 <= wav.byteLength) {
			channels = Math.max(1, wav.readUInt16LE(payloadStart + 2))
			sampleRate = Math.max(1, wav.readUInt32LE(payloadStart + 4))
			bitsPerSample = wav.readUInt16LE(payloadStart + 14)
		} else if (chunkId === "data") {
			dataOffset = payloadStart
			dataSize = Math.min(chunkSize, wav.byteLength - payloadStart)
			break
		}
		offset = payloadStart + chunkSize + (chunkSize % 2)
	}

	if (dataOffset === -1 || dataSize <= 0 || bitsPerSample !== 16) {
		return { valid: false, durationMs: 0, peakLevel: 0, rmsLevel: 0, isSilent: false }
	}

	const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8)
	const durationMs = Math.round((dataSize / bytesPerSecond) * 1000)
	const sampleCount = Math.floor(dataSize / 2)
	if (sampleCount === 0) {
		return { valid: true, durationMs: 0, peakLevel: 0, rmsLevel: 0, isSilent: true }
	}

	let peak = 0
	let sumSq = 0
	// Stride large buffers safely while preserving full accuracy on typical recordings
	const stride = sampleCount > 320_000 ? 4 : 1
	let sampled = 0
	for (let i = 0; i < sampleCount; i += stride) {
		const val = wav.readInt16LE(dataOffset + i * 2) / 32768
		const abs = Math.abs(val)
		if (abs > peak) peak = abs
		sumSq += val * val
		sampled += 1
	}

	const rmsLevel = sampled > 0 ? Math.sqrt(sumSq / sampled) : 0
	const isSilent = peak < 0.004 && rmsLevel < 0.0015
	return {
		valid: true,
		durationMs,
		peakLevel: Number(peak.toFixed(4)),
		rmsLevel: Number(rmsLevel.toFixed(4)),
		isSilent,
	}
}

/**
 * Returns ordered, cross-platform native microphone capture command specifications recording
 * 16kHz mono 16-bit PCM WAV directly (compatible with Groq, OpenAI, Gemini, and whisper.cpp).
 */
export function getNativeCaptureSpecs(
	platform: string,
	outputPath: string,
	deviceOverrides?: { darwinAvfoundationInput?: string; win32DshowAudioDevice?: string },
): NativeCaptureSpec[] {
	if (platform === "darwin") {
		const avInput = deviceOverrides?.darwinAvfoundationInput || ":0"
		return [
			{
				binary: "rec",
				args: ["-q", "-t", "wav", "-r", "16000", "-c", "1", "-b", "16", outputPath],
				stopMethod: "sigint",
			},
			{
				binary: "ffmpeg",
				args: [
					"-hide_banner",
					"-loglevel",
					"error",
					"-y",
					"-f",
					"avfoundation",
					"-i",
					avInput,
					"-ar",
					"16000",
					"-ac",
					"1",
					"-c:a",
					"pcm_s16le",
					outputPath,
				],
				stopMethod: "stdin-q",
			},
		]
	}

	if (platform === "win32") {
		const dshowInput = deviceOverrides?.win32DshowAudioDevice
			? `audio=${deviceOverrides.win32DshowAudioDevice}`
			: "audio=default"
		return [
			{
				binary: "ffmpeg",
				args: [
					"-hide_banner",
					"-loglevel",
					"error",
					"-y",
					"-f",
					"dshow",
					"-i",
					dshowInput,
					"-ar",
					"16000",
					"-ac",
					"1",
					"-c:a",
					"pcm_s16le",
					outputPath,
				],
				stopMethod: "stdin-q",
			},
			{
				binary: "sox",
				args: ["-q", "-t", "waveaudio", "default", "-t", "wav", "-r", "16000", "-c", "1", "-b", "16", outputPath],
				stopMethod: "sigint",
			},
		]
	}

	return [
		{
			binary: "pw-record",
			args: ["--rate", "16000", "--channels", "1", "--format", "s16", outputPath],
			stopMethod: "sigint",
		},
		{
			binary: "parecord",
			args: ["--file-format=wav", "--rate=16000", "--channels=1", "--format=s16le", outputPath],
			stopMethod: "sigint",
		},
		{
			binary: "arecord",
			args: ["-q", "-f", "S16_LE", "-r", "16000", "-c", "1", "-t", "wav", outputPath],
			stopMethod: "sigint",
		},
		{
			binary: "rec",
			args: ["-q", "-t", "wav", "-r", "16000", "-c", "1", "-b", "16", outputPath],
			stopMethod: "sigint",
		},
		{
			binary: "ffmpeg",
			args: [
				"-hide_banner",
				"-loglevel",
				"error",
				"-y",
				"-f",
				"pulse",
				"-i",
				"default",
				"-ar",
				"16000",
				"-ac",
				"1",
				"-c:a",
				"pcm_s16le",
				outputPath,
			],
			stopMethod: "stdin-q",
		},
		{
			binary: "ffmpeg",
			args: [
				"-hide_banner",
				"-loglevel",
				"error",
				"-y",
				"-f",
				"alsa",
				"-i",
				"default",
				"-ar",
				"16000",
				"-ac",
				"1",
				"-c:a",
				"pcm_s16le",
				outputPath,
			],
			stopMethod: "stdin-q",
		},
	]
}
