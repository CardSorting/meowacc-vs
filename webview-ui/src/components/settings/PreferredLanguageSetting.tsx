/** [LAYER: UI] */
import { VSCodeDropdown, VSCodeOption } from "@vscode/webview-ui-toolkit/react"
import React, { useMemo } from "react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { updateSetting } from "./utils/settingsHandlers"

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

function detectBrowserLanguageLabel(): string {
	const raw =
		(typeof navigator !== "undefined" && (navigator.languages?.[0] || navigator.language)) ||
		Intl.DateTimeFormat().resolvedOptions().locale ||
		"en"
	const normalized = raw.trim().replace(/_/g, "-").toLowerCase()
	for (const [prefix, label] of LOCALE_PREFIX_TO_LANGUAGE) {
		if (normalized === prefix || normalized.startsWith(`${prefix}-`)) {
			return label
		}
	}
	return "English"
}

const PreferredLanguageSetting: React.FC = () => {
	const { preferredLanguage } = useExtensionState()
	const detectedLanguage = useMemo(() => detectBrowserLanguageLabel(), [])
	const currentValue = !preferredLanguage || preferredLanguage === "auto" ? "auto" : preferredLanguage

	const handleLanguageChange = (newLanguage: string) => {
		updateSetting("preferredLanguage", newLanguage)
	}

	return (
		<div>
			<label className="block mb-1 text-xs font-medium text-foreground" htmlFor="preferred-language-dropdown">
				Preferred Language
			</label>
			<VSCodeDropdown
				currentValue={currentValue}
				id="preferred-language-dropdown"
				onChange={(e: any) => {
					handleLanguageChange(e.target.value)
				}}
				style={{ width: "100%" }}>
				<VSCodeOption value="auto">Auto (Match device — {detectedLanguage})</VSCodeOption>
				<VSCodeOption value="English">English</VSCodeOption>
				<VSCodeOption value="Arabic - العربية">Arabic - العربية</VSCodeOption>
				<VSCodeOption value="Portuguese - Português (Brasil)">Portuguese - Português (Brasil)</VSCodeOption>
				<VSCodeOption value="Czech - Čeština">Czech - Čeština</VSCodeOption>
				<VSCodeOption value="French - Français">French - Français</VSCodeOption>
				<VSCodeOption value="German - Deutsch">German - Deutsch</VSCodeOption>
				<VSCodeOption value="Hindi - हिन्दी">Hindi - हिन्दी</VSCodeOption>
				<VSCodeOption value="Hungarian - Magyar">Hungarian - Magyar</VSCodeOption>
				<VSCodeOption value="Italian - Italiano">Italian - Italiano</VSCodeOption>
				<VSCodeOption value="Japanese - 日本語">Japanese - 日本語</VSCodeOption>
				<VSCodeOption value="Korean - 한국어">Korean - 한국어</VSCodeOption>
				<VSCodeOption value="Polish - Polski">Polish - Polski</VSCodeOption>
				<VSCodeOption value="Portuguese - Português (Portugal)">Portuguese - Português (Portugal)</VSCodeOption>
				<VSCodeOption value="Russian - Русский">Russian - Русский</VSCodeOption>
				<VSCodeOption value="Simplified Chinese - 简体中文">Simplified Chinese - 简体中文</VSCodeOption>
				<VSCodeOption value="Spanish - Español">Spanish - Español</VSCodeOption>
				<VSCodeOption value="Traditional Chinese - 繁體中文">Traditional Chinese - 繁體中文</VSCodeOption>
				<VSCodeOption value="Turkish - Türkçe">Turkish - Türkçe</VSCodeOption>
			</VSCodeDropdown>
			<p className="text-xs text-description mt-1">
				Automatically follows your device language ({detectedLanguage}), or choose an override.
			</p>
		</div>
	)
}

export default React.memo(PreferredLanguageSetting)
