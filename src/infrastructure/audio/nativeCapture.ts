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
import { getNativeCaptureSpecs, MAX_AUDIO_BYTES, type NativeCaptureSpec } from "@plumbing/audio"
import { buildRuntimeSpawnEnv } from "@plumbing/shell"
import { findAudioExecutableOnPath } from "./probe"

const MAX_CAPTURE_MS = 120_000
const STARTUP_VERIFY_MS = 220
const STOP_GRACE_MS = 2500

interface ActiveNativeRecording {
	proc: ChildProcessWithoutNullStreams
	spec: NativeCaptureSpec
	tempDir: string
	outputPath: string
	startedAt: number
	stderrTail: string[]
	watchdog: ReturnType<typeof setTimeout>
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

	private resolveAvailableSpec(outputPath: string): { spec: NativeCaptureSpec; fullPath: string } | null {
		const specs = getNativeCaptureSpecs(process.platform, outputPath)
		for (const spec of specs) {
			const found = findAudioExecutableOnPath([spec.binary])
			if (found) {
				return { spec, fullPath: found.fullPath }
			}
		}
		return null
	}

	public getStatus(): NativeVoiceCaptureStatus {
		if (this.active) {
			return {
				capturing: true,
				backend: this.active.spec.binary,
				available: true,
				availableBackend: this.active.spec.binary,
			}
		}
		const resolved = this.resolveAvailableSpec("probe.wav")
		return {
			capturing: false,
			available: Boolean(resolved),
			availableBackend: resolved?.spec.binary,
		}
	}

	public async start(): Promise<{ backend: string }> {
		if (this.active) {
			await this.cancel()
		}

		const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), "meowacc-mic-"))
		const outputPath = path.join(tempDir, "capture.wav")
		const resolved = this.resolveAvailableSpec(outputPath)
		if (!resolved) {
			await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
			const installHint =
				process.platform === "darwin"
					? "Install ffmpeg or sox (`brew install ffmpeg`)"
					: process.platform === "win32"
						? "Install ffmpeg (`winget install Gyan.FFmpeg`)"
						: "Install alsa-utils, pipewire, sox, or ffmpeg"
			throw new Error(`No native microphone capture tool found on host PATH. ${installHint}.`)
		}

		const env = buildRuntimeSpawnEnv(process.env, { homeDir: os.homedir() })
		const proc = spawn(resolved.fullPath, resolved.spec.args, {
			stdio: ["pipe", "pipe", "pipe"],
			windowsHide: true,
			env,
		})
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
				finish(detail || `${resolved.spec.binary} exited immediately (code ${code ?? "unknown"}).`)
			})
			const timer = setTimeout(() => finish(null), STARTUP_VERIFY_MS)
			timer.unref?.()
		})

		if (earlyExit) {
			await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
			throw new Error(`Host microphone capture failed to start (${resolved.spec.binary}): ${earlyExit}`)
		}

		const watchdog = setTimeout(() => {
			void this.cancel()
		}, MAX_CAPTURE_MS)
		watchdog.unref?.()

		this.active = {
			proc,
			spec: resolved.spec,
			tempDir,
			outputPath,
			startedAt: Date.now(),
			stderrTail,
			watchdog,
		}
		return { backend: resolved.spec.binary }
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
			return {
				audio,
				mimeType: "audio/wav",
				ext: ".wav",
				backend: session.spec.binary,
				durationMs: Math.max(0, Date.now() - session.startedAt),
			}
		} finally {
			await fsp.rm(session.tempDir, { recursive: true, force: true }).catch(() => undefined)
		}
	}

	public async cancel(): Promise<void> {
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

	public async dispose(): Promise<void> {
		await this.cancel()
	}
}

registerNativeVoiceCapture(new NativeVoiceCapture())
