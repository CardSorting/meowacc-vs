/** [LAYER: UI] */

export const MAX_RECORDING_DURATION_MS = 120_000
export const MAX_AUDIO_UPLOAD_BYTES = 12 * 1024 * 1024

const PREFERRED_AUDIO_MIME_TYPES = [
	"audio/webm;codecs=opus",
	"audio/webm",
	"audio/mp4",
	"audio/ogg;codecs=opus",
	"audio/ogg",
] as const

const LEADING_PUNCTUATION_REGEX = /^[.,;:!?)}\]]/

export interface BrowserSpeechRecognitionEvent {
	resultIndex: number
	results: ArrayLike<{
		isFinal: boolean
		0?: { transcript?: string }
	}>
}

export interface BrowserSpeechRecognitionErrorEvent {
	error: string
}

export interface BrowserSpeechRecognition {
	continuous: boolean
	interimResults: boolean
	lang: string
	onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null
	onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null
	onend: (() => void) | null
	start(): void
	stop(): void
	abort(): void
}

export type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition

export function getBrowserSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
	if (typeof window === "undefined") return null
	const win = window as unknown as {
		SpeechRecognition?: BrowserSpeechRecognitionCtor
		webkitSpeechRecognition?: BrowserSpeechRecognitionCtor
	}
	return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

/**
 * Inserts transcribed speech at the active textarea selection/caret range with intelligent
 * single-space joining so existing text, @mentions, and /commands are never corrupted.
 */
export function insertTranscriptAtCursor(
	currentValue: string,
	rawTranscript: string,
	selectionStart?: number | null,
	selectionEnd?: number | null,
): { nextValue: string; nextCursor: number } {
	const transcript = rawTranscript.replace(/\s+/g, " ").trim()
	const safeStart = Math.max(0, Math.min(currentValue.length, selectionStart ?? currentValue.length))
	const safeEnd = Math.max(safeStart, Math.min(currentValue.length, selectionEnd ?? safeStart))
	if (!transcript) {
		return { nextValue: currentValue, nextCursor: safeEnd }
	}

	const before = currentValue.slice(0, safeStart)
	const after = currentValue.slice(safeEnd)
	const needsLeadingSpace = before.length > 0 && !/\s$/.test(before) && !LEADING_PUNCTUATION_REGEX.test(transcript)
	const needsTrailingSpace = after.length > 0 && !/^\s/.test(after)
	const inserted = `${needsLeadingSpace ? " " : ""}${transcript}${needsTrailingSpace ? " " : ""}`

	return {
		nextValue: `${before}${inserted}${after}`,
		nextCursor: before.length + (needsLeadingSpace ? 1 : 0) + transcript.length,
	}
}

export function pickSupportedAudioMimeType(
	isTypeSupported?: (mime: string) => boolean,
): string {
	if (typeof isTypeSupported === "function") {
		for (const candidate of PREFERRED_AUDIO_MIME_TYPES) {
			if (isTypeSupported(candidate)) {
				return candidate
			}
		}
	}
	return "audio/webm"
}

export async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
	if (typeof blob.arrayBuffer === "function") {
		return blob.arrayBuffer()
	}
	return new Promise<ArrayBuffer>((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => {
			if (reader.result instanceof ArrayBuffer) {
				resolve(reader.result)
			} else {
				reject(new Error("Could not read recorded audio buffer."))
			}
		}
		reader.onerror = () => reject(reader.error ?? new Error("Could not read recorded audio buffer."))
		reader.readAsArrayBuffer(blob)
	})
}

/**
 * Chunked ArrayBuffer -> base64 encoder safe for multi-megabyte recordings without call-stack overflow.
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer)
	if (bytes.byteLength === 0) return ""
	const CHUNK_SIZE = 0x8000
	const chunks: string[] = []
	for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
		const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.byteLength))
		chunks.push(String.fromCharCode(...slice))
	}
	return btoa(chunks.join(""))
}

/**
 * Computes a normalized `0..1` voice energy level from Web Audio `getByteTimeDomainData` samples.
 */
export function computeAudioRmsLevel(samples: Uint8Array): number {
	if (samples.length === 0) return 0
	let sumSq = 0
	for (let i = 0; i < samples.length; i++) {
		const centered = (samples[i]! - 128) / 128
		sumSq += centered * centered
	}
	const rms = Math.sqrt(sumSq / samples.length)
	// Gate quiet room noise (< 0.015) and boost normal speech cleanly into 0..1
	if (rms < 0.015) return 0
	return Math.min(1, Number(((rms - 0.015) * 4.2).toFixed(3)))
}

export function formatRecordingDuration(ms: number): string {
	const totalSeconds = Math.max(0, Math.floor(ms / 1000))
	const mins = Math.floor(totalSeconds / 60)
	const secs = totalSeconds % 60
	return `${mins}:${secs.toString().padStart(2, "0")}`
}

export function getSystemDictationHint(): string {
	if (typeof navigator === "undefined") return "system dictation"
	const ua = `${navigator.platform || ""} ${navigator.userAgent || ""}`.toLowerCase()
	if (ua.includes("mac")) return "macOS Dictation (Fn×2)"
	if (ua.includes("win")) return "Windows Voice Typing (Win+H)"
	return "system dictation"
}

const MENTIONED_FILE_REGEX = /@([\w./\\-]+\.[a-z0-9]{1,8})/gi
const MAX_PROMPT_HINT_CHARS = 200

/**
 * Builds a concise, secret-free technical vocabulary prompt for Whisper / Gemini STT from
 * currently referenced filenames and core coding terms so identifiers transcribe accurately.
 */
export function buildTranscriptionContextPrompt(currentInput: string, selectedFiles: readonly string[] = []): string {
	const terms: string[] = []
	const seen = new Set<string>()
	const pushTerm = (raw: string) => {
		const clean = raw.replace(/\s+/g, " ").trim()
		if (!clean || clean.length > 48) return
		const key = clean.toLowerCase()
		if (seen.has(key)) return
		seen.add(key)
		terms.push(clean)
	}

	for (const file of selectedFiles.slice(0, 6)) {
		const base = file.split(/[\\/]/).pop()
		if (base) pushTerm(base)
	}
	let match: RegExpExecArray | null
	MENTIONED_FILE_REGEX.lastIndex = 0
	while ((match = MENTIONED_FILE_REGEX.exec(currentInput)) !== null && terms.length < 10) {
		const base = match[1]?.split(/[\\/]/).pop()
		if (base) pushTerm(base)
	}

	const baseVocab = "TypeScript, React, VS Code, ProtoBus, Vitest, JSON, async, git, API"
	const combined = terms.length > 0 ? `Files and terms: ${terms.join(", ")}. ${baseVocab}.` : baseVocab
	return combined.length > MAX_PROMPT_HINT_CHARS ? combined.slice(0, MAX_PROMPT_HINT_CHARS) : combined
}
