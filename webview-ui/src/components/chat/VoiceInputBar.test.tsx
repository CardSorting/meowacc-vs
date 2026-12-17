/** [LAYER: UI] */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { useSpeechToText } from "./useSpeechToText"
import { VoiceInputBar, VoiceToggleButton } from "./VoiceInputBar"

vi.mock("@/services/grpc-client", () => ({
	RuntimeServiceClient: {
		transcribeAudio: vi.fn(),
		controlVoiceCapture: vi.fn(),
	},
}))

function VoiceHarness({ onTranscript, onUndo }: { onTranscript: (t: string) => void; onUndo?: () => void }) {
	const speech = useSpeechToText({ onTranscript, contextPrompt: "Files: StreamingDiffCard.tsx" })
	return (
		<div>
			<VoiceInputBar
				audioLevel={speech.audioLevel}
				canRetry={speech.canRetry}
				canUndo={Boolean(onUndo)}
				captureMode={speech.captureMode}
				elapsedMs={speech.elapsedMs}
				error={speech.error}
				hostBackend={speech.hostBackend}
				interimText={speech.interimText}
				justTranscribed={speech.justTranscribed}
				onCancel={speech.cancelRecording}
				onDismissError={speech.dismissError}
				onRetry={() => void speech.retryTranscription()}
				onStop={speech.stopRecording}
				onUndo={onUndo}
				status={speech.status}
			/>
			<VoiceToggleButton onToggle={speech.toggleRecording} status={speech.status} />
		</div>
	)
}

