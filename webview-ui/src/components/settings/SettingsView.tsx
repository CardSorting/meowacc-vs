/** [LAYER: UI] */
import type { ExtensionMessage } from "@shared/ExtensionMessage"
import { KeyValuePair } from "@shared/proto/dietcode/common"
import { ResetStateRequest } from "@shared/proto/dietcode/state"
import {
	CheckCheck,
	FlaskConical,
	Info,
	type LucideIcon,
	Search,
	SlidersHorizontal,
	SquareMousePointer,
	SquareTerminal,
	X,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useEvent } from "react-use"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { cn } from "@/lib/utils"
import { StateServiceClient } from "@/services/grpc-client"
import { Tab, TabContent, TabList, TabTrigger } from "../common/Tab"
import ViewHeader from "../common/ViewHeader"
import SectionHeader from "./SectionHeader"
import AboutSection from "./sections/AboutSection"
import ApiConfigurationSection from "./sections/ApiConfigurationSection"
import BrowserSettingsSection from "./sections/BrowserSettingsSection"
import DebugSection from "./sections/DebugSection"
import FeatureSettingsSection from "./sections/FeatureSettingsSection"
import TerminalSettingsSection from "./sections/TerminalSettingsSection"

const IS_DEV = process.env.IS_DEV

// Tab definitions
type SettingsTabID = "api-config" | "features" | "browser" | "terminal" | "about" | "debug"
interface SettingsTab {
	id: SettingsTabID
	name: string
	tooltipText: string
	headerText: string
	icon: LucideIcon
	hidden?: () => boolean
}

export const SETTINGS_TABS: SettingsTab[] = [
	{
		id: "api-config",
		name: "Models",
		tooltipText: "Choose models and API keys",
		headerText: "Models & keys",
		icon: SlidersHorizontal,
	},
	{
		id: "features",
		name: "Preferences",
		tooltipText: "How LUMI behaves",
		headerText: "Preferences",
		icon: CheckCheck,
	},
	{
		id: "browser",
		name: "Browser",
		tooltipText: "Browser Settings",
		headerText: "Browser Settings",
		icon: SquareMousePointer,
	},
	{
		id: "terminal",
		name: "Terminal",
		tooltipText: "Terminal Settings",
		headerText: "Terminal Settings",
		icon: SquareTerminal,
	},
	{
		id: "about",
		name: "About",
		tooltipText: "About MEOWACC & Native Upgrade",
		headerText: "About MEOWACC",
		icon: Info,
	},
	// Only show in dev mode
	{
		id: "debug",
		name: "Debug",
		tooltipText: "Debug Tools",
		headerText: "Debug",
		icon: FlaskConical,
		hidden: () => !IS_DEV,
	},
]

interface QuickJumpEntry {
	id: string
	label: string
	tabId: SettingsTabID
	tabName: string
	elementId?: string
	keywords: string
}

const SETTINGS_QUICK_JUMP_INDEX: QuickJumpEntry[] = [
	{
		id: "models-provider",
		label: "API Provider & Models",
		tabId: "api-config",
		tabName: "Models",
		keywords: "openrouter codex grok xai oauth claude cloudflare api key model plan act separate",
	},
	{
		id: "execution",
		label: "Autonomous execution, tool calls & planning",
		tabId: "features",
		tabName: "Preferences",
		elementId: "agent-features",
		keywords: "yolo auto approve autonomous direct tool parallel strict plan read-only compact condense",
	},
	{
		id: "swarm-legion",
		label: "Agent Swarm & Legion orchestration",
		tabId: "features",
		tabName: "Preferences",
		elementId: "agent-swarm-features",
		keywords: "swarm legion specialist delegation critical completion review defer boundary",
	},
	{
		id: "editor-features",
		label: "Checkpoints, Background Edit & Worktrees",
		tabId: "features",
		tabName: "Preferences",
		elementId: "optional-features",
		keywords: "checkpoints rollback background edit web browse worktrees git",
	},
	{
		id: "reviews",
		label: "Double-check & completion audits",
		tabId: "features",
		tabName: "Preferences",
		elementId: "experimental-features",
		keywords: "double check completion audit gate critical advisory score threshold",
	},
	{
		id: "language-display",
		label: "Preferred Language & Tool reply style",
		tabId: "features",
		tabName: "Preferences",
		elementId: "advanced-features",
		keywords: "preferred language locale english spanish french chinese japanese mcp display plain rich markdown",
	},
	{
		id: "browser-settings",
		label: "Browser, Chrome path & viewport",
		tabId: "browser",
		tabName: "Browser",
		keywords: "browser chrome viewport headless remote debugging port 9222 custom args",
	},
	{
		id: "terminal-settings",
		label: "Terminal profile, timeout & output limit",
		tabId: "terminal",
		tabName: "Terminal",
		elementId: "terminal-settings-section",
		keywords: "terminal shell integration timeout profile reuse output line limit zsh bash powershell",
	},
	{
		id: "about-lumi",
		label: "About MEOWACC, Native Mac upgrade & pricing",
		tabId: "about",
		tabName: "About",
		keywords: "about version meowacc native macos upgrade pricing studio enterprise releases providers creditwatch links",
	},
]

