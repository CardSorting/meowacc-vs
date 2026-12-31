/** [LAYER: UI] */
import "@testing-library/jest-dom"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { ButtonHTMLAttributes, InputHTMLAttributes } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { AccountServiceClient } from "@/services/grpc-client"
import { XaiAuthProvider } from "../providers/XaiAuthProvider"
import { useApiConfigurationHandlers } from "../utils/useApiConfigurationHandlers"

vi.mock("@/context/ExtensionStateContext", () => ({ useExtensionState: vi.fn() }))
vi.mock("../utils/useApiConfigurationHandlers", () => ({ useApiConfigurationHandlers: vi.fn() }))
vi.mock("@/services/grpc-client", () => ({
	AccountServiceClient: {
		getXaiAuthStatus: vi.fn(),
		xaiAuthSignIn: vi.fn(),
		xaiAuthCancelSignIn: vi.fn(),
		xaiAuthSignOut: vi.fn(),
		xaiAuthImportGrokCli: vi.fn(),
		xaiAuthDeviceStart: vi.fn(),
		xaiAuthDevicePoll: vi.fn(),
		xaiAuthCompleteRedirect: vi.fn(),
		refreshXaiAuthModels: vi.fn(),
		getXaiAuthUsage: vi.fn(),
	},
}))
vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeButton: ({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
	VSCodeTextField: ({ children: _children, ...props }: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}))
vi.mock("../common/ModelSelector", () => ({
	ModelSelector: ({ selectedModelId }: { selectedModelId: string }) => <div data-testid="xai-model">{selectedModelId}</div>,
}))
vi.mock("../common/ModelInfoView", () => ({ ModelInfoView: () => null }))
vi.mock("../ReasoningEffortSelector", () => ({ default: () => null }))

describe("XaiAuthProvider (Grok OAuth)", () => {
	const handleModeFieldChange = vi.fn()

	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(useApiConfigurationHandlers).mockReturnValue({ handleModeFieldChange } as unknown as ReturnType<
			typeof useApiConfigurationHandlers
		>)
		vi.mocked(AccountServiceClient.getXaiAuthStatus).mockResolvedValue({ value: JSON.stringify({ accounts: [] }) })
		vi.mocked(AccountServiceClient.getXaiAuthUsage).mockResolvedValue({ value: JSON.stringify({ badge: "SuperGrok · 100%" }) })
	})

	it("renders sign-in, device code, and Grok CLI import actions when disconnected", async () => {
		vi.mocked(useExtensionState).mockReturnValue({
			apiConfiguration: { actModeApiProvider: "xai-auth" },
			xaiAuthIsAuthenticated: false,
			xaiAuthInProgress: false,
		} as unknown as ReturnType<typeof useExtensionState>)

		render(<XaiAuthProvider currentMode="act" showModelOptions />)
		expect(screen.getByText("Sign in with Grok…")).toBeInTheDocument()
		expect(screen.getByText("Device Code")).toBeInTheDocument()
		expect(screen.getByText("Import ~/.grok/auth.json")).toBeInTheDocument()
		expect(screen.getByTestId("xai-model")).toHaveTextContent("grok-4.6")

		vi.mocked(AccountServiceClient.xaiAuthSignIn).mockResolvedValueOnce({
			value: JSON.stringify({ active: { email: "dev@meowacc.com" } }),
		})
		fireEvent.click(screen.getByText("Sign in with Grok…"))
		await waitFor(() => expect(AccountServiceClient.xaiAuthSignIn).toHaveBeenCalledTimes(1))
		await waitFor(() => expect(screen.getByText("dev@meowacc.com")).toBeInTheDocument())
	})

	it("supports RFC 8628 device code flow and sign-out when connected", async () => {
		vi.mocked(useExtensionState).mockReturnValue({
			apiConfiguration: { actModeApiProvider: "xai-auth", actModeApiModelId: "grok-4.7" },
			xaiAuthIsAuthenticated: true,
			xaiAuthInProgress: false,
		} as unknown as ReturnType<typeof useExtensionState>)
		vi.mocked(AccountServiceClient.getXaiAuthStatus).mockResolvedValueOnce({
			value: JSON.stringify({ active: { label: "SuperGrok Pro" } }),
		})
		vi.mocked(AccountServiceClient.xaiAuthSignOut).mockResolvedValueOnce({})

		render(<XaiAuthProvider currentMode="act" showModelOptions />)
		await waitFor(() => expect(screen.getByText("SuperGrok Pro")).toBeInTheDocument())
		expect(screen.getByTestId("xai-model")).toHaveTextContent("grok-4.7")

		fireEvent.click(screen.getByText("Sign out"))
		await waitFor(() => expect(AccountServiceClient.xaiAuthSignOut).toHaveBeenCalledTimes(1))
	})
})