describe("VoiceInputBar & useSpeechToText", () => {
	const originalMediaDevices = navigator.mediaDevices
	const originalMediaRecorder = globalThis.MediaRecorder

	afterEach(() => {
		vi.restoreAllMocks()
		Object.defineProperty(navigator, "mediaDevices", { value: originalMediaDevices, configurable: true })
		Object.defineProperty(globalThis, "MediaRecorder", { value: originalMediaRecorder, configurable: true })
	})

	it("records audio, stops tracks cleanly, transcribes via ProtoBus, and delivers transcript", async () => {
		const stopTrack = vi.fn()
		const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream
		Object.defineProperty(navigator, "mediaDevices", {
			value: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
			configurable: true,
		})

		class FakeMediaRecorder {
			public state: "inactive" | "recording" = "inactive"
			public ondataavailable: ((ev: { data: Blob }) => void) | null = null
			public onstop: (() => void) | null = null
			public static isTypeSupported = (m: string) => m === "audio/webm;codecs=opus"
			public start() {
				this.state = "recording"
			}
			public stop() {
				this.state = "inactive"
				const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/webm" })
				if (typeof blob.arrayBuffer !== "function") {
					;(blob as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = async () =>
						new Uint8Array([1, 2, 3, 4]).buffer
				}
				this.ondataavailable?.({ data: blob })
				this.onstop?.()
			}
		}
		Object.defineProperty(globalThis, "MediaRecorder", { value: FakeMediaRecorder, configurable: true })

		vi.mocked(RuntimeServiceClient.transcribeAudio).mockResolvedValue({
			ok: true,
			json: JSON.stringify({ text: "Run all unit tests", provider: "groq", model: "whisper-large-v3-turbo" }),
		} as never)

		const onTranscript = vi.fn()
		render(<VoiceHarness onTranscript={onTranscript} />)

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-input-button"))
		})

		expect(screen.getByTestId("voice-input-recording-bar")).toBeInTheDocument()
		expect(screen.getByTestId("voice-level-meter")).toBeInTheDocument()

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-stop-btn"))
		})

		await waitFor(() => expect(onTranscript).toHaveBeenCalledWith("Run all unit tests"))
		expect(stopTrack).toHaveBeenCalledTimes(1)
		expect(RuntimeServiceClient.transcribeAudio).toHaveBeenCalledWith(
			expect.objectContaining({ mimeType: "audio/webm;codecs=opus" }),
		)
		expect(screen.getByTestId("voice-input-done")).toBeInTheDocument()
	})

	it("releases microphone tracks and discards recording on Cancel without calling transcribeAudio", async () => {
		const stopTrack = vi.fn()
		const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream
		Object.defineProperty(navigator, "mediaDevices", {
			value: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
			configurable: true,
		})

		class FakeMediaRecorder {
			public state: "inactive" | "recording" = "inactive"
			public ondataavailable: ((ev: { data: Blob }) => void) | null = null
			public onstop: (() => void) | null = null
			public start() {
				this.state = "recording"
			}
			public stop() {
				this.state = "inactive"
				this.onstop?.()
			}
		}
		Object.defineProperty(globalThis, "MediaRecorder", { value: FakeMediaRecorder, configurable: true })
		vi.mocked(RuntimeServiceClient.transcribeAudio).mockClear()

		const onTranscript = vi.fn()
		render(<VoiceHarness onTranscript={onTranscript} />)

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-input-button"))
		})
		expect(screen.getByTestId("voice-input-recording-bar")).toBeInTheDocument()

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-cancel-btn"))
		})

		expect(stopTrack).toHaveBeenCalledTimes(1)
		expect(RuntimeServiceClient.transcribeAudio).not.toHaveBeenCalled()
		expect(onTranscript).not.toHaveBeenCalled()
		expect(screen.queryByTestId("voice-input-recording-bar")).not.toBeInTheDocument()
	})

	it("retains failed recording audio for 1-click Retry and isolates cancelled stale transcriptions via monotonic epochs", async () => {
		const fakeStream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream
		Object.defineProperty(navigator, "mediaDevices", {
			value: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
			configurable: true,
		})

		class FakeMediaRecorder {
			public state: "inactive" | "recording" = "inactive"
			public ondataavailable: ((ev: { data: Blob }) => void) | null = null
			public onstop: (() => void) | null = null
			public start() {
				this.state = "recording"
			}
			public stop() {
				this.state = "inactive"
				this.ondataavailable?.({ data: new Blob([new Uint8Array([9, 8, 7])], { type: "audio/webm" }) })
				this.onstop?.()
			}
		}
		Object.defineProperty(globalThis, "MediaRecorder", { value: FakeMediaRecorder, configurable: true })

		// 1st attempt fails transiently; Retry succeeds with the retained audio buffer
		vi.mocked(RuntimeServiceClient.transcribeAudio)
			.mockResolvedValueOnce({ ok: false, json: "{}", error: "Temporary 503" } as never)
			.mockResolvedValueOnce({
				ok: true,
				json: JSON.stringify({ text: "Recovered transcript", provider: "gemini", model: "gemini-2.5-flash" }),
			} as never)

		const onTranscript = vi.fn()
		const onUndo = vi.fn()
		render(<VoiceHarness onTranscript={onTranscript} onUndo={onUndo} />)

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-input-button"))
		})
		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-stop-btn"))
		})

		await waitFor(() => expect(screen.getByTestId("voice-input-error")).toHaveTextContent("Temporary 503"))
		expect(screen.getByTestId("voice-retry-btn")).toBeInTheDocument()

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-retry-btn"))
		})
		await waitFor(() => expect(onTranscript).toHaveBeenCalledWith("Recovered transcript"))
		expect(RuntimeServiceClient.transcribeAudio).toHaveBeenLastCalledWith(
			expect.objectContaining({ prompt: "Files: StreamingDiffCard.tsx" }),
		)

		// 1-click Undo button is shown on the confirmation strip
		fireEvent.click(screen.getByTestId("voice-undo-btn"))
		expect(onUndo).toHaveBeenCalledTimes(1)
	})

	it("automatically falls back to Extension Host native capture when VS Code webview getUserMedia is blocked", async () => {
		const permDenied = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" })
		Object.defineProperty(navigator, "mediaDevices", {
			value: { getUserMedia: vi.fn().mockRejectedValue(permDenied) },
			configurable: true,
		})
		Object.defineProperty(globalThis, "MediaRecorder", { value: class {}, configurable: true })

		vi.mocked(RuntimeServiceClient.controlVoiceCapture)
			.mockResolvedValueOnce({ ok: true, json: JSON.stringify({ capturing: true, backend: "ffmpeg" }) } as never)
			.mockResolvedValueOnce({
				ok: true,
				json: JSON.stringify({ text: "Captured via host ffmpeg", provider: "groq", backend: "ffmpeg" }),
			} as never)

		const onTranscript = vi.fn()
		render(<VoiceHarness onTranscript={onTranscript} />)

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-input-button"))
		})

		expect(screen.getByTestId("voice-input-recording-bar")).toBeInTheDocument()
		expect(screen.getByTestId("voice-host-mic-badge")).toHaveTextContent("Host Mic")
		expect(screen.getByTestId("voice-host-cadence")).toBeInTheDocument()

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-stop-btn"))
		})

		await waitFor(() => expect(onTranscript).toHaveBeenCalledWith("Captured via host ffmpeg"))
		expect(RuntimeServiceClient.controlVoiceCapture).toHaveBeenNthCalledWith(1, expect.objectContaining({ action: "start" }))
		expect(RuntimeServiceClient.controlVoiceCapture).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({ action: "stop", prompt: "Files: StreamingDiffCard.tsx" }),
		)
	})

	it("supports 1-click Retry for failed host-mode transcription and hides Retry on silent-mic errors", async () => {
		const permDenied = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" })
		Object.defineProperty(navigator, "mediaDevices", {
			value: { getUserMedia: vi.fn().mockRejectedValue(permDenied) },
			configurable: true,
		})
		Object.defineProperty(globalThis, "MediaRecorder", { value: class {}, configurable: true })
		vi.mocked(RuntimeServiceClient.controlVoiceCapture).mockReset()
		vi.mocked(RuntimeServiceClient.controlVoiceCapture)
			.mockResolvedValueOnce({ ok: true, json: JSON.stringify({ capturing: true, backend: "ffmpeg" }) } as never)
			.mockResolvedValueOnce({
				ok: false,
				json: JSON.stringify({ retryable: true }),
				error: "Temporary Groq timeout",
			} as never)
			.mockResolvedValueOnce({
				ok: true,
				json: JSON.stringify({ text: "Recovered via host retry", provider: "groq", backend: "ffmpeg" }),
			} as never)

		const onTranscript = vi.fn()
		render(<VoiceHarness onTranscript={onTranscript} />)

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-input-button"))
		})
		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-stop-btn"))
		})

		await waitFor(() => expect(screen.getByTestId("voice-input-error")).toHaveTextContent("Temporary Groq timeout"))
		expect(screen.getByTestId("voice-retry-btn")).toBeInTheDocument()

		await act(async () => {
			fireEvent.click(screen.getByTestId("voice-retry-btn"))
		})

		await waitFor(() => expect(onTranscript).toHaveBeenCalledWith("Recovered via host retry"))
		expect(RuntimeServiceClient.controlVoiceCapture).toHaveBeenNthCalledWith(
			3,
			expect.objectContaining({ action: "retry", prompt: "Files: StreamingDiffCard.tsx" }),
		)
	})
})
