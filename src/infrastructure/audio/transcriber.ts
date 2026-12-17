// [LAYER: INFRASTRUCTURE]
import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import * as fs from "node:fs"
import * as fsp from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { promisify } from "node:util"
import {
	type AudioTranscriptionInput,
	type AudioTranscriptionResult,
	getSecurityGuard,
	type IAudioTranscriber,
	registerAudioTranscriber,
} from "@domain/interfaces/index"
import {
	buildMultipartAudioBody,
	extractSafeProviderErrorDetail,
	resolveSttProviderOrder,
	type SttProviderRoute,
} from "@plumbing/audio"
import { buildRuntimeSpawnEnv, isWindowsExecutableName, parsePathEntries } from "@plumbing/shell"

const execFileAsync = promisify(execFile)
const CLOUD_TIMEOUT_MS = 30_000
const FFMPEG_TIMEOUT_MS = 15_000
const LOCAL_CLI_TIMEOUT_MS = 45_000

const WHISPER_MODEL_NAMES = [
	"ggml-base.en.bin",
	"ggml-small.en.bin",
	"ggml-base.bin",
	"ggml-small.bin",
	"ggml-tiny.en.bin",
	"ggml-tiny.bin",
] as const

function findExecutableOnPath(names: readonly string[]): { name: string; fullPath: string } | null {
	const dirs = parsePathEntries(process.env, process.platform)
	for (const baseName of names) {
		const candidates = process.platform === "win32" ? [`${baseName}.exe`, `${baseName}.cmd`, `${baseName}.bat`] : [baseName]
		for (const dir of dirs) {
			for (const file of candidates) {
				const fullPath = path.join(dir, file)
				try {
					const stat = fs.statSync(fullPath)
					if (!stat.isFile()) continue
					if (process.platform === "win32") {
						if (!isWindowsExecutableName(fullPath, process.env)) continue
					} else {
						fs.accessSync(fullPath, fs.constants.X_OK)
					}
					return { name: baseName, fullPath }
				} catch {
					// continue probing
				}
			}
		}
	}
	return null
}

function resolveLocalWhisperModelPath(): string | null {
	const explicit = process.env.WHISPER_MODEL_PATH?.trim()
	if (explicit && fs.existsSync(explicit)) {
		return explicit
	}
	const home = os.homedir()
	const searchDirs = [
		path.join(home, ".cache", "whisper"),
		path.join(home, ".local", "share", "whisper"),
		...(process.platform === "darwin" ? ["/opt/homebrew/share/whisper-cpp", "/usr/local/share/whisper-cpp"] : []),
		...(process.platform === "linux" ? ["/usr/share/whisper-cpp", "/usr/local/share/whisper-cpp"] : []),
	]
	for (const dir of searchDirs) {
		for (const modelFile of WHISPER_MODEL_NAMES) {
			const candidate = path.join(dir, modelFile)
			if (fs.existsSync(candidate)) {
				return candidate
			}
		}
	}
	return null
}

function combineSignals(timeoutMs: number, external?: AbortSignal): AbortSignal {
	const timeoutSignal = AbortSignal.timeout(timeoutMs)
	if (!external) return timeoutSignal
	if (typeof AbortSignal.any === "function") {
		return AbortSignal.any([timeoutSignal, external])
	}
	return external.aborted ? external : timeoutSignal
}

