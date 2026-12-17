// [LAYER: PLUMBING]
import * as path from "node:path"

export type SupportedPlatform = "darwin" | "linux" | "win32" | (string & {})

export interface ShellProfileCandidate {
	id: string
	name: string
	path: string
	description: string
}

export interface ParsedExitStatus {
	exitCode?: number
	signal?: string
	cancelled?: boolean
	commandNotFound?: boolean
}

const POSIX_SIGNAL_BY_EXIT_CODE: Record<number, string> = {
	129: "SIGHUP",
	130: "SIGINT",
	131: "SIGQUIT",
	134: "SIGABRT",
	137: "SIGKILL",
	139: "SIGSEGV",
	141: "SIGPIPE",
	143: "SIGTERM",
}

const COMMAND_TOOL_TOKENS = [
	"command",
	"shell",
	"bash",
	"zsh",
	"powershell",
	"pwsh",
	"cmd",
	"terminal",
	"exec",
] as const

/**
 * Returns the canonical PATH environment variable key present in `env`
 * (Windows frequently uses `Path` instead of `PATH`; writing both causes child-process collisions).
 */
export function getPathEnvKey(env: Record<string, string | undefined>, platform: SupportedPlatform = process.platform): string {
	if (platform === "win32") {
		for (const key of Object.keys(env)) {
			if (key.toLowerCase() === "path") {
				return key
			}
		}
		return "Path"
	}
	return "PATH"
}

/**
 * Parses PATH entries using the target platform delimiter and strips surrounding Windows quotes.
 */
export function parsePathEntries(
	env: Record<string, string | undefined>,
	platform: SupportedPlatform = process.platform,
): string[] {
	const key = getPathEnvKey(env, platform)
	const raw = env[key] ?? env.PATH ?? env.Path ?? ""
	const delimiter = platform === "win32" ? ";" : ":"
	const out: string[] = []
	const seen = new Set<string>()

	for (const segment of raw.split(delimiter)) {
		const trimmed = segment.trim()
		if (!trimmed) continue
		const unquoted =
			platform === "win32" && trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
				? trimmed.slice(1, -1).trim()
				: trimmed
		if (!unquoted) continue
		const dedupKey = platform === "win32" ? unquoted.toLowerCase() : unquoted
		if (seen.has(dedupKey)) continue
		seen.add(dedupKey)
		out.push(unquoted)
	}
	return out
}

/**
 * Checks whether a filename matches an executable extension on Windows (`PATHEXT`).
 */
export function isWindowsExecutableName(
	filePath: string,
	env: Record<string, string | undefined> = process.env,
): boolean {
	const rawExt = env.PATHEXT ?? env.PathExt ?? ".COM;.EXE;.BAT;.CMD"
	const exts = rawExt
		.split(";")
		.map((ext) => ext.trim().toLowerCase())
		.filter((ext) => ext.startsWith("."))
	const lower = filePath.trim().toLowerCase()
	return exts.some((ext) => lower.endsWith(ext))
}

const INSPECTOR_NODE_OPTION_REGEX = /(?:^|\s)--inspect(?:-(?:brk|port|wait))?(?:=\S+)?(?=\s|$)/g

function sanitizeNodeOptions(raw?: string): string | undefined {
	if (!raw) return undefined
	const cleaned = raw.replace(INSPECTOR_NODE_OPTION_REGEX, " ").replace(/\s+/g, " ").trim()
	return cleaned.length > 0 ? cleaned : undefined
}

/**
 * Compares two filesystem paths with platform-appropriate slash normalization and case sensitivity
 * (case-insensitive on Windows and macOS; case-sensitive on Linux).
 */
export function arePathsEqualCrossPlatform(
	a: string,
	b: string,
	platform: SupportedPlatform = process.platform,
): boolean {
	const normalize = (raw: string): string => {
		const unified = raw.trim().replace(/\\/g, "/").replace(/\/+$/, "")
		const lowered = platform === "win32" || platform === "darwin" ? unified.toLowerCase() : unified
		return lowered || "/"
	}
	return normalize(a) === normalize(b)
}

/**
 * Builds a hardened cross-platform environment for spawned runtime/tool child processes:
 * - Preserves user PATH precedence while appending common macOS/Linux non-login GUI tool paths if missing.
 * - Avoids duplicate `PATH`/`Path` keys on Windows.
 * - Strips VS Code Extension Host Electron/debugger variables (`ELECTRON_RUN_AS_NODE`, `VSCODE_INSPECTOR_OPTIONS`,
 *   `NODE_OPTIONS` `--inspect*` flags) so child `node`/Electron commands never crash or stall on debugger attach.
 * - Sets non-interactive pager & git prompt guards (`PAGER=cat`, `GIT_PAGER=cat`, `GIT_TERMINAL_PROMPT=0`)
 *   so automated commands never hang waiting for interactive TTY input.
 */
