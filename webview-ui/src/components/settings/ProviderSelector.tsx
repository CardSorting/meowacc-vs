/** [LAYER: UI] */
import type { ApiConfiguration } from "@shared/api"
import { VSCodeTextField } from "@vscode/webview-ui-toolkit/react"
import Fuse from "fuse.js"
import { Check, Lock, RefreshCw, X } from "lucide-react"
import { type FocusEvent, type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DROPDOWN_Z_INDEX, DropdownContainer } from "./constants"
import {
	type ProviderAuthSnapshot,
	type ProviderReadiness,
	type SettingsProviderEntry,
	resolveProviderReadiness,
} from "./utils/providerRegistry"

interface ProviderSelectorProps {
	providerOptions: readonly SettingsProviderEntry[]
	activeProvider: string
	displayedProviderLabel: string
	pendingProvider?: string
	unsupportedProvider?: string
	isRemoteManaged: boolean
	isPopup?: boolean
	apiConfiguration: ApiConfiguration | undefined
	authSnapshot: ProviderAuthSnapshot
	onSelectProvider: (providerId: string) => Promise<void>
}

interface EnrichedProviderOption extends SettingsProviderEntry {
	readiness: ProviderReadiness
}

function ReadinessDot({ state }: { state: ProviderReadiness["state"] }) {
	if (state === "ready") {
		return <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-success" />
	}
	if (state === "connecting") {
		return <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning animate-pulse" />
	}
	return <span aria-hidden className="size-1.5 shrink-0 rounded-full border border-border-panel bg-transparent" />
}