export class AudioTranscriber implements IAudioTranscriber {
	public async transcribe(input: AudioTranscriptionInput, signal?: AbortSignal): Promise<AudioTranscriptionResult> {
		const startedAt = Date.now()
		const routes = resolveSttProviderOrder(input.apiKeys)
		let lastError: string | undefined

		for (const route of routes) {
			const outcome =
				route.provider === "gemini"
					? await this.tryGeminiRoute(route, input, startedAt, signal)
					: await this.tryOpenAiCompatibleRoute(route, input, startedAt, signal)
			if (outcome.result) {
				return outcome.result
			}
			if (outcome.error) {
				lastError = outcome.error
			}
		}

		// Local offline Whisper CLI fallback (whisper-cli / whisper.cpp + ffmpeg WAV transcode, or whisper)
		const localResult = await this.tryLocalWhisperCli(input, startedAt)
		if (localResult) {
			return localResult
		}

		if (lastError) {
			throw new Error(`Speech transcription failed: ${lastError}`)
		}
		const shortcut = process.platform === "darwin" ? "Fn×2" : process.platform === "win32" ? "Win+H" : "system dictation"
		throw new Error(
			`No speech-to-text provider configured. Add a Groq, OpenAI, or Gemini API key in Settings, install local whisper-cli, or use ${shortcut}.`,
		)
	}

	private async tryOpenAiCompatibleRoute(
		route: SttProviderRoute,
		input: AudioTranscriptionInput,
		startedAt: number,
		signal?: AbortSignal,
	): Promise<{ result?: AudioTranscriptionResult; error?: string }> {
		const url = await getSecurityGuard().assertPublicHttpUrl(route.endpointUrl)
		let lastError: string | undefined

		for (const model of route.models) {
			if (signal?.aborted) {
				throw new Error("Transcription cancelled.")
			}
			const boundary = `----meowaccStt${randomUUID().replace(/-/g, "")}`
			const body = buildMultipartAudioBody({
				boundary,
				audio: input.audio,
				filename: `voice${input.ext}`,
				mimeType: input.mimeType,
				fields: {
					model,
					response_format: "json",
					language: input.language?.trim() || undefined,
					prompt: input.prompt?.trim() || undefined,
				},
			})

			try {
				const response = await fetch(url.toString(), {
					method: "POST",
					headers: {
						Authorization: `Bearer ${route.apiKey}`,
						"Content-Type": `multipart/form-data; boundary=${boundary}`,
					},
					body: new Uint8Array(body),
					signal: combineSignals(CLOUD_TIMEOUT_MS, signal),
				})
				const rawText = await getSecurityGuard().readBoundedText(response, 512 * 1024)
				if (!response.ok) {
					const detail = extractSafeProviderErrorDetail(rawText, response.status)
					lastError = `${route.provider} (${model}): ${detail}`
					// Auth errors won't succeed on another model with the same API key — move to next provider
					if (response.status === 401 || response.status === 403) {
						break
					}
					continue
				}
				const parsed = JSON.parse(rawText) as { text?: string }
				return {
					result: {
						text: (parsed.text ?? "").trim(),
						provider: route.provider,
						model,
						durationMs: Math.max(0, Date.now() - startedAt),
					},
				}
			} catch (err) {
				if (signal?.aborted) {
					throw new Error("Transcription cancelled.")
				}
				lastError = err instanceof Error ? err.message : String(err)
			}
		}

		return { error: lastError }
	}

	private async tryGeminiRoute(
		route: SttProviderRoute,
		input: AudioTranscriptionInput,
		startedAt: number,
		signal?: AbortSignal,
	): Promise<{ result?: AudioTranscriptionResult; error?: string }> {
		let lastError: string | undefined
		const instruction = [
			"Transcribe the spoken audio verbatim with natural punctuation.",
			"Output ONLY the transcript text with no markdown, quotes, or commentary.",
			input.language?.trim() ? `Spoken language hint: ${input.language.trim()}.` : "",
			input.prompt?.trim() ? `Technical vocabulary context: ${input.prompt.trim()}.` : "",
		]
			.filter(Boolean)
			.join(" ")

		for (const model of route.models) {
			if (signal?.aborted) {
				throw new Error("Transcription cancelled.")
			}
			const url = await getSecurityGuard().assertPublicHttpUrl(`${route.endpointUrl}/${encodeURIComponent(model)}:generateContent`)
			try {
				const response = await fetch(url.toString(), {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"x-goog-api-key": route.apiKey,
					},
					body: JSON.stringify({
						contents: [
							{
								role: "user",
								parts: [
									{ text: instruction },
									{
										inlineData: {
											mimeType: input.mimeType,
											data: input.audio.toString("base64"),
										},
									},
								],
							},
						],
						generationConfig: { temperature: 0 },
					}),
					signal: combineSignals(CLOUD_TIMEOUT_MS, signal),
				})
				const rawText = await getSecurityGuard().readBoundedText(response, 512 * 1024)
				if (!response.ok) {
					const detail = extractSafeProviderErrorDetail(rawText, response.status)
					lastError = `gemini (${model}): ${detail}`
					if (response.status === 401 || response.status === 403) {
						break
					}
					continue
				}
				const parsed = JSON.parse(rawText) as {
					candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
				}
				const text = (parsed.candidates?.[0]?.content?.parts ?? [])
					.map((p) => p.text ?? "")
					.join(" ")
					.trim()
				return {
					result: {
						text,
						provider: "gemini",
						model,
						durationMs: Math.max(0, Date.now() - startedAt),
					},
				}
			} catch (err) {
				if (signal?.aborted) {
					throw new Error("Transcription cancelled.")
				}
				lastError = err instanceof Error ? err.message : String(err)
			}
		}

