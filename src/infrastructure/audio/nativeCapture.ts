// [LAYER: INFRASTRUCTURE]
import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process"
import * as fsp from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import {
	type INativeVoiceCapture,
	type NativeVoiceCaptureResult,
	type NativeVoiceCaptureStatus,
	registerNativeVoiceCapture,
} from "@domain/interfaces/index"
import {
	getNativeCaptureSpecs,
	MAX_AUDIO_BYTES,
	type NativeCaptureSpec,
	parseAvfoundationAudioDevice,
	parseDshowAudioDevice,
} from "@plumbing/audio"
import { buildRuntimeSpawnEnv } from "@plumbing/shell"
import { findAudioExecutableOnPath } from "./probe"

const MAX_CAPTURE_MS = 120_000
const STARTUP_VERIFY_MS = 220
const STOP_GRACE_MS = 2500
const DEVICE_PROBE_TIMEOUT_MS = 3000
const DEVICE_CACHE_TTL_MS = 30_000

interface ActiveNativeRecording {
	proc: ChildProcessWithoutNullStreams
	spec: NativeCaptureSpec
	tempDir: string
	outputPath: string
	startedAt: number
	stderrTail: string[]
	watchdog: ReturnType<typeof setTimeout>
}

interface PendingNativeStartup {
	proc: ChildProcessWithoutNullStreams
	stopMethod: "stdin-q" | "sigint"
	tempDir: string
}

interface FfmpegDeviceOverrides {
	darwinAvfoundationInput?: string
	win32DshowAudioDevice?: string
}

function runFfmpegDeviceProbe(
	ffmpegPath: string,
	args: string[],
	env: NodeJS.ProcessEnv,
): Promise<string> {
	return new Promise<string>((resolve) => {
		execFile(
			ffmpegPath,
			args,
			{ timeout: DEVICE_PROBE_TIMEOUT_MS, windowsHide: true, env, maxBuffer: 512 * 1024 },
			(_err, stdout, stderr) => {
				resolve(`${stderr ?? ""}\n${stdout ?? ""}`)
			},
		)
	})
}

function terminateChildProcess(proc: ChildProcessWithoutNullStreams, stopMethod: "stdin-q" | "sigint", immediate: boolean): Promise<void> {
	if (proc.exitCode !== null || proc.killed) {
		return Promise.resolve()
	}
	return new Promise<void>((resolve) => {
		let settled = false
		const done = () => {
			if (settled) return
			settled = true
			clearTimeout(forceTimer)
			resolve()
		}
		proc.once("exit", done)

		const forceKill = () => {
			if (process.platform === "win32" && typeof proc.pid === "number" && proc.pid > 0) {
				execFile("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { timeout: 3000, windowsHide: true }, () => {
					try {
						proc.kill()
					} catch {
						// ignore
					}
					done()
				})
				return
			}
			try {
				proc.kill("SIGKILL")
			} catch {
				// ignore
			}
			done()
		}

		const forceTimer = setTimeout(forceKill, immediate ? 300 : STOP_GRACE_MS)
		forceTimer.unref?.()

		if (immediate) {
			try {
				proc.kill("SIGTERM")
			} catch {
				forceKill()
			}
			return
		}

		if (stopMethod === "stdin-q" && proc.stdin.writable) {
			try {
				proc.stdin.write("q\n")
				proc.stdin.end()
				return
			} catch {
				// fall through to signal
			}
		}
		try {
			proc.kill("SIGINT")
		} catch {
			try {
				proc.kill("SIGTERM")
			} catch {
				forceKill()
			}
		}
	})
}

/**
 * Native Extension Host microphone capture fallback.
 * Bypasses VS Code Electron webview `getUserMedia` iframe permission restrictions by capturing
 * 16kHz mono PCM WAV directly via installed OS audio tools (`rec`, `ffmpeg`, `pw-record`, `parecord`, `arecord`, `sox`).
 */
export class NativeVoiceCapture implements INativeVoiceCapture {
	private active: ActiveNativeRecording | null = null
	private pendingStartup: PendingNativeStartup | null = null
	private lastRecording: NativeVoiceCaptureResult | null = null
	private captureEpoch = 0
	private deviceCache: { key: string; expiresAt: number; overrides: FfmpegDeviceOverrides } | null = null