type SettingsViewProps = {
	onDone: () => void
	targetSection?: string
}

const renderSectionHeader = (tabId: string) => {
	const tab = SETTINGS_TABS.find((t) => t.id === tabId)
	if (!tab) {
		return null
	}

	return (
		<SectionHeader>
			<div className="flex items-center gap-2">
				<tab.icon className="w-4" />
				<div>{tab.headerText}</div>
			</div>
		</SectionHeader>
	)
}

const SettingsView = ({ onDone, targetSection }: SettingsViewProps) => {
	const TAB_CONTENT_MAP: Record<SettingsTabID, React.FC<any>> = useMemo(
		() => ({
			"api-config": ApiConfigurationSection,
			features: FeatureSettingsSection,
			browser: BrowserSettingsSection,
			terminal: TerminalSettingsSection,
			about: AboutSection,
			debug: DebugSection,
		}),
		[],
	)

	const { version, environment } = useExtensionState()

	const SECTION_ELEMENT_TO_TAB_MAP: Record<string, SettingsTabID> = useMemo(
		() => ({
			general: "features",
			"agent-features": "features",
			"agent-swarm-features": "features",
			"optional-features": "features",
			"experimental-features": "features",
			"advanced-features": "features",
			"terminal-settings-section": "terminal",
		}),
		[],
	)

	const resolveTabForTarget = useCallback(
		(target?: string): string => {
			if (!target) {
				return SETTINGS_TABS[0].id
			}
			if (SETTINGS_TABS.some((tab) => tab.id === target)) {
				return target
			}
			return SECTION_ELEMENT_TO_TAB_MAP[target] || SETTINGS_TABS[0].id
		},
		[SECTION_ELEMENT_TO_TAB_MAP],
	)

	const [activeTab, setActiveTab] = useState<string>(() => resolveTabForTarget(targetSection))
	const [quickSearch, setQuickSearch] = useState("")
	const [quickSearchOpen, setQuickSearchOpen] = useState(false)
	const [quickSearchIndex, setQuickSearchIndex] = useState(0)
	const quickSearchInputRef = useRef<HTMLInputElement>(null)
	const quickSearchContainerRef = useRef<HTMLDivElement>(null)
	const pendingTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

	const scheduleTimer = useCallback((fn: () => void, delayMs: number) => {
		const id = setTimeout(() => {
			pendingTimersRef.current.delete(id)
			fn()
		}, delayMs)
		pendingTimersRef.current.add(id)
	}, [])

	useEffect(() => {
		const timers = pendingTimersRef.current
		return () => {
			for (const id of timers) {
				clearTimeout(id)
			}
			timers.clear()
		}
	}, [])

	// Cmd/Ctrl + K focuses unified settings search
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
				event.preventDefault()
				quickSearchInputRef.current?.focus()
				quickSearchInputRef.current?.select()
				setQuickSearchOpen(true)
			}
		}
		window.addEventListener("keydown", handleKeyDown)
		return () => window.removeEventListener("keydown", handleKeyDown)
	}, [])

	// Dismiss quick-jump listbox on outside click
	useEffect(() => {
		if (!quickSearchOpen) {
			return
		}
		const handlePointerDown = (event: MouseEvent) => {
			if (quickSearchContainerRef.current && !quickSearchContainerRef.current.contains(event.target as Node)) {
				setQuickSearchOpen(false)
			}
		}
		document.addEventListener("mousedown", handlePointerDown)
		return () => document.removeEventListener("mousedown", handlePointerDown)
	}, [quickSearchOpen])

	const scrollAndHighlightElement = useCallback(
		(elementId: string) => {
			requestAnimationFrame(() => {
				const element = document.getElementById(elementId)
				if (!element) {
					return
				}

				if (typeof element.scrollIntoView === "function") {
					element.scrollIntoView({ behavior: "smooth" })
				}
				element.style.transition = "background-color 0.5s ease"
				element.style.backgroundColor = "var(--vscode-textPreformat-background)"

				scheduleTimer(() => {
					element.style.backgroundColor = "transparent"
				}, 1200)
			})
		},
		[scheduleTimer],
	)

	const quickSearchMatches = useMemo(() => {
		const q = quickSearch.trim().toLowerCase()
		if (!q) {
			return []
		}
		return SETTINGS_QUICK_JUMP_INDEX.filter(
			(entry) =>
				entry.label.toLowerCase().includes(q) ||
				entry.tabName.toLowerCase().includes(q) ||
				entry.keywords.includes(q),
		)
	}, [quickSearch])

	useEffect(() => {
		setQuickSearchIndex(0)
	}, [quickSearch])

	const handleQuickJump = useCallback(
		(entry: QuickJumpEntry) => {
			setActiveTab(entry.tabId)
			setQuickSearch("")
			setQuickSearchOpen(false)
			if (entry.elementId) {
				scheduleTimer(() => scrollAndHighlightElement(entry.elementId!), 30)
			}
		},
		[scheduleTimer, scrollAndHighlightElement],
	)

	const handleQuickSearchKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLInputElement>) => {
			if (event.key === "ArrowDown" && quickSearchMatches.length > 0) {
				event.preventDefault()
				setQuickSearchOpen(true)
				setQuickSearchIndex((prev) => (prev + 1) % quickSearchMatches.length)
			} else if (event.key === "ArrowUp" && quickSearchMatches.length > 0) {
				event.preventDefault()
				setQuickSearchOpen(true)
				setQuickSearchIndex((prev) => (prev - 1 + quickSearchMatches.length) % quickSearchMatches.length)
			} else if (event.key === "Enter" && quickSearchMatches.length > 0) {
				event.preventDefault()
				handleQuickJump(quickSearchMatches[quickSearchIndex] ?? quickSearchMatches[0])
			} else if (event.key === "Escape" && (quickSearch || quickSearchOpen)) {
				event.preventDefault()
				event.stopPropagation()
				setQuickSearch("")
				setQuickSearchOpen(false)
			}
		},
		[handleQuickJump, quickSearch, quickSearchIndex, quickSearchMatches, quickSearchOpen],
	)

	const handleMessage = useCallback(
		(event: MessageEvent) => {
			const message: ExtensionMessage | undefined = event.data
			if (!message || typeof message !== "object" || message.type !== "grpc_response") {
				return
			}

			const grpcMessage = message.grpc_response?.message as KeyValuePair | undefined
			if (grpcMessage?.key !== "scrollToSettings") {
				return
			}

			const tabId = grpcMessage.value
			if (!tabId) {
				return
			}

			if (SETTINGS_TABS.some((tab) => tab.id === tabId)) {
				setActiveTab(tabId)
				return
			}

			const mappedTab = SECTION_ELEMENT_TO_TAB_MAP[tabId]
			if (mappedTab) {
				setActiveTab(mappedTab)
			}

			scheduleTimer(() => {
				scrollAndHighlightElement(tabId)
			}, 30)
		},
		[SECTION_ELEMENT_TO_TAB_MAP, scheduleTimer, scrollAndHighlightElement],
	)

	useEvent("message", handleMessage)

	const handleResetState = useCallback(async (resetGlobalState?: boolean) => {
		try {
			await StateServiceClient.resetState(ResetStateRequest.create({ global: resetGlobalState }))
		} catch (error) {
			console.error("Failed to reset state:", error)
		}
	}, [])

	useEffect(() => {
		if (!targetSection) {
			return
		}
		setActiveTab(resolveTabForTarget(targetSection))
		if (!SETTINGS_TABS.some((tab) => tab.id === targetSection)) {
			scheduleTimer(() => {
				scrollAndHighlightElement(targetSection)
			}, 30)
		}
	}, [targetSection, resolveTabForTarget, scheduleTimer, scrollAndHighlightElement])

	const renderTabItem = useCallback(
		(tab: (typeof SETTINGS_TABS)[0]) => {
			return (
				<TabTrigger
					aria-controls="settings-tabpanel"
					className="flex justify-baseline"
					data-testid={`tab-${tab.id}`}
					id={`settings-tab-${tab.id}`}
					key={tab.id}
					value={tab.id}>
					<Tooltip key={tab.id}>
						<TooltipTrigger asChild>
							<div
								className={cn(
									"whitespace-nowrap overflow-hidden h-12 sm:py-3 box-border flex items-center border-l-2 border-transparent text-foreground opacity-70 bg-transparent hover:bg-list-hover p-4 cursor-pointer gap-2",
									{
										"opacity-100 border-l-2 border-l-foreground border-t-0 border-r-0 border-b-0 bg-selection":
											activeTab === tab.id,
									},
								)}>
								<tab.icon className="w-4 h-4" />
								<span className="hidden sm:block">{tab.name}</span>
							</div>
						</TooltipTrigger>
						<TooltipContent side="right">{tab.tooltipText}</TooltipContent>
					</Tooltip>
				</TabTrigger>
			)
		},
		[activeTab],
	)

	const ActiveContent = useMemo(() => {
		const Component = TAB_CONTENT_MAP[activeTab as keyof typeof TAB_CONTENT_MAP]
		if (!Component) {
			return null
		}

		const props: any = { renderSectionHeader }
		if (activeTab === "debug") {
			props.onResetState = handleResetState
		} else if (activeTab === "about") {
			props.version = version
		}

		return <Component {...props} />
	}, [activeTab, handleResetState, version, TAB_CONTENT_MAP])

	return (
		<Tab>
			<ViewHeader
				actions={
					<div className="relative w-44 sm:w-56" ref={quickSearchContainerRef}>
						<Search
							aria-hidden
							className="size-3.5 text-muted-foreground absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
						/>
						<input
							aria-autocomplete="list"
							aria-controls="settings-quick-jump-listbox"
							aria-expanded={Boolean(quickSearchOpen && quickSearch.trim())}
							aria-label="Search all settings"
							className="w-full rounded-md border border-border/50 bg-input-background pl-7 pr-6 py-1 text-xs text-foreground placeholder:text-muted-foreground/75 focus:outline-none focus:ring-1 focus:ring-focusBorder"
							data-testid="settings-global-search"
							onChange={(e) => {
								setQuickSearch(e.target.value)
								setQuickSearchOpen(true)
							}}
							onFocus={() => setQuickSearchOpen(true)}
							onKeyDown={handleQuickSearchKeyDown}
							placeholder="Find a setting… (⌘K)"
							ref={quickSearchInputRef}
							role="combobox"
							type="text"
							value={quickSearch}
						/>
						{quickSearch && (
							<button
								aria-label="Clear settings search"
								className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground bg-transparent border-0 p-0.5 cursor-pointer"
								onClick={() => {
									setQuickSearch("")
									setQuickSearchOpen(false)
								}}
								type="button">
								<X className="size-3" />
							</button>
						)}

						{quickSearchOpen && quickSearch.trim() && (
							<div
								aria-label="Matching settings"
								className="absolute right-0 top-full mt-1 w-64 max-h-60 overflow-y-auto rounded-md border border-border/60 bg-menu-background text-menu-foreground shadow-lg z-50 py-1"
								data-testid="settings-quick-jump-results"
								id="settings-quick-jump-listbox"
								role="listbox">
								{quickSearchMatches.length === 0 ? (
									<div className="px-3 py-2 text-xs text-muted-foreground">No matching settings.</div>
								) : (
									quickSearchMatches.map((entry, idx) => (
										<button
											aria-selected={idx === quickSearchIndex}
											className={cn(
												"w-full text-left px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs bg-transparent border-0 cursor-pointer",
												idx === quickSearchIndex
													? "bg-selection text-selection-foreground"
													: "hover:bg-list-hover text-foreground",
											)}
											key={entry.id}
											onClick={() => handleQuickJump(entry)}
											onMouseEnter={() => setQuickSearchIndex(idx)}
											role="option"
											type="button">
											<span className="truncate">{entry.label}</span>
											<span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-badge-background text-badge-foreground">
												{entry.tabName}
											</span>
										</button>
									))
								)}
							</div>
						)}
					</div>
				}
				environment={environment}
				onDone={onDone}
				title="Settings"
			/>

			<div className="flex flex-1 overflow-hidden">
				<TabList
					aria-label="Settings sections"
					className="shrink-0 flex flex-col overflow-y-auto border-r border-sidebar-background"
					onValueChange={setActiveTab}
					orientation="vertical"
					value={activeTab}>
					{SETTINGS_TABS.filter((tab) => !tab.hidden?.()).map(renderTabItem)}
				</TabList>

				<TabContent
					aria-labelledby={`settings-tab-${activeTab}`}
					className="flex-1 overflow-auto"
					id="settings-tabpanel">
					{ActiveContent}
				</TabContent>
			</div>
		</Tab>
	)
}

export default SettingsView
