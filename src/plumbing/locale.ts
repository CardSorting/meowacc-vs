/** [LAYER: PLUMBING] */

const LOCALE_PREFIX_TO_LANGUAGE: ReadonlyArray<readonly [string, string]> = [
	["zh-tw", "Traditional Chinese - 繁體中文"],
	["zh-hk", "Traditional Chinese - 繁體中文"],
	["zh-mo", "Traditional Chinese - 繁體中文"],
	["zh-hant", "Traditional Chinese - 繁體中文"],
	["zh", "Simplified Chinese - 简体中文"],
	["pt-pt", "Portuguese - Português (Portugal)"],
	["pt", "Portuguese - Português (Brasil)"],
	["ar", "Arabic - العربية"],
	["cs", "Czech - Čeština"],
	["fr", "French - Français"],
	["de", "German - Deutsch"],
	["hi", "Hindi - हिन्दी"],
	["hu", "Hungarian - Magyar"],
	["it", "Italian - Italiano"],
	["ja", "Japanese - 日本語"],
	["ko", "Korean - 한국어"],
	["pl", "Polish - Polski"],
	["ru", "Russian - Русский"],
	["es", "Spanish - Español"],
	["tr", "Turkish - Türkçe"],
	["en", "English"],
]

/** Maps a BCP-47 locale tag (e.g. `ja-JP`, `zh-CN`, `pt-BR`) to a supported LUMI language label. */
export function mapLocaleTagToLanguage(localeTag: string | undefined): string {
	const normalized = (localeTag ?? "").trim().replace(/_/g, "-").toLowerCase()
	if (!normalized) return "English"
	for (const [prefix, label] of LOCALE_PREFIX_TO_LANGUAGE) {
		if (normalized === prefix || normalized.startsWith(`${prefix}-`)) {
			return label
		}
	}
	return "English"
}

/** Detects the user's device / VS Code locale dynamically (NLS config -> Intl -> POSIX env). */
export function detectDeviceLocaleTag(): string {
	try {
		const rawNls = process.env.VSCODE_NLS_CONFIG
		if (rawNls) {
			const parsed = JSON.parse(rawNls) as { locale?: string }
			if (typeof parsed.locale === "string" && parsed.locale.trim()) {
				return parsed.locale.trim()
			}
		}
	} catch {
		// Fall through to Intl / env detection
	}
	try {
		const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale
		if (intlLocale) return intlLocale
	} catch {
		// Ignore Intl failures
	}
	const envLocale = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || ""
	return envLocale.split(".")[0] || "en"
}

/** Resolves `"auto"` (or unset) preferredLanguage to the user's current device language. */
export function resolvePreferredLanguage(stored: unknown): string {
	const raw = typeof stored === "string" ? stored.trim() : ""
	if (!raw || raw.toLowerCase() === "auto") {
		return mapLocaleTagToLanguage(detectDeviceLocaleTag())
	}
	return raw
}