	private resolveAvailableSpecs(
		outputPath: string,
		overrides?: FfmpegDeviceOverrides,
	): Array<{ spec: NativeCaptureSpec; fullPath: string }> {
		const specs = getNativeCaptureSpecs(process.platform, outputPath, overrides)
		const resolved: Array<{ spec: NativeCaptureSpec; fullPath: string }> = []
		const pathCache = new Map<string, string | null>()
		for (const spec of specs) {
			let fullPath = pathCache.get(spec.binary)
			if (fullPath === undefined) {
				fullPath = findAudioExecutableOnPath([spec.binary])?.fullPath ?? null
				pathCache.set(spec.binary, fullPath)
			}
			if (fullPath) {
				resolved.push({ spec, fullPath })
			}
		}
		return resolved
	}

	private async resolveFfmpegDeviceOverrides(
		ffmpegPath: string,
		env: NodeJS.ProcessEnv,
	): Promise<FfmpegDeviceOverrides> {
		if (process.platform !== "darwin" && process.platform !== "win32") {
			return {}
		}
		const cacheKey = `${process.platform}:${ffmpegPath}`
		const now = Date.now()
		if (this.deviceCache && this.deviceCache.key === cacheKey && this.deviceCache.expiresAt > now) {
			return this.deviceCache.overrides
		}

		let overrides: FfmpegDeviceOverrides = {}
		if (process.platform === "darwin") {
			const output = await runFfmpegDeviceProbe(
				ffmpegPath,
				["-hide_banner", "-f", "avfoundation", "-list_devices", "true", "-i", ""],
				env,
			)
			overrides = { darwinAvfoundationInput: parseAvfoundationAudioDevice(output) }
		} else if (process.platform === "win32") {
			const output = await runFfmpegDeviceProbe(
				ffmpegPath,
				["-hide_banner", "-f", "dshow", "-list_devices", "true", "-i", "dummy"],
				env,
			)
			const dshowDevice = parseDshowAudioDevice(output)
			if (dshowDevice) {
				overrides = { win32DshowAudioDevice: dshowDevice }
			}
		}

		this.deviceCache = { key: cacheKey, expiresAt: now + DEVICE_CACHE_TTL_MS, overrides }
		return overrides
	}

	private async teardownActiveAndPending(): Promise<void> {
		const pending = this.pendingStartup
		this.pendingStartup = null
		if (pending) {
			try {
				await terminateChildProcess(pending.proc, pending.stopMethod, true)
			} finally {
				await fsp.rm(pending.tempDir, { recursive: true, force: true }).catch(() => undefined)
			}
		}

		const session = this.active
		this.active = null
		if (!session) return
		clearTimeout(session.watchdog)
		try {
			await terminateChildProcess(session.proc, session.spec.stopMethod, true)
		} finally {
			await fsp.rm(session.tempDir, { recursive: true, force: true }).catch(() => undefined)
		}
	}

	public getStatus(): NativeVoiceCaptureStatus {
		if (this.active) {
			return {
				capturing: true,
				backend: this.active.spec.binary,
				available: true,
				availableBackend: this.active.spec.binary,
				hasRetryAudio: Boolean(this.lastRecording),
			}
		}
		const first = this.resolveAvailableSpecs("probe.wav")[0]
		return {
			capturing: false,
			available: Boolean(first),
			availableBackend: first?.spec.binary,
			hasRetryAudio: Boolean(this.lastRecording),
		}
	}

	public getLastRecording(): NativeVoiceCaptureResult | null {
		return this.lastRecording
	}

	public clearLastRecording(): void {
		this.lastRecording = null
	}

