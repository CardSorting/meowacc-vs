/** [LAYER: UI] */
import type { UsageTransaction as DietCodeAccountUsageTransaction, PaymentTransaction } from "@shared/DietCodeAccount"
import { isDietCodeInternalTester } from "@shared/internal/account"
import type { UserOrganization } from "@shared/proto/dietcode/account"
import { EmptyRequest } from "@shared/proto/dietcode/common"
import { VSCodeButton, VSCodeDivider, VSCodeDropdown, VSCodeOption, VSCodeTag } from "@vscode/webview-ui-toolkit/react"
import deepEqual from "fast-deep-equal"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useInterval } from "react-use"
import { safeParseRuntimeJson } from "@/components/sovereign/types"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { type DietCodeUser, handleSignOut } from "@/context/DietCodeAuthContext"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { AccountServiceClient, RuntimeServiceClient } from "@/services/grpc-client"
import ViewHeader from "../common/ViewHeader"
import VSCodeButtonLink from "../common/VSCodeButtonLink"
import { updateSetting } from "../settings/utils/settingsHandlers"
import { AccountWelcomeView } from "./AccountWelcomeView"
import { CreditBalance } from "./CreditBalance"
import CreditsHistoryTable from "./CreditsHistoryTable"
import { convertProtoUsageTransactions, getDietCodeUris, getMainRole } from "./helpers"
import { RemoteConfigToggle } from "./RemoteConfigToggle"

type AccountViewProps = {
	dietcodeUser: DietCodeUser | null
	organizations: UserOrganization[] | null
	activeOrganization: UserOrganization | null
	onDone: () => void
}

type DietCodeAccountViewProps = {
	dietcodeUser: DietCodeUser
	userOrganizations: UserOrganization[] | null
	activeOrganization: UserOrganization | null
	dietcodeEnv: "Production" | "Staging" | "Local"
}

type CachedData = {
	balance: number | null
	usageData: DietCodeAccountUsageTransaction[]
	paymentsData: PaymentTransaction[]
	lastFetchTime: number
}

const DietCodeEnvOptions = ["Production", "Staging", "Local"] as const

const AccountView = ({ onDone, dietcodeUser, organizations, activeOrganization }: AccountViewProps) => {
	const { environment } = useExtensionState()

	return (
		<div className="fixed inset-0 flex flex-col overflow-hidden bg-background">
			<ViewHeader environment={environment} onDone={onDone} showEnvironmentSuffix title="Account" />
			<div className="grow flex flex-col px-5 overflow-y-auto">
				{dietcodeUser?.uid ? (
					<DietCodeAccountView
						activeOrganization={activeOrganization}
						dietcodeEnv={environment === "local" ? "Local" : environment === "staging" ? "Staging" : "Production"}
						dietcodeUser={dietcodeUser}
						key={dietcodeUser.uid}
						userOrganizations={organizations}
					/>
				) : (
					<AccountWelcomeView />
				)}
			</div>
		</div>
	)
}

