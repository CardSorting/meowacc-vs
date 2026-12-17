// [LAYER: PLUMBING]
import { describe, expect, it } from "vitest"
import {
	arePathsEqualCrossPlatform,
	buildGitExecOptions,
	buildRuntimeSpawnEnv,
	getPathEnvKey,
	getShellProfileCandidates,
	isCommandToolName,
	isWindowsExecutableName,
	parseCrossPlatformExitStatus,
	parsePathEntries,
} from "../shell"

describe("cross-platform shell plumbing (macOS, Linux, Windows)", () => {
	it("normalizes PATH/Path keys, strips Windows quotes, and deduplicates case-insensitively on win32", () => {
		const winEnv = { Path: '"C:\\Program Files\\Git\\cmd";C:\\Windows\\System32;c:\\windows\\system32;' }
		expect(getPathEnvKey(winEnv, "win32")).toBe("Path")
		expect(parsePathEntries(winEnv, "win32")).toEqual(["C:\\Program Files\\Git\\cmd", "C:\\Windows\\System32"])

		const posixEnv = { PATH: "/custom/bin:/usr/bin:/custom/bin" }
		expect(getPathEnvKey(posixEnv, "darwin")).toBe("PATH")
		expect(parsePathEntries(posixEnv, "darwin")).toEqual(["/custom/bin", "/usr/bin"])
	})

	it("validates Windows executable extensions via PATHEXT", () => {
		expect(isWindowsExecutableName("C:\\bin\\heav3ns-micro.exe", {})).toBe(true)
		expect(isWindowsExecutableName("C:\\bin\\tool.CMD", {})).toBe(true)
		expect(isWindowsExecutableName("C:\\bin\\heav3ns-micro", {})).toBe(false)
		expect(isWindowsExecutableName("C:\\bin\\readme.txt", {})).toBe(false)
	})

	it("builds non-interactive runtime spawn env across darwin, linux, and win32 without breaking user PATH precedence", () => {
		const macEnv = buildRuntimeSpawnEnv({ PATH: "/my/node/bin" }, { platform: "darwin", homeDir: "/Users/dev" })
		expect(macEnv.PATH?.startsWith("/my/node/bin:")).toBe(true)
		expect(macEnv.PATH).toContain("/opt/homebrew/bin")
		expect(macEnv.PATH).toContain("/Users/dev/.cargo/bin")
		expect(macEnv.PAGER).toBe("cat")
		expect(macEnv.GIT_PAGER).toBe("cat")
		expect(macEnv.GIT_TERMINAL_PROMPT).toBe("0")

		const linuxEnv = buildRuntimeSpawnEnv({ PATH: "/usr/bin" }, { platform: "linux", homeDir: "/home/dev" })
		expect(linuxEnv.PATH).not.toContain("/opt/homebrew/bin")
		expect(linuxEnv.PATH).toContain("/home/dev/.local/bin")

		const winEnv = buildRuntimeSpawnEnv({ Path: "C:\\Tools" }, { platform: "win32", preferredShell: "pwsh" })
		expect(winEnv.Path).toBe("C:\\Tools")
		expect(winEnv.PATH).toBeUndefined()
		expect(winEnv.MEOWACC_PREFERRED_SHELL).toBe("pwsh")
		expect(winEnv.GIT_TERMINAL_PROMPT).toBe("0")

		const gitOpts = buildGitExecOptions("/repo", { PATH: "/usr/bin" }, { platform: "win32" })
		expect(gitOpts.windowsHide).toBe(true)
		expect(gitOpts.timeout).toBe(15_000)
		expect(gitOpts.maxBuffer).toBe(4 * 1024 * 1024)

		// Strips VS Code Extension Host Electron/debugger env vars while preserving benign NODE_OPTIONS
		const sanitizedEnv = buildRuntimeSpawnEnv(
			{
				PATH: "/usr/bin",
				ELECTRON_RUN_AS_NODE: "1",
				VSCODE_INSPECTOR_OPTIONS: '{"port":9229}',
				NODE_OPTIONS: "--inspect-brk=9229 --max-old-space-size=4096 --inspect",
			},
			{ platform: "darwin" },
		)
		expect(sanitizedEnv.ELECTRON_RUN_AS_NODE).toBeUndefined()
		expect(sanitizedEnv.VSCODE_INSPECTOR_OPTIONS).toBeUndefined()
		expect(sanitizedEnv.NODE_OPTIONS).toBe("--max-old-space-size=4096")
	})

	it("compares filesystem paths with platform-accurate slash and case semantics", () => {
		expect(arePathsEqualCrossPlatform("C:/Users/Dev/Repo/", "c:\\users\\dev\\repo", "win32")).toBe(true)
		expect(arePathsEqualCrossPlatform("/Users/Dev/Repo/", "/users/dev/repo", "darwin")).toBe(true)
		expect(arePathsEqualCrossPlatform("/home/dev/Repo", "/home/dev/repo", "linux")).toBe(false)
		expect(arePathsEqualCrossPlatform("/home/dev/Repo/", "/home/dev/Repo", "linux")).toBe(true)
	})

	it("discovers platform-specific terminal shell candidates for win32, darwin, and linux", () => {
		const winShells = getShellProfileCandidates("win32", {
			SystemRoot: "C:\\Windows",
			ProgramFiles: "C:\\Program Files",
			ComSpec: "C:\\Windows\\System32\\cmd.exe",
			Path: "C:\\Scoop\\shims",
		})
		expect(winShells.map((s) => s.id)).toEqual(expect.arrayContaining(["pwsh", "powershell", "cmd", "git-bash", "wsl"]))
		expect(winShells.some((s) => s.path === "C:\\Scoop\\shims\\pwsh.exe")).toBe(true)

		const macShells = getShellProfileCandidates("darwin", { SHELL: "/opt/homebrew/bin/fish" })
		expect(macShells[0]?.path).toBe("/opt/homebrew/bin/fish")
		expect(macShells.map((s) => s.id)).toEqual(expect.arrayContaining(["zsh", "bash", "sh"]))

		const linuxShells = getShellProfileCandidates("linux", { SHELL: "/usr/bin/zsh" })
		expect(linuxShells[0]?.path).toBe("/usr/bin/zsh")
		expect(linuxShells.map((s) => s.id)).toEqual(expect.arrayContaining(["bash", "zsh", "sh"]))
	})

	it("recognizes shell/command tool names across macOS, Linux, and Windows", () => {
		for (const tool of ["run_command", "bash", "zsh", "sh", "powershell", "pwsh", "cmd", "terminal_exec"]) {
			expect(isCommandToolName(tool)).toBe(true)
		}
		for (const tool of ["read_file", "edit_file", "grep_search", ""]) {
			expect(isCommandToolName(tool)).toBe(false)
		}
	})

	it("parses exit codes, POSIX signals, Windows NTSTATUS codes, and command-not-found errors", () => {
		expect(parseCrossPlatformExitStatus("Process exited with code 2")).toEqual({ exitCode: 2 })
		expect(parseCrossPlatformExitStatus("Killed by signal SIGKILL (exit code 137)")).toEqual({
			exitCode: 137,
			signal: "SIGKILL",
		})
		expect(parseCrossPlatformExitStatus("Command exited with status 143")).toEqual({
			exitCode: 143,
			signal: "SIGTERM",
			cancelled: true,
		})
		expect(parseCrossPlatformExitStatus("Process terminated with 0xC000013A")).toEqual({
			exitCode: 130,
			signal: "SIGINT",
			cancelled: true,
		})
		expect(parseCrossPlatformExitStatus("Fatal error 0xC0000005")).toEqual({
			exitCode: 139,
			signal: "SIGSEGV",
		})
		expect(parseCrossPlatformExitStatus("'node' is not recognized as an internal or external command")).toEqual({
			commandNotFound: true,
			exitCode: 127,
		})
		expect(parseCrossPlatformExitStatus("zsh:1: command not found: pnpm")).toEqual({
			commandNotFound: true,
			exitCode: 127,
		})
		expect(parseCrossPlatformExitStatus("PowerShell ExitCode: 5")).toEqual({ exitCode: 5 })
	})
})
