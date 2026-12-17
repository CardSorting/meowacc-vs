/** [LAYER: UI] */
import { AudioTranscribeRequest } from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useRef, useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { prefersReducedMotion } from "@/utils/motion"
import {
	arrayBufferToBase64,
	blobToArrayBuffer,
	type BrowserSpeechRecognition,
	computeAudioRmsLevel,
	getBrowserSpeechRecognitionCtor,
	getSystemDictationHint,
	MAX_AUDIO_UPLOAD_BYTES,
	MAX_RECORDING_DURATION_MS,
	pickSupportedAudioMimeType,
} from "@/utils/speechToText"

export type VoiceInputStatus = "idle" | "recording" | "transcribing"

export interface UseSpeechToTextOptions {
	onTranscript: (text: string) => void
	language?: string
	contextPrompt?: string
	disabled?: boolean
}

export interface SpeechToTextState {
	status: VoiceInputStatus
	interimText: string
	audioLevel: number
	elapsedMs: number
	error: string | null
	canRetry: boolean
	justTranscribed: boolean
	isSupported: boolean
	toggleRecording: () => void
	startRecording: () => Promise<void>
	stopRecording: () => void
	cancelRecording: () => void
	retryTranscription: () => Promise<void>
	dismissError: () => void
}

interface FailedAudioPayload {
	audioBase64: string
	mimeType: string
	browserFallback: string
}

function formatMicPermissionError(err: unknown): string {
	const name = err instanceof Error ? err.name : ""
	const hint = getSystemDictationHint()
	if (name === "NotAllowedError" || name === "PermissionDeniedError") {
		return `Microphone access was denied. Enable mic permission for VS Code or use ${hint}.`
	}
	if (name === "NotFoundError" || name === "DevicesNotFoundError") {
		return `No microphone was detected. Connect a microphone or use ${hint}.`
	}
	if (name === "NotReadableError") {
		return "Microphone is busy in another application. Close the other capture app and try again."
	}
	return err instanceof Error ? err.message : `Could not start microphone capture. You can also use ${hint}.`
}

/**
 * 3-tier adaptive Speech-to-Text hook for the LUMI chat composer:
 * 1. Captures microphone audio via `MediaRecorder` + live Web Audio RMS meter and transcribes via
 *    Extension Host ProtoBus (`RuntimeService.transcribeAudio` -> Groq/OpenAI/Gemini/local Whisper).
 * 2. Runs browser `SpeechRecognition` in parallel when available for instant live interim words
 *    (silently absorbing VS Code Electron `network`/`service-not-allowed` errors without breaking capture).
 * 3. Monotonic session epochs prevent stale async cross-contamination; failed uploads retain audio
 *    in memory for 1-click `Retry`; strict cleanup guarantees zero hardware/timer leaks.
 */