	public async start(): Promise<{ backend: string }> {
		const epoch = ++this.captureEpoch
		this.lastRecording = null
		await this.teardownActiveAndPending()
		if (epoch !== this.captureEpoch) {
			throw new Error("Host microphone capture was cancelled.")
		}

		const env = buildRuntimeSpawnEnv(process.env, { homeDir: os.homedir() })
		const initialSpecs = this.resolveAvailableSpecs("probe.wav")
		if (initialSpecs.length === 0) {
			const installHint =
				process.platform === "darwin"
					? "Install ffmpeg or sox (`brew install ffmpeg`)"
					: process.platform === "win32"
						? "Install ffmpeg (`winget install Gyan.FFmpeg`)"
						: "Install alsa-utils, pipewire, sox, or ffmpeg"
			throw new Error(`No native microphone capture tool found on host PATH. ${installHint}.`)
		}

		const ffmpegCandidate = initialSpecs.find((c) => c.spec.binary === "ffmpeg")
		const overrides = ffmpegCandidate
			? await this.resolveFfmpegDeviceOverrides(ffmpegCandidate.fullPath, env)
			: {}
		if (epoch !== this.captureEpoch) {
			throw new Error("Host microphone capture was cancelled.")
		}

		const errors: string[] = []
		const probeSpecs = this.resolveAvailableSpecs("probe.wav", overrides)
		for (let i = 0; i < probeSpecs.length; i += 1) {
			if (epoch !== this.captureEpoch) {
				throw new Error("Host microphone capture was cancelled.")
			}

			const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), "meowacc-mic-"))
			if (epoch !== this.captureEpoch) {
				await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
				throw new Error("Host microphone capture was cancelled.")
			}
			const outputPath = path.join(tempDir, "capture.wav")
			const candidate = this.resolveAvailableSpecs(outputPath, overrides)[i]
			if (!candidate) {
				await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
				continue
			}

			const proc = spawn(candidate.fullPath, candidate.spec.args, {
				stdio: ["pipe", "pipe", "pipe"],
				windowsHide: true,
				env,
			})
			const pendingEntry: PendingNativeStartup = {
				proc,
				stopMethod: candidate.spec.stopMethod,
				tempDir,
			}
			this.pendingStartup = pendingEntry

			const stderrTail: string[] = []
			proc.stderr.setEncoding("utf8")
			proc.stderr.on("data", (chunk: string) => {
				for (const line of chunk.split(/\r?\n/)) {
					const clean = line.trim()
					if (clean) {
						stderrTail.push(clean)
						if (stderrTail.length > 8) stderrTail.shift()
					}
				}
			})

			const earlyExit = await new Promise<string | null>((resolve) => {
				let settled = false
				const finish = (errMsg: string | null) => {
					if (settled) return
					settled = true
					clearTimeout(timer)
					resolve(errMsg)
				}
				proc.once("error", (err) => finish(err.message))
				proc.once("exit", (code) => {
					const detail = stderrTail.slice(-2).join(" | ")
					finish(detail || `${candidate.spec.binary} exited immediately (code ${code ?? "unknown"}).`)
				})
				const timer = setTimeout(() => finish(null), STARTUP_VERIFY_MS)
				timer.unref?.()
			})

			if (this.pendingStartup === pendingEntry) {
				this.pendingStartup = null
			}

			if (epoch !== this.captureEpoch) {
				await terminateChildProcess(proc, candidate.spec.stopMethod, true)
				await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
				throw new Error("Host microphone capture was cancelled.")
			}

			if (earlyExit) {
				await terminateChildProcess(proc, candidate.spec.stopMethod, true)
				await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
				errors.push(`${candidate.spec.binary}: ${earlyExit}`)
				continue
			}

			const watchdog = setTimeout(() => {
				void this.cancel()
			}, MAX_CAPTURE_MS)
			watchdog.unref?.()

			this.active = {
				proc,
				spec: candidate.spec,
				tempDir,
				outputPath,
				startedAt: Date.now(),
				stderrTail,
				watchdog,
			}
			return { backend: candidate.spec.binary }
		}

		throw new Error(`Host microphone capture failed to start (${errors.join("; ") || "all backends failed"}).`)
	}

	public async stop(): Promise<NativeVoiceCaptureResult> {
		const session = this.active
		this.active = null
		if (!session) {
			throw new Error("No active host microphone recording.")
		}
		clearTimeout(session.watchdog)
		try {
			await terminateChildProcess(session.proc, session.spec.stopMethod, false)
			const stat = await fsp.stat(session.outputPath).catch(() => null)
			if (!stat || stat.size <= 44) {
				const detail = session.stderrTail.slice(-2).join(" | ")
				throw new Error(detail ? `No audio captured (${detail})` : "No audio captured from host microphone.")
			}
			if (stat.size > MAX_AUDIO_BYTES) {
				throw new Error(`Host recording exceeded maximum allowed size (${Math.round(MAX_AUDIO_BYTES / (1024 * 1024))} MiB).`)
			}
			const audio = await fsp.readFile(session.outputPath)
			const result: NativeVoiceCaptureResult = {
				audio,
				mimeType: "audio/wav",
				ext: ".wav",
				backend: session.spec.binary,
				durationMs: Math.max(0, Date.now() - session.startedAt),
			}
			this.lastRecording = result
			return result
		} finally {
			await fsp.rm(session.tempDir, { recursive: true, force: true }).catch(() => undefined)
		}
	}

	public async cancel(): Promise<void> {
		this.captureEpoch += 1
		this.lastRecording = null
		await this.teardownActiveAndPending()
	}

	public async dispose(): Promise<void> {
		await this.cancel()
	}
}

registerNativeVoiceCapture(new NativeVoiceCapture())