export function ProviderSelector({
	providerOptions,
	activeProvider,
	displayedProviderLabel,
	pendingProvider,
	unsupportedProvider,
	isRemoteManaged,
	isPopup,
	apiConfiguration,
	authSnapshot,
	onSelectProvider,
}: ProviderSelectorProps) {
	const [searchTerm, setSearchTerm] = useState(displayedProviderLabel)
	const [isDropdownVisible, setIsDropdownVisible] = useState(false)
	const [selectedIndex, setSelectedIndex] = useState(-1)
	const listboxId = useId()
	const dropdownRef = useRef<HTMLDivElement>(null)
	const itemRefs = useRef<(HTMLDivElement | null)[]>([])
	const dropdownListRef = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (!isDropdownVisible) {
			setSearchTerm(displayedProviderLabel)
		}
	}, [displayedProviderLabel, isDropdownVisible])

	const enrichedOptions = useMemo<EnrichedProviderOption[]>(
		() =>
			providerOptions.map((option) => ({
				...option,
				readiness: resolveProviderReadiness(option.value, apiConfiguration, authSnapshot),
			})),
		[apiConfiguration, authSnapshot, providerOptions],
	)

	const readyCount = useMemo(
		() => enrichedOptions.filter((option) => option.readiness.state === "ready").length,
		[enrichedOptions],
	)

	const fuse = useMemo(
		() =>
			new Fuse(enrichedOptions, {
				keys: [
					{ name: "label", weight: 2 },
					{ name: "shortLabel", weight: 1.8 },
					{ name: "authMethod", weight: 1 },
					{ name: "keywords", weight: 0.9 },
				],
				threshold: 0.32,
				shouldSort: true,
				isCaseSensitive: false,
				ignoreLocation: true,
				minMatchCharLength: 1,
			}),
		[enrichedOptions],
	)

	const searchResults = useMemo(() => {
		const trimmed = searchTerm.trim()
		if (!trimmed || trimmed === displayedProviderLabel) {
			return enrichedOptions
		}
		return fuse.search(trimmed).map((result) => result.item)
	}, [displayedProviderLabel, enrichedOptions, fuse, searchTerm])

	const commitSelection = (providerId: string) => {
		setIsDropdownVisible(false)
		setSelectedIndex(-1)
		void onSelectProvider(providerId)
	}

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (!isDropdownVisible) {
			if (event.key === "ArrowDown") {
				event.preventDefault()
				setSearchTerm("")
				setIsDropdownVisible(true)
			}
			return
		}

		switch (event.key) {
			case "ArrowDown":
				event.preventDefault()
				setSelectedIndex((prev) => (prev < searchResults.length - 1 ? prev + 1 : prev))
				break
			case "ArrowUp":
				event.preventDefault()
				setSelectedIndex((prev) => (prev > 0 ? prev - 1 : prev))
				break
			case "Home":
				event.preventDefault()
				if (searchResults.length > 0) setSelectedIndex(0)
				break
			case "End":
				event.preventDefault()
				if (searchResults.length > 0) setSelectedIndex(searchResults.length - 1)
				break
			case "Enter":
				event.preventDefault()
				if (selectedIndex >= 0 && selectedIndex < searchResults.length) {
					commitSelection(searchResults[selectedIndex]!.value)
				}
				break
			case "Escape":
				event.preventDefault()
				event.stopPropagation()
				setIsDropdownVisible(false)
				setSelectedIndex(-1)
				setSearchTerm(displayedProviderLabel)
				break
		}
	}

	useEffect(() => {
		const handleClickOutside = (event: MouseEvent) => {
			if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
				setIsDropdownVisible(false)
				setSelectedIndex(-1)
				setSearchTerm(displayedProviderLabel)
			}
		}
		document.addEventListener("mousedown", handleClickOutside)
		return () => document.removeEventListener("mousedown", handleClickOutside)
	}, [displayedProviderLabel])

	const handleContainerBlur = (event: FocusEvent<HTMLDivElement>) => {
		const nextFocus = event.relatedTarget as Node | null
		if (nextFocus && dropdownRef.current?.contains(nextFocus)) {
			return
		}
		if (isDropdownVisible) {
			setIsDropdownVisible(false)
			setSelectedIndex(-1)
			setSearchTerm(displayedProviderLabel)
		}
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new query invalidates the previously highlighted result.
	useEffect(() => {
		setSelectedIndex(-1)
		if (dropdownListRef.current) {
			dropdownListRef.current.scrollTop = 0
		}
	}, [searchTerm])

	useEffect(() => {
		if (selectedIndex >= 0 && itemRefs.current[selectedIndex]) {
			itemRefs.current[selectedIndex]?.scrollIntoView({
				block: "nearest",
				behavior: "smooth",
			})
		}
	}, [selectedIndex])

	return (
		<div className="flex flex-col gap-2.5">
			<DropdownContainer className="dropdown-container">
				<div className="flex items-center justify-between gap-2 mb-1">
					<div className="flex items-center gap-1.5">
						<label className="text-xs font-medium text-foreground" htmlFor="api-provider">
							API Provider
						</label>
						{isRemoteManaged && (
							<Tooltip>
								<TooltipTrigger asChild>
									<span
										aria-label="Managed by organization remote configuration"
										className="inline-flex items-center text-description">
										<Lock aria-hidden className="size-3" />
									</span>
								</TooltipTrigger>
								<TooltipContent>Provider options are managed by your organization&apos;s remote configuration</TooltipContent>
							</Tooltip>
						)}
					</div>
					{enrichedOptions.length > 0 && (
						<span className="text-[11px] text-description tabular-nums" data-testid="provider-ready-count">
							{readyCount} of {enrichedOptions.length} ready
						</span>
					)}
				</div>

				<div className="relative w-full" onBlur={handleContainerBlur} ref={dropdownRef}>
					<VSCodeTextField
						aria-activedescendant={
							isDropdownVisible && selectedIndex >= 0 ? `${listboxId}-${selectedIndex}` : undefined
						}
						aria-autocomplete="list"
						aria-controls={isDropdownVisible ? listboxId : undefined}
						aria-expanded={isDropdownVisible}
						data-testid="provider-selector-input"
						disabled={Boolean(pendingProvider)}
						id="api-provider"
						onFocus={() => {
							setIsDropdownVisible(true)
							setSearchTerm("")
						}}
						onInput={(e) => {
							setSearchTerm((e.target as HTMLInputElement)?.value || "")
							setIsDropdownVisible(true)
						}}
						onKeyDown={handleKeyDown}
						placeholder="Search provider or auth method (e.g. OAuth, Key, Claude)…"
						role="combobox"
						style={{
							width: "100%",
							zIndex: DROPDOWN_Z_INDEX,
							position: "relative",
							minWidth: 130,
						}}
						value={searchTerm}>
						{searchTerm && searchTerm !== displayedProviderLabel && (
							<button
								aria-label="Clear search"
								className="flex items-center justify-center rounded p-0.5 text-description hover:text-foreground bg-transparent border-0 cursor-pointer"
								onClick={() => {
									setSearchTerm("")
									setIsDropdownVisible(true)
								}}
								slot="end"
								type="button">
								<X aria-hidden className="size-3" />
							</button>
						)}
					</VSCodeTextField>

					{isDropdownVisible && (
						<div
							className="absolute left-0 right-0 top-[calc(100%-2px)] max-h-56 overflow-y-auto rounded-b-md border border-border bg-menu text-menu-foreground shadow-md"
							id={listboxId}
							ref={dropdownListRef}
							role="listbox"
							style={{ zIndex: DROPDOWN_Z_INDEX - 1 }}>
							{searchResults.map((item, index) => {
								const isHighlighted = index === selectedIndex
								const isActive = !unsupportedProvider && activeProvider === item.value
								return (
									<div
										aria-selected={isHighlighted}
										className={`flex items-center justify-between gap-2 px-2.5 py-2 text-xs cursor-pointer transition-colors ${
											isHighlighted
												? "bg-selection text-selection-foreground"
												: "hover:bg-list-hover text-foreground"
										}`}
										data-testid={`provider-option-${item.value}`}
										id={`${listboxId}-${index}`}
										key={item.value}
										onClick={() => commitSelection(item.value)}
										onMouseDown={(e) => e.preventDefault()}
										onMouseEnter={() => setSelectedIndex(index)}
										ref={(el) => {
											itemRefs.current[index] = el
										}}
										role="option">
										<div className="flex items-center gap-1.5 min-w-0">
											<span className="flex size-3.5 shrink-0 items-center justify-center">
												{isActive && <Check aria-hidden className="size-3 text-lumi" />}
											</span>
											<span className="truncate font-medium">{item.label}</span>
										</div>
										<div className="flex items-center gap-1.5 shrink-0 text-[10px]">
											<span className="rounded border border-border-panel/80 bg-background/50 px-1.5 py-0.5 opacity-85">
												{item.authMethod}
											</span>
											<span className="inline-flex items-center gap-1 opacity-90">
												<ReadinessDot state={item.readiness.state} />
												{item.readiness.label}
											</span>
										</div>
									</div>
								)
							})}
							{searchResults.length === 0 && (
								<div
									aria-disabled="true"
									className="px-3 py-2.5 text-xs text-description"
									role="option">
									No providers found.
								</div>
							)}
						</div>
					)}
				</div>
			</DropdownContainer>

			{/* Visual quick-switch provider cards — Show, Don't Tell */}
			{!isPopup && enrichedOptions.length > 0 && (
				<div
					aria-label="Quick-switch API provider"
					className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
					data-testid="provider-quick-grid"
					role="radiogroup">
					{enrichedOptions.map((item) => {
						const isActive = !unsupportedProvider && activeProvider === item.value
						const isPending = pendingProvider === item.value
						return (
							<button
								aria-checked={isActive}
								className={`flex flex-col gap-1 rounded-md border px-2.5 py-2 text-left transition-colors duration-150 cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border ${
									isActive
										? "border-lumi bg-lumi/12 text-foreground"
										: "border-border-panel bg-input-background/25 text-foreground hover:bg-list-hover"
								} ${Boolean(pendingProvider) ? "opacity-70" : ""}`}
								data-testid={`provider-card-${item.value}`}
								disabled={Boolean(pendingProvider)}
								key={item.value}
								onClick={() => {
									if (!isActive) commitSelection(item.value)
								}}
								role="radio"
								title={item.label}
								type="button">
								<div className="flex items-center justify-between gap-1 w-full">
									<span className="text-xs font-medium truncate">{item.shortLabel}</span>
									{isPending ? (
										<RefreshCw aria-hidden className="size-3 shrink-0 animate-spin text-lumi" />
									) : isActive ? (
										<Check aria-hidden className="size-3 shrink-0 text-lumi" />
									) : (
										<ReadinessDot state={item.readiness.state} />
									)}
								</div>
								<div className="flex items-center justify-between gap-1 text-[10px] text-description w-full">
									<span className="truncate">{item.authMethod}</span>
									<span
										className={`shrink-0 font-medium ${
											item.readiness.state === "ready"
												? "text-success"
												: item.readiness.state === "connecting"
													? "text-warning"
													: "text-description"
										}`}>
										{item.readiness.label}
									</span>
								</div>
							</button>
						)
					})}
				</div>
			)}

			{enrichedOptions.length === 0 && isRemoteManaged && (
				<div
					className="rounded-md border border-warning/45 bg-warning/10 px-3 py-2 text-xs text-foreground"
					role="alert">
					Your organization&apos;s remote configuration does not permit any providers supported in this version. Contact
					your administrator.
				</div>
			)}
		</div>
	)
}
