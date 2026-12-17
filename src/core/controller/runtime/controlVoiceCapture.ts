// [LAYER: CORE]
import type { IController } from "@core/controller/types"
import { getAudioTranscriber, getNativeVoiceCapture } from "@domain/interfaces/index"
import type { RpcContext } from "@domain/rpc-types"
import { RuntimeJsonResponse, type VoiceCaptureRequest } from "@shared/proto/dietcode/runtime"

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
			return RuntimeJsonResponse.create({
				ok: true,
				json: JSON.stringify({ capturing: false, cancelled: true }),
			})
		}

		if (action === "stop") {
			const recorded = await capture.stop()
			const transcriber = getAudioTranscriber()
			if (!transcriber) {
				return RuntimeJsonResponse.create({
					ok: false,
					json: "{}",
					error: "Audio transcription service is not registered.",
				})
			}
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
				context?.signal,
			)
			return RuntimeJsonResponse.create({
				ok: true,
				json: JSON.stringify({
					...result,
					backend: recorded.backend,
					recordingDurationMs: recorded.durationMs,
				}),
			})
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
