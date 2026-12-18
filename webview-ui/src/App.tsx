/** [LAYER: UI] */
import { EmptyRequest } from "@shared/proto/dietcode/common"
import { RotateCcw } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import AccountView from "./components/account/AccountView"
import ChatView from "./components/chat/ChatView"
import ViewErrorBoundary from "./components/common/ViewErrorBoundary"
import McpView from "./components/mcp/configuration/McpConfigurationView"
import { SovereignOnboardingView } from "./components/onboarding/SovereignOnboardingView"
import SettingsView from "./components/settings/SettingsView"
import { Button } from "./components/ui/button"
import WorktreesView from "./components/worktrees/WorktreesView"
import { useDietCodeAuth } from "./context/DietCodeAuthContext"
import { useExtensionState } from "./context/ExtensionStateContext"
import { useAppKeyboardShortcuts } from "./hooks/useAppKeyboardShortcuts"
import { Providers } from "./Providers"
import { RuntimeServiceClient, UiServiceClient } from "./services/grpc-client"

const LOADING_INDICATOR_DELAY_MS = 300
const HYDRATION_STALL_TIMEOUT_MS = 6000

const HydrationGuard = () => {
	const [phase, setPhase] = useState<"silent" | "loading" | "stalled">("silent")
	const [isRetrying, setIsRetrying] = useState(false)
	const isMountedRef = useRef(true)

	useEffect(() => {
		isMountedRef.current = true
		const loadingTimer = setTimeout(() => setPhase("loading"), LOADING_INDICATOR_DELAY_MS)
		const stallTimer = setTimeout(() => setPhase("stalled"), HYDRATION_STALL_TIMEOUT_MS)
		return () => {
			isMountedRef.current = false
			clearTimeout(loadingTimer)
			clearTimeout(stallTimer)
		}
	}, [])

	const handleRetry = useCallback(() => {
		setIsRetrying(true)
		UiServiceClient.initializeWebview(EmptyRequest.create({}))
			.catch((error) => console.error("Failed to re-initialize webview:", error))
			.finally(() => {
				if (isMountedRef.current) {
					setIsRetrying(false)
				}
			})
	}, [])

	if (phase === "silent") {
		return null
	}

	return (
		<div
			aria-live="polite"
			className="flex h-screen w-full flex-col items-center justify-center gap-3 p-6 text-center bg-background text-foreground"
			data-testid="hydration-guard"
			role="status">
			<p className="m-0 text-xs text-muted-foreground">
				{phase === "stalled" ? "Taking longer than expected to connect to LUMI." : "Connecting to LUMI…"}
			</p>
			{phase === "stalled" && (
				<Button disabled={isRetrying} onClick={handleRetry} size="sm" variant="secondary">
					<RotateCcw aria-hidden className="size-3.5" />
					{isRetrying ? "Retrying…" : "Retry connection"}
				</Button>
			)}
		</div>
	)
}

