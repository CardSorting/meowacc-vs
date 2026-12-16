/** [LAYER: UI] */
import type { UserOrganization } from "@shared/proto/dietcode/account"
import { EmptyRequest } from "@shared/proto/dietcode/common"
import deepEqual from "fast-deep-equal"
import type React from "react"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { AccountServiceClient, RuntimeServiceClient } from "@/services/grpc-client"

// Define User type (you may need to adjust this based on your actual User type)
export interface DietCodeUser {
	uid: string
	email?: string
	displayName?: string
	photoUrl?: string
	appBaseUrl?: string
}

export interface DietCodeAuthContextType {
	dietcodeUser: DietCodeUser | null
	organizations: UserOrganization[] | null
	activeOrganization: UserOrganization | null
}

export const DietCodeAuthContext = createContext<DietCodeAuthContextType | undefined>(undefined)

export const DietCodeAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
	const [user, setUser] = useState<DietCodeUser | null>(null)
	const [userOrganizations, setUserOrganizations] = useState<UserOrganization[] | null>(null)

	const getUserOrganizations = useCallback(async () => {
		try {
			const response = await AccountServiceClient.getUserOrganizations(EmptyRequest.create())
			setUserOrganizations((old) => {
				if (!deepEqual(response.organizations, old)) {
					return response.organizations
				}

				return old
			})
		} catch (error) {
			console.error("Failed to fetch user organizations:", error)
		}
	}, [])

	const activeOrganization = useMemo(() => {
		return userOrganizations?.find((org) => org.active) ?? null
	}, [userOrganizations])

	// Fetch organizations whenever the signed-in user changes (never inside a setState updater)
	useEffect(() => {
		if (!user?.uid) {
			setUserOrganizations(null)
			return
		}
		void getUserOrganizations()
	}, [user?.uid, getUserOrganizations])

	// Handle auth status update events
	useEffect(() => {
		const cancelSubscription = AccountServiceClient.subscribeToAuthStatusUpdate(EmptyRequest.create(), {
			onResponse: (response) => {
				setUser((oldUser) => {
					if (!response?.user?.uid) {
						return null
					}
					if (oldUser?.uid !== response.user.uid) {
						return response.user
					}
					return oldUser
				})
			},
			onError: (error: Error) => {
				console.error("Error in auth callback subscription:", error)
			},
			onComplete: () => {},
		})

		// Cleanup function to cancel subscription when component unmounts
		return () => {
			cancelSubscription()
		}
	}, [])

	// Refresh organizations immediately when MEOW/ACC session changes (workspace switch, device-code approval, entitlement sync)
	useEffect(() => {
		let client:
			| {
					subscribeToRuntimeEvents?: (
						req: EmptyRequest,
						callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
					) => () => void
			  }
			| undefined
		try {
			client = RuntimeServiceClient as unknown as typeof client
		} catch {
			client = undefined
		}
		if (typeof client?.subscribeToRuntimeEvents !== "function") {
			return
		}
		return client.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => {
				if (ev.eventType === "meowacc.changed") {
					void getUserOrganizations()
				}
			},
			onError: () => {},
		})
	}, [getUserOrganizations])

	const contextValue = useMemo(
		() => ({
			dietcodeUser: user,
			organizations: userOrganizations,
			activeOrganization,
		}),
		[user, userOrganizations, activeOrganization],
	)

	return <DietCodeAuthContext.Provider value={contextValue}>{children}</DietCodeAuthContext.Provider>
}

export const useDietCodeAuth = () => {
	const context = useContext(DietCodeAuthContext)
	if (context === undefined) {
		throw new Error("useDietCodeAuth must be used within a DietCodeAuthProvider")
	}
	return context
}

export const useDietCodeSignIn = () => {
	const [isLoading, setIsLoading] = useState(false)

	const handleSignIn = useCallback(() => {
		try {
			setIsLoading(true)

			AccountServiceClient.accountLoginClicked(EmptyRequest.create())
				.catch((err) => console.error("Failed to get login URL:", err))
				.finally(() => {
					setIsLoading(false)
				})
		} catch (error) {
			console.error("Error signing in:", error)
		}
	}, [])

	return {
		isLoginLoading: isLoading,
		handleSignIn,
	}
}

export const handleSignOut = async () => {
	try {
		await AccountServiceClient.accountLogoutClicked(EmptyRequest.create()).catch((err) =>
			console.error("Failed to logout:", err),
		)
	} catch (error) {
		console.error("Error signing out:", error)
		throw error
	}
}