export function useSpeechToText({
	onTranscript,
	language,
	contextPrompt,
	disabled = false,
}: UseSpeechToTextOptions): SpeechToTextState {
	const [status, setStatus] = useState<VoiceInputStatus>("idle")
	const [interimText, setInterimText] = useState("")
	const [audioLevel, setAudioLevel] = useState(0)
	const [elapsedMs, setElapsedMs] = useState(0)
	const [error, setError] = useState<string | null>(null)
	const [canRetry, setCanRetry] = useState(false)
	const [justTranscribed, setJustTranscribed] = useState(false)

	const statusRef = useRef<VoiceInputStatus>("idle")
	statusRef.current = status
	const onTranscriptRef = useRef(onTranscript)
	onTranscriptRef.current = onTranscript
	const contextPromptRef = useRef(contextPrompt)
	contextPromptRef.current = contextPrompt

	// Monotonic session epoch: every async continuation verifies epoch === sessionEpochRef.current
	const sessionEpochRef = useRef(0)
	const isCapturingRef = useRef(false)
	const audioMeterRanRef = useRef(false)
	const peakAudioLevelRef = useRef(0)
	const recordedDurationRef = useRef(0)

	const streamRef = useRef<MediaStream | null>(null)
	const recorderRef = useRef<MediaRecorder | null>(null)
	const chunksRef = useRef<Blob[]>([])
	const mimeTypeRef = useRef<string>("audio/webm")
	const audioCtxRef = useRef<AudioContext | null>(null)
	const recognitionRef = useRef<BrowserSpeechRecognition | null>(null)
	const browserFinalPartsRef = useRef<string[]>([])
	const browserInterimRef = useRef<string>("")
	const lastFailedAudioRef = useRef<FailedAudioPayload | null>(null)
	const startedAtRef = useRef(0)
	const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
	const meterRafRef = useRef<number | null>(null)
	const settledTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

	const hasMediaRecorder =
		typeof navigator !== "undefined" &&
		Boolean(navigator.mediaDevices?.getUserMedia) &&
		typeof MediaRecorder !== "undefined"
	const hasSpeechRecognition = getBrowserSpeechRecognitionCtor() !== null
	const isSupported = hasMediaRecorder || hasSpeechRecognition

	const releaseHardwareResources = useCallback(() => {
		isCapturingRef.current = false
		if (durationTimerRef.current) {
			clearInterval(durationTimerRef.current)
			durationTimerRef.current = null
		}
		if (meterRafRef.current !== null && typeof cancelAnimationFrame === "function") {
			cancelAnimationFrame(meterRafRef.current)
			meterRafRef.current = null
		}
		if (audioCtxRef.current) {
			void audioCtxRef.current.close().catch(() => undefined)
			audioCtxRef.current = null
		}
		if (streamRef.current) {
			for (const track of streamRef.current.getTracks()) {
				try {
					track.stop()
				} catch {
					// ignore
				}
			}
			streamRef.current = null
		}
		setAudioLevel(0)
	}, [])

	const stopBrowserRecognition = useCallback((abort: boolean) => {
		const rec = recognitionRef.current
		recognitionRef.current = null
		if (!rec) return
		rec.onresult = null
		rec.onerror = null
		rec.onend = null
		try {
			if (abort) rec.abort()
			else rec.stop()
		} catch {
			// ignore
		}
	}, [])

	const commitTranscript = useCallback((text: string) => {
		const clean = text.trim()
		if (!clean) return
		lastFailedAudioRef.current = null
		setCanRetry(false)
		onTranscriptRef.current(clean)
		setJustTranscribed(true)
		if (settledTimerRef.current) clearTimeout(settledTimerRef.current)
		settledTimerRef.current = setTimeout(() => {
			setJustTranscribed(false)
			settledTimerRef.current = null
		}, 4000)
	}, [])

	const uploadForTranscription = useCallback(
		async (payload: FailedAudioPayload, epoch: number) => {
			setStatus("transcribing")
			setError(null)
			try {
				const res = await RuntimeServiceClient.transcribeAudio(
					AudioTranscribeRequest.create({
						audioBase64: payload.audioBase64,
						mimeType: payload.mimeType,
						language: language || (typeof navigator !== "undefined" ? navigator.language?.split("-")[0] : undefined),
						prompt: contextPromptRef.current || undefined,
					}),
				)
				if (epoch !== sessionEpochRef.current) return
				if (res.ok && res.json) {
					const parsed = JSON.parse(res.json) as { text?: string }
					const transcript = (parsed.text ?? "").trim()
					if (transcript) {
						commitTranscript(transcript)
						setError(null)
					} else if (payload.browserFallback) {
						commitTranscript(payload.browserFallback)
						setError(null)
					} else if (audioMeterRanRef.current && recordedDurationRef.current >= 1500 && peakAudioLevelRef.current === 0) {
						setError("No microphone signal detected — check that your mic isn't muted or set to a different input device.")
					} else {
						setError("No speech detected in the recording.")
					}
				} else if (payload.browserFallback) {
					commitTranscript(payload.browserFallback)
					setError(null)
				} else {
					lastFailedAudioRef.current = payload
					setCanRetry(true)
					setError(res.error || "Transcription failed.")
				}
			} catch (err) {
				if (epoch !== sessionEpochRef.current) return
				if (payload.browserFallback) {
					commitTranscript(payload.browserFallback)
					setError(null)
				} else {
					lastFailedAudioRef.current = payload
					setCanRetry(true)
					setError(err instanceof Error ? err.message : "Speech transcription failed.")
				}
			} finally {
				if (epoch === sessionEpochRef.current) {
					setStatus("idle")
					setInterimText("")
					setElapsedMs(0)
				}
			}
		},
		[commitTranscript, language],
	)

	const finalizeRecordedAudio = useCallback(
		async (epoch: number) => {
			const browserFallback = [...browserFinalPartsRef.current, browserInterimRef.current].join(" ").trim()
			const chunks = chunksRef.current
			chunksRef.current = []

			if (epoch !== sessionEpochRef.current) return

			const mimeType = mimeTypeRef.current || "audio/webm"
			const blob = new Blob(chunks, { type: mimeType })
			if (blob.size === 0) {
				if (browserFallback) {
					commitTranscript(browserFallback)
				} else {
					setError("No speech was captured. Hold closer to your microphone and try again.")
				}
				setStatus("idle")
				setInterimText("")
				setElapsedMs(0)
				return
			}

			if (blob.size > MAX_AUDIO_UPLOAD_BYTES) {
				setError("Recording exceeded the 12 MiB limit. Try a shorter voice note.")
				setStatus("idle")
				setInterimText("")
				setElapsedMs(0)
				return
			}

			setStatus("transcribing")
			try {
				const arrayBuf = await blobToArrayBuffer(blob)
				if (epoch !== sessionEpochRef.current) return
				const audioBase64 = arrayBufferToBase64(arrayBuf)
				await uploadForTranscription({ audioBase64, mimeType, browserFallback }, epoch)
			} catch (err) {
				if (epoch !== sessionEpochRef.current) return
				if (browserFallback) {
					commitTranscript(browserFallback)
					setError(null)
				} else {
					setError(err instanceof Error ? err.message : "Could not read recorded audio.")
				}
				setStatus("idle")
				setInterimText("")
				setElapsedMs(0)
			}
		},
		[commitTranscript, uploadForTranscription],
	)

	const stopRecording = useCallback(() => {
		if (statusRef.current !== "recording") return
		recordedDurationRef.current = Math.max(0, Date.now() - startedAtRef.current)
		stopBrowserRecognition(false)
		releaseHardwareResources()

		const recorder = recorderRef.current
		recorderRef.current = null
		if (recorder && recorder.state !== "inactive") {
			try {
				recorder.stop()
				return
			} catch {
				// fall through to browser fallback
			}
		}

		const browserTranscript = [...browserFinalPartsRef.current, browserInterimRef.current].join(" ").trim()
		if (browserTranscript) {
			commitTranscript(browserTranscript)
			setError(null)
		} else {
			setError("No speech detected.")
		}
		setStatus("idle")
		setInterimText("")
		setElapsedMs(0)
	}, [commitTranscript, releaseHardwareResources, stopBrowserRecognition])

	const cancelRecording = useCallback(() => {
		sessionEpochRef.current += 1
		stopBrowserRecognition(true)
		const recorder = recorderRef.current
		recorderRef.current = null
		if (recorder && recorder.state !== "inactive") {
			try {
				recorder.stop()
			} catch {
				// ignore
			}
		}
		chunksRef.current = []
		browserFinalPartsRef.current = []
		browserInterimRef.current = ""
		releaseHardwareResources()
		setStatus("idle")
		setInterimText("")
		setElapsedMs(0)
	}, [releaseHardwareResources, stopBrowserRecognition])

	const retryTranscription = useCallback(async () => {
		const saved = lastFailedAudioRef.current
		if (!saved || statusRef.current !== "idle") return
		const epoch = ++sessionEpochRef.current
		await uploadForTranscription(saved, epoch)
	}, [uploadForTranscription])

	const startRecording = useCallback(async () => {
		if (disabled || statusRef.current !== "idle") return
		const epoch = ++sessionEpochRef.current
		lastFailedAudioRef.current = null
		setCanRetry(false)
		setError(null)
		setJustTranscribed(false)
		setInterimText("")
		setElapsedMs(0)
		chunksRef.current = []
		browserFinalPartsRef.current = []
		browserInterimRef.current = ""
		audioMeterRanRef.current = false
		peakAudioLevelRef.current = 0
		recordedDurationRef.current = 0

		if (!isSupported) {
			setError(`Voice capture is unavailable in this environment. Use ${getSystemDictationHint()}.`)
			return
		}

		isCapturingRef.current = true
		let mediaStarted = false
		if (hasMediaRecorder) {
			try {
				const stream = await navigator.mediaDevices.getUserMedia({
					audio: {
						echoCancellation: true,
						noiseSuppression: true,
						autoGainControl: true,
					},
				})
				if (epoch !== sessionEpochRef.current) {
					for (const track of stream.getTracks()) track.stop()
					return
				}
				streamRef.current = stream
				const mimeType = pickSupportedAudioMimeType(
					typeof MediaRecorder.isTypeSupported === "function" ? MediaRecorder.isTypeSupported.bind(MediaRecorder) : undefined,
				)
				mimeTypeRef.current = mimeType
				const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
				recorderRef.current = recorder
				recorder.ondataavailable = (ev) => {
					if (ev.data && ev.data.size > 0 && epoch === sessionEpochRef.current) {
						chunksRef.current.push(ev.data)
					}
				}
				recorder.onstop = () => {
					void finalizeRecordedAudio(epoch)
				}
				recorder.start(250)
				mediaStarted = true

				// Live Web Audio API RMS level meter (uses isCapturingRef so frame 1 never races React state commit)
				const AudioCtxCtor =
					typeof window !== "undefined"
						? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
						: undefined
				if (AudioCtxCtor && !prefersReducedMotion()) {
					try {
						const ctx = new AudioCtxCtor()
						audioCtxRef.current = ctx
						const source = ctx.createMediaStreamSource(stream)
						const analyser = ctx.createAnalyser()
						analyser.fftSize = 256
						source.connect(analyser)
						const samples = new Uint8Array(analyser.fftSize)
						audioMeterRanRef.current = true
						let lastPaint = 0
						const sampleLoop = (now: number) => {
							if (!isCapturingRef.current || epoch !== sessionEpochRef.current) return
							if (now - lastPaint >= 55) {
								lastPaint = now
								analyser.getByteTimeDomainData(samples)
								const level = computeAudioRmsLevel(samples)
								if (level > peakAudioLevelRef.current) peakAudioLevelRef.current = level
								setAudioLevel(level)
							}
							meterRafRef.current = requestAnimationFrame(sampleLoop)
						}
						meterRafRef.current = requestAnimationFrame(sampleLoop)
					} catch {
						// AudioContext unavailable in restricted webviews; recording still works cleanly
					}
				}
			} catch (err) {
				releaseHardwareResources()
				if (!hasSpeechRecognition) {
					setError(formatMicPermissionError(err))
					return
				}
			}
		}

		// Optional Tier 2 parallel live preview via SpeechRecognition
		const RecognitionCtor = getBrowserSpeechRecognitionCtor()
		let speechStarted = false
		if (RecognitionCtor && epoch === sessionEpochRef.current) {
			try {
				const rec = new RecognitionCtor()
				rec.continuous = true
				rec.interimResults = true
				rec.lang = language || (typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US")
				rec.onresult = (event) => {
					if (epoch !== sessionEpochRef.current) return
					let interim = ""
					for (let i = event.resultIndex; i < event.results.length; i++) {
						const res = event.results[i]
						const text = res?.[0]?.transcript?.trim() ?? ""
						if (!text) continue
						if (res?.isFinal) {
							browserFinalPartsRef.current.push(text)
						} else {
							interim = interim ? `${interim} ${text}` : text
						}
					}
					browserInterimRef.current = interim
					const preview = [...browserFinalPartsRef.current, interim].join(" ").trim()
					setInterimText(preview)
				}
				rec.onerror = (ev) => {
					if (mediaStarted) {
						stopBrowserRecognition(true)
						return
					}
					const code = ev.error
					if (code === "not-allowed" || code === "service-not-allowed") {
						setError(
							`Speech recognition is blocked here. Add a Groq, OpenAI, or Gemini key for voice input, or use ${getSystemDictationHint()}.`,
						)
					} else if (code !== "aborted" && code !== "no-speech") {
						setError(`Voice recognition error (${code}).`)
					}
					stopBrowserRecognition(true)
					if (epoch === sessionEpochRef.current) {
						isCapturingRef.current = false
						setStatus("idle")
					}
				}
				rec.onend = () => {
					if (!mediaStarted && epoch === sessionEpochRef.current && statusRef.current === "recording") {
						stopRecording()
					}
				}
				recognitionRef.current = rec
				rec.start()
				speechStarted = true
			} catch {
				stopBrowserRecognition(true)
			}
		}

		if (!mediaStarted && !speechStarted) {
			isCapturingRef.current = false
			setError(`Could not initialize microphone capture. Use ${getSystemDictationHint()}.`)
			return
		}

		startedAtRef.current = Date.now()
		setStatus("recording")
		durationTimerRef.current = setInterval(() => {
			if (epoch !== sessionEpochRef.current) return
			const elapsed = Date.now() - startedAtRef.current
			setElapsedMs(elapsed)
			if (elapsed >= MAX_RECORDING_DURATION_MS) {
				stopRecording()
			}
		}, 250)
	}, [
		disabled,
		finalizeRecordedAudio,
		hasMediaRecorder,
		hasSpeechRecognition,
		isSupported,
		language,
		releaseHardwareResources,
		stopBrowserRecognition,
		stopRecording,
	])

	const toggleRecording = useCallback(() => {
		if (statusRef.current === "recording") {
			stopRecording()
		} else if (statusRef.current === "idle") {
			void startRecording()
		}
	}, [startRecording, stopRecording])

	const dismissError = useCallback(() => {
		lastFailedAudioRef.current = null
		setCanRetry(false)
		setError(null)
	}, [])

	// Strict unmount cleanup — zero microphone, AudioContext, or timer leaks
	useEffect(() => {
		return () => {
			sessionEpochRef.current += 1
			lastFailedAudioRef.current = null
			stopBrowserRecognition(true)
			const recorder = recorderRef.current
			recorderRef.current = null
			if (recorder && recorder.state !== "inactive") {
				try {
					recorder.stop()
				} catch {
					// ignore
				}
			}
			releaseHardwareResources()
			if (settledTimerRef.current) clearTimeout(settledTimerRef.current)
		}
	}, [releaseHardwareResources, stopBrowserRecognition])

	return {
		status,
		interimText,
		audioLevel,
		elapsedMs,
		error,
		canRetry,
		justTranscribed,
		isSupported,
		toggleRecording,
		startRecording,
		stopRecording,
		cancelRecording,
		retryTranscription,
		dismissError,
	}
}