const AppContent = () => {
	const {
		didHydrateState,
		isNewUser,
		welcomeViewCompleted,
		showMcp,
		mcpTab,
		showSettings,
		settingsTargetSection,
		showAccount,
		showWorktrees,
		showHistory,
		closeMcpView,
		navigateToHistory,
		navigateToSettings,
		navigateToChat,
		hideSettings,
		hideHistory,
		hideAccount,
		hideWorktrees,
	} = useExtensionState()

	const { dietcodeUser, organizations, activeOrganization } = useDietCodeAuth()
	const [showOnboarding, setShowOnboarding] = useState(false)
	const [onboardingDismissed, setOnboardingDismissed] = useState(false)

	const openOnboarding = useCallback(() => {
		hideSettings()
		closeMcpView()
		hideAccount()
		hideWorktrees()
		setOnboardingDismissed(false)
		setShowOnboarding(true)
	}, [closeMcpView, hideAccount, hideSettings, hideWorktrees])

	const hideOnboarding = useCallback(() => {
		setOnboardingDismissed(true)
		setShowOnboarding(false)
	}, [])

	useEffect(() => {
		if (didHydrateState && isNewUser && !welcomeViewCompleted && !onboardingDismissed) {
			openOnboarding()
		}
	}, [didHydrateState, isNewUser, welcomeViewCompleted, onboardingDismissed, openOnboarding])

	useEffect(() => {
		const onOpenOnboarding = () => {
			openOnboarding()
		}
		window.addEventListener("meowacc:open-onboarding", onOpenOnboarding)

		const client = RuntimeServiceClient as unknown as {
			subscribeToRuntimeEvents?: (
				req: EmptyRequest,
				callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
			) => () => void
		}
		if (typeof client?.subscribeToRuntimeEvents !== "function") {
			return () => {
				window.removeEventListener("meowacc:open-onboarding", onOpenOnboarding)
			}
		}
		const unsub = client.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => {
				if (ev.eventType === "onboarding.open") {
					openOnboarding()
				} else if (ev.eventType === "onboarding.completed") {
					hideOnboarding()
				}
			},
			onError: () => {},
		})
		return () => {
			window.removeEventListener("meowacc:open-onboarding", onOpenOnboarding)
			unsub()
		}
	}, [hideOnboarding, openOnboarding])

	useAppKeyboardShortcuts({
		showOnboarding,
		showSettings,
		showMcp,
		showAccount,
		showWorktrees,
		showHistory,
		hideOnboarding,
		hideSettings,
		closeMcpView,
		hideAccount,
		hideWorktrees,
		hideHistory,
		navigateToSettings,
		navigateToHistory,
	})

	if (!didHydrateState) {
		return <HydrationGuard />
	}

	const isOverlayOpen = showOnboarding || showSettings || showMcp || showAccount || showWorktrees

	return (
		<div className="flex h-screen w-full flex-col">
			{showOnboarding && (
				<ViewErrorBoundary onReturnToChat={hideOnboarding} resetKey="onboarding" viewName="Onboarding">
					<SovereignOnboardingView onComplete={hideOnboarding} />
				</ViewErrorBoundary>
			)}
			{!showOnboarding && showSettings && (
				<ViewErrorBoundary onReturnToChat={hideSettings} resetKey={settingsTargetSection ?? "settings"} viewName="Settings">
					<SettingsView onDone={hideSettings} targetSection={settingsTargetSection} />
				</ViewErrorBoundary>
			)}
			{!showOnboarding && showMcp && (
				<ViewErrorBoundary onReturnToChat={closeMcpView} resetKey={mcpTab ?? "mcp"} viewName="MCP Servers">
					<McpView initialTab={mcpTab} onDone={closeMcpView} />
				</ViewErrorBoundary>
			)}
			{!showOnboarding && showAccount && (
				<ViewErrorBoundary onReturnToChat={hideAccount} resetKey="account" viewName="Account">
					<AccountView
						activeOrganization={activeOrganization}
						dietcodeUser={dietcodeUser}
						onDone={hideAccount}
						organizations={organizations}
					/>
				</ViewErrorBoundary>
			)}
			{!showOnboarding && showWorktrees && (
				<ViewErrorBoundary onReturnToChat={hideWorktrees} resetKey="worktrees" viewName="Worktrees">
					<WorktreesView onDone={hideWorktrees} />
				</ViewErrorBoundary>
			)}
			{/* History is inline inside ChatView — keeps toolbar visible, no extra overlay pane */}
			<ViewErrorBoundary onReturnToChat={navigateToChat} resetKey="chat" viewName="Chat">
				<ChatView isHidden={isOverlayOpen} showHistoryView={navigateToHistory} />
			</ViewErrorBoundary>
		</div>
	)
}

const App = () => {
	return (
		<Providers>
			<AppContent />
		</Providers>
	)
}

export default App