		return { error: lastError }
	}

	private async tryLocalWhisperCli(
		input: AudioTranscriptionInput,
		startedAt: number,
	): Promise<AudioTranscriptionResult | null> {
		const cli = findExecutableOnPath(["whisper-cli", "whisper"])
		if (!cli) return null

		const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), "meowacc-stt-"))
		const audioPath = path.join(tempDir, `recording${input.ext}`)
		try {
			await fsp.writeFile(audioPath, input.audio, process.platform === "win32" ? undefined : { mode: 0o600 })
			const env = buildRuntimeSpawnEnv(process.env, { homeDir: os.homedir() })

			if (cli.name === "whisper") {
				const args = [
					audioPath,
					"--output_format",
					"txt",
					"--output_dir",
					tempDir,
					...(input.language?.trim() ? ["--language", input.language.trim()] : []),
				]
				await execFileAsync(cli.fullPath, args, {
					timeout: LOCAL_CLI_TIMEOUT_MS,
					maxBuffer: 2 * 1024 * 1024,
					windowsHide: true,
					env,
				})
				const txtPath = path.join(tempDir, "recording.txt")
				const text = (await fsp.readFile(txtPath, "utf8").catch(() => "")).trim()
				return {
					text,
					provider: "local-whisper",
					model: "whisper",
					durationMs: Math.max(0, Date.now() - startedAt),
				}
			}

			const modelPath = resolveLocalWhisperModelPath()
			if (!modelPath) {
				return null
			}

			// whisper-cli (whisper.cpp) expects 16kHz mono PCM WAV; transcode via ffmpeg if needed
			let whisperInputPath = audioPath
			if (input.ext !== ".wav") {
				const ffmpeg = findExecutableOnPath(["ffmpeg"])
				if (!ffmpeg) {
					return null
				}
				const wavPath = path.join(tempDir, "recording.wav")
				await execFileAsync(
					ffmpeg.fullPath,
					["-y", "-i", audioPath, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wavPath],
					{
						timeout: FFMPEG_TIMEOUT_MS,
						maxBuffer: 1024 * 1024,
						windowsHide: true,
						env,
					},
				)
				whisperInputPath = wavPath
			}

			const { stdout } = await execFileAsync(
				cli.fullPath,
				["-m", modelPath, "-f", whisperInputPath, "--no-timestamps"],
				{
					timeout: LOCAL_CLI_TIMEOUT_MS,
					maxBuffer: 2 * 1024 * 1024,
					windowsHide: true,
					env,
				},
			)
			return {
				text: stdout.trim(),
				provider: "local-whisper-cpp",
				model: path.basename(modelPath),
				durationMs: Math.max(0, Date.now() - startedAt),
			}
		} catch {
			return null
		} finally {
			await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
		}
	}
}

registerAudioTranscriber(new AudioTranscriber())
