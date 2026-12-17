/** [LAYER: UI] */
import { describe, expect, it } from "vitest"
import {
	arrayBufferToBase64,
	buildTranscriptionContextPrompt,
	computeAudioRmsLevel,
	formatRecordingDuration,
	insertTranscriptAtCursor,
	pickSupportedAudioMimeType,
} from "../speechToText"

describe("speechToText utilities", () => {
	it("inserts transcripts at caret/selection with intelligent single-space joining", () => {
		expect(insertTranscriptAtCursor("", "hello world", 0, 0)).toEqual({
			nextValue: "hello world",
			nextCursor: 11,
		})

		// Appends with single leading space when existing text lacks trailing space
		expect(insertTranscriptAtCursor("Fix @src/app.ts", "please add tests", 15, 15)).toEqual({
			nextValue: "Fix @src/app.ts please add tests",
			nextCursor: 32,
		})

		// Mid-sentence insertion adds spaces on both sides without mangling surrounding text
		expect(insertTranscriptAtCursor("Fix bug now", "the auth", 4, 4)).toEqual({
			nextValue: "Fix the auth bug now",
			nextCursor: 12,
		})

		// Replaces active selection cleanly
		expect(insertTranscriptAtCursor("Replace old text here", "new", 8, 11)).toEqual({
			nextValue: "Replace new text here",
			nextCursor: 11,
		})

		// Punctuation does not receive a spurious leading space
		expect(insertTranscriptAtCursor("Hello", ", world!", 5, 5)).toEqual({
			nextValue: "Hello, world!",
			nextCursor: 13,
		})
	})

	it("picks the best supported audio MIME type and encodes ArrayBuffers cleanly", () => {
		expect(pickSupportedAudioMimeType((m) => m === "audio/mp4")).toBe("audio/mp4")
		expect(pickSupportedAudioMimeType((m) => m === "audio/webm;codecs=opus")).toBe("audio/webm;codecs=opus")
		expect(pickSupportedAudioMimeType(() => false)).toBe("audio/webm")

		const bytes = new Uint8Array([72, 101, 108, 108, 111]).buffer
		expect(arrayBufferToBase64(bytes)).toBe("SGVsbG8=")
	})

	it("computes noise-gated RMS voice energy and formats mm:ss duration", () => {
		// Flat silence (all 128) -> 0
		expect(computeAudioRmsLevel(new Uint8Array(64).fill(128))).toBe(0)
		// Strong speech wave -> > 0.5
		const speech = new Uint8Array(64).map((_, i) => (i % 2 === 0 ? 190 : 66))
		expect(computeAudioRmsLevel(speech)).toBeGreaterThan(0.5)

		expect(formatRecordingDuration(0)).toBe("0:00")
		expect(formatRecordingDuration(9_400)).toBe("0:09")
		expect(formatRecordingDuration(75_000)).toBe("1:15")
	})

	it("builds bounded technical vocabulary prompts from mentioned and attached files", () => {
		const hint = buildTranscriptionContextPrompt("Check @src/components/StreamingDiffCard.tsx", [
			"/repo/src/plumbing/audio.ts",
		])
		expect(hint).toContain("StreamingDiffCard.tsx")
		expect(hint).toContain("audio.ts")
		expect(hint.length).toBeLessThanOrEqual(200)
	})
})
