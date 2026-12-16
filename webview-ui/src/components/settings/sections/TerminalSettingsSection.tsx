/** [LAYER: UI] */
import { UpdateTerminalConnectionTimeoutResponse } from "@shared/proto/index.dietcode"
import { VSCodeCheckbox, VSCodeDropdown, VSCodeOption, VSCodeTextField } from "@vscode/webview-ui-toolkit/react"
import React, { useEffect, useMemo, useRef, useState } from "react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { StateServiceClient } from "../../../services/grpc-client"
import Section from "../Section"
import TerminalOutputLineLimitSlider from "../TerminalOutputLineLimitSlider"
import { updateSetting } from "../utils/settingsHandlers"

interface TerminalSettingsSectionProps {
	renderSectionHeader: (tabId: string) => JSX.Element | null
}

const DEFAULT_TERMINAL_PROFILE_FALLBACK = [
	{
		id: "default",
		name: "Default",
		description: "Use VS Code's default terminal profile",
	},
]

const TIMEOUT_DEBOUNCE_MS = 350

const TerminalSettingsSection: React.FC<TerminalSettingsSectionProps> = ({ renderSectionHeader }) => {
	const { shellIntegrationTimeout, terminalReuseEnabled, defaultTerminalProfile, availableTerminalProfiles } =
		useExtensionState()

	const [inputValue, setInputValue] = useState((shellIntegrationTimeout / 1000).toString())
	const [inputError, setInputError] = useState<string | null>(null)
	const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
	const isMountedRef = useRef(true)

	useEffect(() => {
		isMountedRef.current = true
		return () => {
			isMountedRef.current = false
			if (debounceTimerRef.current !== null) {
				clearTimeout(debounceTimerRef.current)
				debounceTimerRef.current = null
			}
		}
	}, [])

	// Sync input when shellIntegrationTimeout updates externally (e.g., state reset)
	useEffect(() => {
		setInputValue((shellIntegrationTimeout / 1000).toString())
		setInputError(null)
	}, [shellIntegrationTimeout])

	const handleTimeoutChange = (event: Event) => {
		const target = event.target as HTMLInputElement
		const value = target.value

		setInputValue(value)

		if (debounceTimerRef.current !== null) {
			clearTimeout(debounceTimerRef.current)
			debounceTimerRef.current = null
		}

		const seconds = Number.parseFloat(value)
		if (Number.isNaN(seconds) || seconds <= 0) {
			setInputError("Please enter a positive number")
			return
		}

		setInputError(null)
		const timeoutMs = Math.round(seconds * 1000)

		debounceTimerRef.current = setTimeout(() => {
			debounceTimerRef.current = null
			StateServiceClient.updateTerminalConnectionTimeout({ timeoutMs })
				.then((response: UpdateTerminalConnectionTimeoutResponse) => {
					if (!isMountedRef.current) return
					if (response.timeoutMs !== undefined) {
						setInputValue((response.timeoutMs / 1000).toString())
					}
				})
				.catch((error) => {
					console.error("Failed to update terminal connection timeout:", error)
					if (isMountedRef.current) {
						setInputError("Could not save timeout. Please try again.")
					}
				})
		}, TIMEOUT_DEBOUNCE_MS)
	}

	const handleInputBlur = () => {
		if (inputError) {
			setInputValue((shellIntegrationTimeout / 1000).toString())
			setInputError(null)
		}
	}

	const handleTerminalReuseChange = (event: Event) => {
		const target = event.target as HTMLInputElement
		updateSetting("terminalReuseEnabled", target.checked)
	}

	const handleDefaultTerminalProfileChange = (event: Event) => {
		const target = event.target as HTMLSelectElement
		updateSetting("defaultTerminalProfile", target.value || "default")
	}

	const profilesToShow = useMemo(
		() => (availableTerminalProfiles.length > 0 ? availableTerminalProfiles : DEFAULT_TERMINAL_PROFILE_FALLBACK),
		[availableTerminalProfiles],
	)

	return (
		<div>
			{renderSectionHeader("terminal")}
			<Section>
				<div className="mb-5" id="terminal-settings-section">
					<div className="mb-4">
						<label className="font-medium block mb-1" htmlFor="default-terminal-profile">
							Default Terminal Profile
						</label>
						<VSCodeDropdown
							className="w-full"
							id="default-terminal-profile"
							onChange={(event) => handleDefaultTerminalProfileChange(event as Event)}
							value={defaultTerminalProfile || "default"}>
							{profilesToShow.map((profile) => (
								<VSCodeOption key={profile.id} title={profile.description} value={profile.id}>
									{profile.name}
								</VSCodeOption>
							))}
						</VSCodeDropdown>
						<p className="text-xs text-(--vscode-descriptionForeground) mt-1">
							Select the default terminal LUMI will use. &apos;Default&apos; uses your VS Code global setting.
						</p>
					</div>

					<div className="mb-4">
						<div className="mb-2">
							<label className="font-medium block mb-1" htmlFor="shell-integration-timeout">
								Shell integration timeout (seconds)
							</label>
							<div className="flex items-center">
								<VSCodeTextField
									className="w-full"
									id="shell-integration-timeout"
									onBlur={handleInputBlur}
									onInput={(event) => handleTimeoutChange(event as Event)}
									placeholder="Enter timeout in seconds"
									value={inputValue}
								/>
							</div>
							{inputError && (
								<div className="text-(--vscode-errorForeground) text-xs mt-1" role="alert">
									{inputError}
								</div>
							)}
						</div>
						<p className="text-xs text-(--vscode-descriptionForeground)">
							Set how long LUMI waits for shell integration to activate before executing commands. Increase this
							value if you experience terminal connection timeouts.
						</p>
					</div>

					<div className="mb-4">
						<div className="flex items-center mb-2">
							<VSCodeCheckbox
								checked={terminalReuseEnabled ?? true}
								onChange={(event) => handleTerminalReuseChange(event as Event)}>
								Enable aggressive terminal reuse
							</VSCodeCheckbox>
						</div>
						<p className="text-xs text-(--vscode-descriptionForeground)">
							When enabled, LUMI will reuse existing terminal windows that aren&apos;t in the current working directory.
							Disable this if you experience issues with task lockout after a terminal command.
						</p>
					</div>
					<TerminalOutputLineLimitSlider />
					<div className="mt-5 p-3 bg-(--vscode-textBlockQuote-background) rounded border border-(--vscode-textBlockQuote-border)">
						<p className="text-[13px] m-0">
							<strong>Having terminal issues?</strong> Check our{" "}
							<a
								className="text-(--vscode-textLink-foreground) underline hover:no-underline"
								href="https://docs.dietcode.bot/troubleshooting/terminal-quick-fixes"
								rel="noopener noreferrer"
								target="_blank">
								Terminal Quick Fixes
							</a>{" "}
							or the{" "}
							<a
								className="text-(--vscode-textLink-foreground) underline hover:no-underline"
								href="https://docs.dietcode.bot/troubleshooting/terminal-integration-guide"
								rel="noopener noreferrer"
								target="_blank">
								Complete Troubleshooting Guide
							</a>
							.
						</p>
					</div>
				</div>
			</Section>
		</div>
	)
}

export default TerminalSettingsSection
