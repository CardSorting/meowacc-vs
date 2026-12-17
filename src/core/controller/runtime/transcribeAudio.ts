// [LAYER: CORE]
import type { IController } from "@core/controller/types"
import { getAudioTranscriber } from "@domain/interfaces/index"
import type { RpcContext } from "@domain/rpc-types"
import { decodeBoundedAudioBase64, normalizeAudioMimeType } from "@plumbing/audio"
import { type AudioTranscribeRequest, RuntimeJsonResponse } from "@shared/proto/dietcode/runtime"

export async function transcribeAudio(
	controller: IController,
	request: AudioTranscribeRequest,
	context?: RpcContext,
): Promise<RuntimeJsonResponse> {
	const transcriber = getAudioTranscriber()
	if (!transcriber) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: "Audio transcription service is not registered.",
		})
	}

	const normalizedMime = normalizeAudioMimeType(request.mimeType)
	if (!normalizedMime) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: `Unsupported audio format: ${request.mimeType || "unknown"}`,
		})
	}

	let audio: Buffer
	try {
		audio = decodeBoundedAudioBase64(request.audioBase64 ?? "")
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: error instanceof Error ? error.message : String(error),
		})
	}

	try {
		const result = await transcriber.transcribe(
			{
				audio,
				mimeType: normalizedMime.mimeType,
				ext: normalizedMime.ext,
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
			json: JSON.stringify(result),
		})
	} catch (error) {
		return RuntimeJsonResponse.create({
			ok: false,
			json: "{}",
			error: error instanceof Error ? error.message : String(error),
		})
	}
}
