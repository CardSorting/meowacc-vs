/** [LAYER: UI] */
interface NavigatorUAData {
	platform: string
	brands: { brand: string; version: string }[]
}

const unknown = "Unknown"

const platforms = {
	windows: /win32/,
	mac: /darwin/,
	linux: /linux/,
}

export const detectMetaKeyChar = (platform: string) => {
	if (platform.match(platforms.mac)) {
		return "CMD"
	}
	if (platform.match(platforms.windows)) {
		return "Win"
	}
	if (platform.match(platforms.linux)) {
		return "Alt"
	}
	return "CMD"
}

const userAgent = navigator?.userAgent || ""

const isChrome = userAgent.indexOf("Chrome") >= 0

export const isSafari = !isChrome && userAgent.indexOf("Safari") >= 0

/**
 * Gets the current platform: 'windows', 'mac', or 'linux'
 * Defaults to 'linux' if platform cannot be determined
 */
function getCurrentPlatform() {
	// Fallback to linux if platform is not available
	switch (process?.platform) {
		case "win32":
			return "windows"
		case "darwin":
			return "mac"
		default:
			return "linux"
	}
}

/**
 * Checks if the platform is macOS or Linux
 * @returns true if platform is darwin (macOS) or linux
 */
const isMacOSOrLinux = (): boolean => {
	return getCurrentPlatform() !== "windows" // Non-Windows
}