export function buildRuntimeSpawnEnv(
	baseEnv: Record<string, string | undefined>,
	options?: {
		platform?: SupportedPlatform
		homeDir?: string
		preferredShell?: string
	},
): Record<string, string | undefined> {
	const platform = options?.platform ?? process.platform
	const env: Record<string, string | undefined> = { ...baseEnv }
	delete env.ELECTRON_RUN_AS_NODE
	delete env.VSCODE_INSPECTOR_OPTIONS
	const sanitizedNodeOpts = sanitizeNodeOptions(env.NODE_OPTIONS)
	if (sanitizedNodeOpts) {
		env.NODE_OPTIONS = sanitizedNodeOpts
	} else {
		delete env.NODE_OPTIONS
	}

	const pathKey = getPathEnvKey(env, platform)
	const entries = parsePathEntries(env, platform)
	const seen = new Set(entries.map((entry) => (platform === "win32" ? entry.toLowerCase() : entry)))

	if (platform !== "win32") {
		const home = options?.homeDir?.trim()
		const posixFallbacks = [
			...(platform === "darwin" ? ["/opt/homebrew/bin", "/opt/homebrew/sbin"] : []),
			"/usr/local/bin",
			"/usr/bin",
			"/bin",
			...(home ? [`${home}/.cargo/bin`, `${home}/.local/bin`] : []),
		]
		for (const dir of posixFallbacks) {
			if (!seen.has(dir)) {
				seen.add(dir)
				entries.push(dir)
			}
		}
	}

	const delimiter = platform === "win32" ? ";" : ":"
	env[pathKey] = entries.join(delimiter)
	if (!env.PAGER) env.PAGER = "cat"
	if (!env.GIT_PAGER) env.GIT_PAGER = "cat"
	if (!env.GIT_TERMINAL_PROMPT) env.GIT_TERMINAL_PROMPT = "0"
	if (options?.preferredShell && options.preferredShell !== "default") {
		env.MEOWACC_PREFERRED_SHELL = options.preferredShell
	}
	return env
}

/**
 * Builds hardened `execFile` options for git subprocess calls across macOS, Linux, and Windows:
 * hides console windows on Windows, enforces bounded timeout & output buffer, and disables prompts/pagers.
 */
export function buildGitExecOptions(
	cwd: string,
	baseEnv: Record<string, string | undefined> = process.env,
	options?: { timeoutMs?: number; maxBufferBytes?: number; platform?: SupportedPlatform },
): {
	cwd: string
	timeout: number
	maxBuffer: number
	windowsHide: true
	env: Record<string, string | undefined>
} {
	return {
		cwd,
		timeout: options?.timeoutMs ?? 15_000,
		maxBuffer: options?.maxBufferBytes ?? 4 * 1024 * 1024,
		windowsHide: true,
		env: buildRuntimeSpawnEnv(baseEnv, { platform: options?.platform }),
	}
}

/**
 * Generates ordered, platform-specific terminal shell profile candidates for probing on disk.
 */
export function getShellProfileCandidates(
	platform: SupportedPlatform,
	env: Record<string, string | undefined>,
	_homeDir?: string,
): ShellProfileCandidate[] {
	if (platform === "win32") {
		const systemRoot = env.SystemRoot || env.SYSTEMROOT || "C:\\Windows"
		const programFiles = env.ProgramFiles || env.PROGRAMFILES || "C:\\Program Files"
		const programFilesX86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)"
		const comspec = env.ComSpec || env.COMSPEC || `${systemRoot}\\System32\\cmd.exe`
		const winJoin = (base: string, ...parts: string[]) => [base.replace(/[\\/]+$/, ""), ...parts].join("\\")

		const candidates: ShellProfileCandidate[] = [
			{
				id: "pwsh",
				name: "PowerShell 7",
				path: winJoin(programFiles, "PowerShell", "7", "pwsh.exe"),
				description: "Cross-platform PowerShell (pwsh)",
			},
			{
				id: "powershell",
				name: "Windows PowerShell",
				path: winJoin(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
				description: "Built-in Windows PowerShell",
			},
			{
				id: "cmd",
				name: "Command Prompt",
				path: comspec,
				description: "Windows Command Prompt (cmd.exe)",
			},
			{
				id: "git-bash",
				name: "Git Bash",
				path: winJoin(programFiles, "Git", "bin", "bash.exe"),
				description: "Git for Windows Bash shell",
			},
			{
				id: "git-bash-x86",
				name: "Git Bash",
				path: winJoin(programFilesX86, "Git", "bin", "bash.exe"),
				description: "Git for Windows Bash shell",
			},
			{
				id: "wsl",
				name: "WSL",
				path: winJoin(systemRoot, "System32", "wsl.exe"),
				description: "Windows Subsystem for Linux",
			},
		]

		// Also probe PATH for pwsh.exe if installed in a custom directory (Scoop, Chocolatey, dotnet tool)
		for (const dir of parsePathEntries(env, "win32")) {
			candidates.push({
				id: "pwsh",
				name: "PowerShell 7",
				path: winJoin(dir, "pwsh.exe"),
				description: "Cross-platform PowerShell (pwsh)",
			})
		}
		return candidates
	}

	const candidates: ShellProfileCandidate[] = []
	const userShell = env.SHELL?.trim()
	if (userShell) {
		const base = path.posix.basename(userShell).toLowerCase()
		candidates.push({
			id: base || "login-shell",
			name: base || "Login shell",
			path: userShell,
			description: "Configured login shell ($SHELL)",
		})
	}

	if (platform === "darwin") {
		candidates.push(
			{ id: "zsh", name: "zsh", path: "/bin/zsh", description: "macOS default Z shell" },
			{ id: "zsh", name: "zsh (Homebrew)", path: "/opt/homebrew/bin/zsh", description: "Homebrew Z shell" },
			{ id: "bash", name: "bash", path: "/bin/bash", description: "Bourne-Again shell" },
			{ id: "bash", name: "bash (Homebrew)", path: "/opt/homebrew/bin/bash", description: "Homebrew Bash" },
			{ id: "fish", name: "fish", path: "/opt/homebrew/bin/fish", description: "Friendly interactive shell" },
			{ id: "fish", name: "fish", path: "/usr/local/bin/fish", description: "Friendly interactive shell" },
			{ id: "sh", name: "sh", path: "/bin/sh", description: "POSIX Bourne shell" },
		)
	} else {
		candidates.push(
			{ id: "bash", name: "bash", path: "/bin/bash", description: "Bourne-Again shell" },
			{ id: "bash", name: "bash", path: "/usr/bin/bash", description: "Bourne-Again shell" },
			{ id: "zsh", name: "zsh", path: "/usr/bin/zsh", description: "Z shell" },
			{ id: "zsh", name: "zsh", path: "/bin/zsh", description: "Z shell" },
			{ id: "fish", name: "fish", path: "/usr/bin/fish", description: "Friendly interactive shell" },
			{ id: "sh", name: "sh", path: "/bin/sh", description: "POSIX shell" },
		)
	}
	return candidates
}

