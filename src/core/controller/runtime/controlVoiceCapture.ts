// [LAYER: CORE]
import type { IController } from "@core/controller/types"
import {
	getAudioTranscriber,
	getNativeVoiceCapture,
	type INativeVoiceCapture,
	type NativeVoiceCaptureResult,
} from "@domain/interfaces/index"
import type { RpcContext } from "@domain/rpc-types"
import { inspectPcmWavAudio } from "@plumbing/audio"
import { RuntimeJsonResponse, type VoiceCaptureRequest } from "@shared/proto/dietcode/runtime"

async function transcribeHostRecording(
	controller: IController,
	capture: INativeVoiceCapture,
	recorded: NativeVoiceCaptureResult,
	request: VoiceCaptureRequest,
	signal?: AbortSignal,
): Promise<RuntimeJsonResponse> {
	// Catch digital-silence WAVs (muted mic / OS mic permission returning zeros) BEFORE Whisper hallucinates prose.
	const wavInfo = inspectPcmWavAudio(recorded.audio)
	if (wavInfo.valid && wavInfo.durationMs >= 800 && wavInfo.isSilent) {
		capture.clearLastRecording()
		return RuntimeJsonResponse.create({
			ok: false,
			json: JSON.stringify({
				silent: true,
				retryable: false,
				durationMs: wavInfo.durationMs,
				peakLevel: wavInfo.peakLevel,
			}),
			error:
				"No microphone signal detected — check that your mic isn't muted or check macOS/Windows microphone permissions for VS Code.",
		})
	}

	const transcriber = getAudioTranscriber()
	if (!transcriber) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: JSON.stringify({ retryable: true }),
			error: "Audio transcription service is not registered.",
		})
	}

	try {
		const result = await transcriber.transcribe(
			{
				audio: recorded.audio,
				mimeType: recorded.mimeType,
				ext: recorded.ext,
				language: request.language,
				prompt: request.prompt,
				apiKeys: {
					groqApiKey: controller.storage.secrets.get("groqApiKey"),
					openAiApiKey: controller.storage.secrets.get("openAiApiKey"),
					openAiNativeApiKey: controller.storage.secrets.get("openAiNativeApiKey"),
					geminiApiKey: controller.storage.secrets.get("geminiApiKey"),
				},
			},
			signal,
		)
		capture.clearLastRecording()
		return RuntimeJsonResponse.create({
			ok: true,
			json: JSON.stringify({
				...result,
				backend: recorded.backend,
				recordingDurationMs: recorded.durationMs,
			}),
		})
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: JSON.stringify({ retryable: true }),
			error: error instanceof Error ? error.message : String(error),
		})
	}
}

export async function controlVoiceCapture(
	controller: IController,
	request: VoiceCaptureRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const capture = getNativeVoiceCapture()
	if (!capture) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: "Native host microphone capture is not registered.",
		})
	}

	const action = (request.action || "").trim().toLowerCase()
	try {
		if (action === "status") {
			return RuntimeJsonResponse.create({
				ok: true,
				json: JSON.stringify(capture.getStatus()),
			})
		}

		if (action === "start") {
			const started = await capture.start()
			return RuntimeJsonResponse.create({
				ok: true,
				json: JSON.stringify({ capturing: true, backend: started.backend }),
			})
		}

		if (action === "cancel") {
			await capture.cancel()
			capture.clearLastRecording()
			return RuntimeJsonResponse.create({
				ok: true,
				json: JSON.stringify({ capturing: false, cancelled: true }),
			})
		}

		if (action === "stop") {
			const recorded = await capture.stop()
			return await transcribeHostRecording(controller, capture, recorded, request, context?.signal)
		}

		if (action === "retry") {
			const recorded = capture.getLastRecording()
			if (!recorded) {
				return RuntimeJsonResponse.create({
					ok: false,
					json: JSON.stringify({ retryable: false }),
					error: "No previous host recording is available to retry.",
				})
			}
			return await transcribeHostRecording(controller, capture, recorded, request, context?.signal)
		}

		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: `Unsupported voice capture action: ${request.action || "empty"}`,
		})
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: error instanceof Error ? error.message : String(error),
		})
	}
}
