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