/**
 * Classifies whether a runtime tool identifier represents a shell/terminal command across macOS, Linux, and Windows.
 */
export function isCommandToolName(toolName?: string): boolean {
	if (!toolName) return false
	const lower = toolName.trim().toLowerCase()
	if (!lower) return false
	if (lower === "sh") return true
	return COMMAND_TOOL_TOKENS.some((token) => lower.includes(token))
}

/**
 * Parses exit codes, POSIX signals, Windows NTSTATUS codes, and command-not-found markers
 * from command output or runtime detail text across macOS, Linux, and Windows.
 */
export function parseCrossPlatformExitStatus(text?: string): ParsedExitStatus {
	if (!text) return {}
	const result: ParsedExitStatus = {}

	// Windows NTSTATUS Ctrl+C exit (0xC000013A / -1073741510 / 3221225786)
	if (/\b(?:0xc000013a|-1073741510|3221225786)\b/i.test(text)) {
		return { exitCode: 130, signal: "SIGINT", cancelled: true }
	}
	// Windows NTSTATUS Access Violation (0xC0000005 / -1073741819)
	if (/\b(?:0xc0000005|-1073741819)\b/i.test(text)) {
		return { exitCode: 139, signal: "SIGSEGV" }
	}

	// Explicit POSIX signal names
	const sigMatch = /\b(?:killed|terminated|stopped)\s+by\s+signal\s+(SIG[A-Z0-9]+)\b|\bsignal[:=\s]+(SIG[A-Z0-9]+)\b/i.exec(text)
	if (sigMatch) {
		const sig = (sigMatch[1] ?? sigMatch[2])?.toUpperCase()
		if (sig) {
			result.signal = sig
			if (sig === "SIGINT" || sig === "SIGTERM") {
				result.cancelled = true
			}
		}
	}

	// Cross-platform exit code patterns (POSIX, Cargo, Node, PowerShell ExitCode / LastExitCode)
	const codeMatch =
		/\b(?:exited\s+with\s+(?:status|code)|exit(?:ed)?(?:\s+code|\s+status)?|exitcode|lastexitcode)\s*[:=\s]+\s*(-?\d+)\b/i.exec(
			text,
		)
	if (codeMatch?.[1]) {
		const parsed = Number.parseInt(codeMatch[1], 10)
		if (Number.isFinite(parsed)) {
			result.exitCode = parsed
			if (!result.signal && parsed in POSIX_SIGNAL_BY_EXIT_CODE) {
				result.signal = POSIX_SIGNAL_BY_EXIT_CODE[parsed]
				if (parsed === 130 || parsed === 143) {
					result.cancelled = true
				}
			}
		}
	}

	// Command-not-found detection across cmd.exe, PowerShell, bash, zsh, sh
	if (
		/is not recognized as an internal or external command/i.test(text) ||
		/CommandNotFoundException/i.test(text) ||
		/\bcommand not found\b/i.test(text) ||
		/The term ['"][^'"]+['"] is not recognized/i.test(text)
	) {
		result.commandNotFound = true
		if (result.exitCode === undefined) {
			result.exitCode = 127
		}
	}

	return result
}