export const DietCodeAccountView = ({
	dietcodeUser,
	userOrganizations,
	activeOrganization,
	dietcodeEnv,
}: DietCodeAccountViewProps) => {
	const { email, displayName, appBaseUrl, uid } = dietcodeUser
	const { remoteConfigSettings, environment } = useExtensionState()

	// Determine if dropdown should be locked by remote config
	const isLockedByRemoteConfig = Object.keys(remoteConfigSettings || {}).length > 0

	// Source of truth: Dedicated state for dropdown value that persists through failures
	// and represents that user's current selection.
	const [dropdownValue, setDropdownValue] = useState<string>(activeOrganization?.organizationId || uid)
	const [isLoading, setIsLoading] = useState(false)

	// Cache data per organization/user ID to avoid showing empty state when switching
	const dataCache = useRef<Map<string, CachedData>>(new Map())

	// Current displayed data
	const [balance, setBalance] = useState<number | null>(null)
	const [usageData, setUsageData] = useState<DietCodeAccountUsageTransaction[]>([])
	const [paymentsData, setPaymentsData] = useState<PaymentTransaction[]>([])
	const [lastFetchTime, setLastFetchTime] = useState<number>(Date.now())
	const [fetchError, setFetchError] = useState<string | null>(null)
	const [meowSummary, setMeowSummary] = useState<{
		planTier?: string
		seatRole?: string
		seatStatus?: string
		permissionsSummaryLine?: string
		legalConsent?: { termsVersion?: string; privacyVersion?: string; telemetryPolicyVersion?: string }
	} | null>(null)
	type MeowSummaryView = NonNullable<typeof meowSummary>
	const [syncingEntitlement, setSyncingEntitlement] = useState(false)

	// Keep refs to current data so caching before switch never needs to destabilize fetch callbacks
	const latestDataRef = useRef<CachedData>({
		balance: null,
		usageData: [],
		paymentsData: [],
		lastFetchTime: Date.now(),
	})
	latestDataRef.current = { balance, usageData, paymentsData, lastFetchTime }

	// Load cached data for current dropdown value
	const loadCachedData = useCallback((id: string) => {
		const cached = dataCache.current.get(id)
		if (cached) {
			setBalance(cached.balance)
			setUsageData(cached.usageData)
			setPaymentsData(cached.paymentsData)
			setLastFetchTime(cached.lastFetchTime)
			return true
		}
		return false
	}, [])

	// Cache snapshot without creating render-loop dependencies
	const cacheCurrentData = useCallback((id: string, snapshot?: CachedData) => {
		dataCache.current.set(id, snapshot ?? { ...latestDataRef.current })
	}, [])

	// Track the active organization ID to detect changes
	const [lastActiveOrgId, setLastActiveOrgId] = useState<string | undefined>(activeOrganization?.organizationId)
	const debounceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
	const manualFetchInProgressRef = useRef<boolean>(false)
	const initialFetchCompleteRef = useRef<boolean>(false)
	const isMountedRef = useRef<boolean>(true)
	const fetchSeqRef = useRef<number>(0)

	useEffect(() => {
		isMountedRef.current = true
		let rtClient:
			| {
					getMeowAccSummary?: (req: unknown) => Promise<{ ok?: boolean; json?: string }>
					subscribeToRuntimeEvents?: (
						req: unknown,
						callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
					) => () => void
			  }
			| undefined
		try {
			rtClient = RuntimeServiceClient as unknown as typeof rtClient
		} catch {
			rtClient = undefined
		}
		if (typeof rtClient?.getMeowAccSummary === "function") {
			void rtClient
				.getMeowAccSummary({ value: false })
				.then((res) => {
					if (!isMountedRef.current) return
					const parsed = safeParseRuntimeJson<typeof meowSummary>(res, null)
					if (parsed) setMeowSummary(parsed)
				})
				.catch(() => undefined)
		}
		const unsub =
			typeof rtClient?.subscribeToRuntimeEvents === "function"
				? rtClient.subscribeToRuntimeEvents(EmptyRequest.create(), {
						onResponse: (ev) => {
							if (!isMountedRef.current || ev.eventType !== "meowacc.changed") return
							try {
								setMeowSummary(JSON.parse(ev.payloadJson) as typeof meowSummary)
							} catch {
								// ignore
							}
						},
						onError: () => {},
					})
				: undefined
		return () => {
			isMountedRef.current = false
			fetchSeqRef.current += 1
			unsub?.()
			if (debounceTimeoutRef.current) {
				clearTimeout(debounceTimeoutRef.current)
				debounceTimeoutRef.current = null
			}
		}
	}, [])

	const isDietCodeTester = useMemo(() => (email ? isDietCodeInternalTester(email) : false), [email])

	const fetchCreditBalance = useCallback(
		async (id: string, skipCache = false) => {
			const seq = ++fetchSeqRef.current
			try {
				if (!skipCache) {
					loadCachedData(id)
				}

				setIsLoading(true)
				setFetchError(null)

				let nextBalance: number | null = null
				let nextUsage: DietCodeAccountUsageTransaction[] = []
				let nextPayments: PaymentTransaction[] = []

				if (id === uid) {
					const response = await AccountServiceClient.getUserCredits(EmptyRequest.create())
					nextBalance = response?.balance?.currentBalance ?? null
					nextUsage = convertProtoUsageTransactions(response.usageTransactions)
					nextPayments = response.paymentTransactions
				} else {
					const response = await AccountServiceClient.getOrganizationCredits({
						organizationId: id,
					})
					nextBalance = response.balance?.currentBalance ?? null
					nextUsage = convertProtoUsageTransactions(response.usageTransactions)
					nextPayments = []
				}

				if (!isMountedRef.current || seq !== fetchSeqRef.current) {
					return
				}

				const fetchedAt = Date.now()
				setBalance(nextBalance)
				setUsageData((prev) => (deepEqual(nextUsage, prev) ? prev : nextUsage))
				setPaymentsData((prev) => (deepEqual(nextPayments, prev) ? prev : nextPayments))
				setLastFetchTime(fetchedAt)

				// Cache the freshly fetched snapshot (never stale closure state)
				cacheCurrentData(id, {
					balance: nextBalance,
					usageData: nextUsage,
					paymentsData: nextPayments,
					lastFetchTime: fetchedAt,
				})
			} catch (error) {
				console.error("Failed to fetch credit balance:", error)
				if (isMountedRef.current && seq === fetchSeqRef.current) {
					setFetchError("Unable to refresh account credits right now.")
				}
			} finally {
				if (isMountedRef.current && seq === fetchSeqRef.current) {
					setIsLoading(false)
				}
			}
		},
		[uid, loadCachedData, cacheCurrentData],
	)

	const handleOrganizationChange = useCallback(
		async (event: any) => {
			const target = event.target as HTMLSelectElement
			if (!target) {
				return
			}

			const newValue = target.value
			if (newValue !== dropdownValue) {
				if (debounceTimeoutRef.current) {
					clearTimeout(debounceTimeoutRef.current)
					debounceTimeoutRef.current = null
				}

				cacheCurrentData(dropdownValue)
				setDropdownValue(newValue)

				if (!loadCachedData(newValue)) {
					setBalance(null)
					setUsageData([])
					setPaymentsData([])
				}

				manualFetchInProgressRef.current = true
				try {
					await fetchCreditBalance(newValue)
					if (!isMountedRef.current) {
						return
					}
					setLastActiveOrgId(newValue === uid ? undefined : newValue)
					const organizationId = newValue === uid ? undefined : newValue
					await AccountServiceClient.setUserOrganization({ organizationId })
				} catch (error) {
					console.error("Failed to switch organization:", error)
				} finally {
					manualFetchInProgressRef.current = false
				}
			}
		},
		[uid, dropdownValue, loadCachedData, fetchCreditBalance, cacheCurrentData],
	)

	// Fetch balance every 60 seconds
	useInterval(() => {
		fetchCreditBalance(dropdownValue)
	}, 60000)

	const dietcodeUrl = appBaseUrl || "https://app.dietcode.bot"

	// Fetch balance once on mount (stable dependencies prevent infinite fetch loops)
	const initialDropdownIdRef = useRef(dropdownValue)
	useEffect(() => {
		let cancelled = false
		async function initialFetch() {
			await fetchCreditBalance(initialDropdownIdRef.current)
			if (!cancelled) {
				initialFetchCompleteRef.current = true
			}
		}
		initialFetch()
		return () => {
			cancelled = true
		}
	}, [fetchCreditBalance])

	useEffect(() => {
		// Handle organization changes with 500ms debounce
		const currentActiveOrgId = activeOrganization?.organizationId
		const hasActiveOrgChanged = currentActiveOrgId !== lastActiveOrgId

		// Only handle external organization changes (not dropdown changes)
		// Dropdown changes are handled by handleOrganizationChange
		const isExternalOrgChange = hasActiveOrgChanged && !manualFetchInProgressRef.current

		if (isExternalOrgChange) {
			// Clear any existing timeout
			if (debounceTimeoutRef.current) {
				clearTimeout(debounceTimeoutRef.current)
			}

			// Update dropdown to match the new active organization
			const newDropdownValue = currentActiveOrgId || uid
			if (newDropdownValue !== dropdownValue) {
				// Cache current data before switching
				cacheCurrentData(dropdownValue)
				setDropdownValue(newDropdownValue)

				// Load cached data for new selection immediately, or clear if no cache
				// Only clear data if initial fetch has completed to avoid clearing on mount
				if (!loadCachedData(newDropdownValue) && initialFetchCompleteRef.current) {
					// No cached data - clear to avoid showing wrong data
					setBalance(null)
					setUsageData([])
					setPaymentsData([])
				}
			}

			// Only set timeout if initial fetch is complete
			if (initialFetchCompleteRef.current) {
				// Set new timeout to fetch after 500ms
				debounceTimeoutRef.current = setTimeout(() => {
					fetchCreditBalance(newDropdownValue)
					setLastActiveOrgId(currentActiveOrgId)
				}, 500)
			} else {
				// Just update the active org ID
				setLastActiveOrgId(currentActiveOrgId)
			}
		}

		// Cleanup timeout on unmount
		return () => {
			if (debounceTimeoutRef.current) {
				clearTimeout(debounceTimeoutRef.current)
			}
		}
	}, [
		activeOrganization?.organizationId,
		lastActiveOrgId,
		uid,
		dropdownValue,
		loadCachedData,
		fetchCreditBalance,
		cacheCurrentData,
	])

	return (
		<div className="h-full flex flex-col">
			<div className="flex flex-col h-full">
				<div className="flex flex-col w-full gap-1 mb-6">
					<div className="flex items-center flex-wrap gap-y-4">
						{/* {user.photoUrl ? (
								<img src={user.photoUrl} alt="Profile" className="size-16 rounded-full mr-4" />
							) : ( */}
						<div className="size-16 rounded-full bg-button-background flex items-center justify-center text-2xl text-button-foreground mr-4">
							{displayName?.[0] || email?.[0] || "?"}
						</div>
						{/* )} */}

						<div className="flex flex-col">
							{displayName && <h2 className="text-foreground m-0 text-lg font-medium">{displayName}</h2>}

							{email && <div className="text-sm text-description">{email}</div>}

							<div className="flex gap-2 items-center mt-1">
								<Tooltip>
									<TooltipTrigger>
										<VSCodeDropdown
											className="w-full"
											currentValue={dropdownValue}
											disabled={isLoading || isLockedByRemoteConfig}
											onChange={handleOrganizationChange}>
											<VSCodeOption key="personal" value={uid}>
												Personal
											</VSCodeOption>
											{userOrganizations?.map((org: UserOrganization) => (
												<VSCodeOption key={org.organizationId} value={org.organizationId}>
													{org.name}
												</VSCodeOption>
											))}
										</VSCodeDropdown>
									</TooltipTrigger>
									<TooltipContent hidden={!isLockedByRemoteConfig}>
										This cannot be changed while your organization has remote configuration enabled.
									</TooltipContent>
								</Tooltip>
								{activeOrganization && (
									<VSCodeTag className="text-xs p-2" title="Role">
										{getMainRole(activeOrganization.roles)}
									</VSCodeTag>
								)}
							</div>
						</div>
					</div>
					<div className="w-full flex gap-2 flex-col min-[225px]:flex-row">
						<RemoteConfigToggle activeOrganization={activeOrganization} />
					</div>
					{meowSummary && (
						<div className="mt-2 rounded border border-border/30 bg-accent/10 p-2 text-xs flex flex-col gap-1" data-testid="account-meowacc-summary">
							<div className="flex items-center justify-between gap-2">
								<span className="font-medium">
									Tier: {(meowSummary.planTier ?? "solo").toUpperCase()} · Seat: {meowSummary.seatStatus ?? "active"}
								</span>
								<VSCodeButton
									appearance="secondary"
									disabled={syncingEntitlement}
									onClick={async () => {
										setSyncingEntitlement(true)
										try {
											const res = await RuntimeServiceClient.syncMeowAccEntitlement(EmptyRequest.create())
											if (isMountedRef.current) {
												const parsed = safeParseRuntimeJson<MeowSummaryView | null>(res, null)
												if (parsed) setMeowSummary(parsed)
											}
										} finally {
											if (isMountedRef.current) setSyncingEntitlement(false)
										}
									}}>
									{syncingEntitlement ? "Syncing…" : "Sync Entitlement"}
								</VSCodeButton>
							</div>
							{meowSummary.permissionsSummaryLine && (
								<div className="text-[11px] text-muted-foreground">{meowSummary.permissionsSummaryLine}</div>
							)}
							{meowSummary.legalConsent?.termsVersion && (
								<div className="text-[10px] text-muted-foreground">
									Consent: Terms {meowSummary.legalConsent.termsVersion} · Privacy{" "}
									{meowSummary.legalConsent.privacyVersion ?? meowSummary.legalConsent.termsVersion}
								</div>
							)}
						</div>
					)}
				</div>

				<div className="w-full flex gap-2 flex-col min-[225px]:flex-row">
					<div className="w-full min-[225px]:w-1/2">
						<VSCodeButtonLink
							appearance="primary"
							className="w-full"
							href={getDietCodeUris(dietcodeUrl, "dashboard").href}>
							Dashboard
						</VSCodeButtonLink>
					</div>
					<VSCodeButton appearance="secondary" className="w-full min-[225px]:w-1/2" onClick={() => handleSignOut()}>
						Log out
					</VSCodeButton>
				</div>

				<VSCodeDivider className="w-full my-6" />

				{fetchError && (
					<div
						className="mb-3 flex items-center justify-between gap-2 rounded-md border border-error/40 bg-error/10 px-3 py-2 text-xs text-error"
						role="alert">
						<span>{fetchError}</span>
						<VSCodeButton appearance="secondary" onClick={() => fetchCreditBalance(dropdownValue, true)}>
							Retry
						</VSCodeButton>
					</div>
				)}

				<CreditBalance
					balance={balance}
					creditUrl={getDietCodeUris(dietcodeUrl, "credits", dropdownValue === uid ? "account" : "organization")}
					fetchCreditBalance={() => fetchCreditBalance(dropdownValue)}
					isLoading={isLoading}
					lastFetchTime={lastFetchTime}
				/>

				<VSCodeDivider className="mt-6 mb-3 w-full" />

				<div className="grow flex flex-col min-h-0 pb-[0px]">
					<CreditsHistoryTable
						isLoading={isLoading}
						paymentsData={paymentsData}
						showPayments={dropdownValue === uid}
						usageData={usageData}
					/>
				</div>

				{/* Hide environment switching UI when in self-hosted mode */}
				{isDietCodeTester && environment !== "selfHosted" && (
					<div className="w-full gap-1 items-end">
						<VSCodeDivider className="w-full my-3" />
						<div className="text-sm font-semibold">LUMI Environment</div>
						<VSCodeDropdown
							className="w-full mt-1"
							currentValue={dietcodeEnv}
							onChange={async (e) => {
								const target = e.target as HTMLSelectElement
								if (target?.value) {
									const value = target.value as "Local" | "Staging" | "Production"
									updateSetting("dietcodeEnv", value.toLowerCase())
								}
							}}>
							{DietCodeEnvOptions.map((env) => (
								<VSCodeOption key={env} value={env}>
									{env}
								</VSCodeOption>
							))}
						</VSCodeDropdown>
					</div>
				)}
			</div>
		</div>
	)
}

export default memo(AccountView)
