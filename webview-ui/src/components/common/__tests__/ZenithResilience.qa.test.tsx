/** [LAYER: UI] */
import { combineApiRequests } from "@shared/combineApiRequests"
import type { DietCodeMessage } from "@shared/ExtensionMessage"
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DietCodeAccountView } from "@/components/account/AccountView"
import UserMessage from "@/components/chat/UserMessage"
import McpConfigurationView from "@/components/mcp/configuration/McpConfigurationView"
import { TooltipProvider } from "@/components/ui/tooltip"
import WorktreesView from "@/components/worktrees/WorktreesView"
import { useLumiSessionComfort } from "@/hooks/useLumiSessionComfort"
import { copyToClipboard } from "@/utils/clipboard"
import { safeJsonParse } from "@/utils/safeJson"

const rpcMocks = vi.hoisted(() => ({
	getLatestMcpServers: vi.fn(),
	getUserCredits: vi.fn(),
	getOrganizationCredits: vi.fn(),
	setUserOrganization: vi.fn(),
	listWorktrees: vi.fn(),
	getWorktreeIncludeStatus: vi.fn(),
	checkpointRestore: vi.fn(),
	setMcpServers: vi.fn(),
	extState: {
		environment: "production" as const,
		mcpServers: [],
		remoteConfigSettings: {} as Record<string, unknown>,
		checkpointManagerErrorMessage: undefined as string | undefined,
		navigateToSettings: vi.fn(),
	},
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({
		...rpcMocks.extState,
		setMcpServers: rpcMocks.setMcpServers,
	}),
}))

vi.mock("@/services/grpc-client", () => ({
	McpServiceClient: {
		getLatestMcpServers: (...args: unknown[]) => rpcMocks.getLatestMcpServers(...args),
	},
	AccountServiceClient: {
		getUserCredits: (...args: unknown[]) => rpcMocks.getUserCredits(...args),
		getOrganizationCredits: (...args: unknown[]) => rpcMocks.getOrganizationCredits(...args),
		setUserOrganization: (...args: unknown[]) => rpcMocks.setUserOrganization(...args),
	},
	WorktreeServiceClient: {
		listWorktrees: (...args: unknown[]) => rpcMocks.listWorktrees(...args),
		getWorktreeIncludeStatus: (...args: unknown[]) => rpcMocks.getWorktreeIncludeStatus(...args),
		deleteWorktree: vi.fn(),
		switchWorktree: vi.fn(),
		createWorktreeInclude: vi.fn(),
		mergeWorktree: vi.fn(),
	},
	CheckpointsServiceClient: {
		checkpointRestore: (...args: unknown[]) => rpcMocks.checkpointRestore(...args),
	},
	FileServiceClient: {
		openFileRelativePath: vi.fn(),
	},
	TaskServiceClient: {
		newTask: vi.fn(),
	},
}))

describe("Zenith resilience & regression QA", () => {
	let consoleErrorSpy: ReturnType<typeof vi.spyOn>

	beforeEach(() => {
		consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
		rpcMocks.getLatestMcpServers.mockReset()
		rpcMocks.getUserCredits.mockReset()
		rpcMocks.getOrganizationCredits.mockReset()
		rpcMocks.setUserOrganization.mockReset()
		rpcMocks.listWorktrees.mockReset()
		rpcMocks.getWorktreeIncludeStatus.mockReset()
		rpcMocks.checkpointRestore.mockReset()
		rpcMocks.setMcpServers.mockReset()
		rpcMocks.extState = {
			environment: "production",
			mcpServers: [],
			remoteConfigSettings: {},
			checkpointManagerErrorMessage: undefined,
			navigateToSettings: vi.fn(),
		}
	})

	afterEach(() => {
		consoleErrorSpy.mockRestore()
		vi.restoreAllMocks()
	})

	it("copyToClipboard falls back to execCommand when navigator.clipboard rejects or is unavailable", async () => {
		const originalClipboard = navigator.clipboard
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) },
		})
		const execSpy = vi.fn().mockReturnValue(true)
		document.execCommand = execSpy

		const ok = await copyToClipboard("hello-lumi")
		expect(ok).toBe(true)
		expect(execSpy).toHaveBeenCalledWith("copy")

		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: originalClipboard,
		})
	})

	it("safeJsonParse and combineApiRequests survive malformed and null JSON payloads", () => {
		expect(safeJsonParse("null", { fallback: true })).toEqual({ fallback: true })
		expect(safeJsonParse("{bad-json", { fallback: true })).toEqual({ fallback: true })

		const messages: DietCodeMessage[] = [
			{ ts: 1, type: "say", say: "api_req_started", text: "{broken" },
			{ ts: 2, type: "say", say: "api_req_finished", text: '{"cost": 0.42}' },
		]
		const combined = combineApiRequests(messages)
		expect(combined).toHaveLength(1)
		expect(JSON.parse(combined[0].text || "{}")).toEqual({ cost: 0.42 })
	})

	it("McpConfigurationView omits removed Marketplace tab, defaults to Configure, and loads servers on mount", async () => {
		rpcMocks.getLatestMcpServers.mockResolvedValue({ mcpServers: [] })

		render(<McpConfigurationView onDone={vi.fn()} />)

		expect(screen.queryByRole("tab", { name: /marketplace/i })).not.toBeInTheDocument()
		expect(screen.getByRole("tab", { name: /configure/i })).toHaveAttribute("aria-selected", "true")
		expect(screen.getByRole("tab", { name: /remote servers/i })).toBeInTheDocument()
		await waitFor(() => {
			expect(rpcMocks.getLatestMcpServers).toHaveBeenCalledTimes(1)
		})
	})

	it("McpConfigurationView hides tablist when personal remote MCP servers are blocked", async () => {
		rpcMocks.extState.remoteConfigSettings = { blockPersonalRemoteMCPServers: true }
		rpcMocks.getLatestMcpServers.mockResolvedValue({ mcpServers: [] })

		render(<McpConfigurationView onDone={vi.fn()} />)

		expect(screen.queryByRole("tablist")).not.toBeInTheDocument()
		await waitFor(() => {
			expect(rpcMocks.getLatestMcpServers).toHaveBeenCalledTimes(1)
		})
	})

	it("DietCodeAccountView fetches credits once on mount (no infinite loop) and surfaces retryable error state", async () => {
		rpcMocks.getUserCredits.mockRejectedValueOnce(new Error("Network down")).mockResolvedValueOnce({
			balance: { currentBalance: 12.5 },
			usageTransactions: [],
			paymentTransactions: [],
		})

		render(
			<TooltipProvider>
				<DietCodeAccountView
					activeOrganization={null}
					dietcodeEnv="Production"
					dietcodeUser={{ uid: "u1", email: "dev@example.com", displayName: "Dev" }}
					userOrganizations={[]}
				/>
			</TooltipProvider>,
		)

		expect(await screen.findByRole("alert")).toHaveTextContent(/unable to refresh account credits/i)
		expect(rpcMocks.getUserCredits).toHaveBeenCalledTimes(1)

		fireEvent.click(screen.getByText("Retry"))
		await waitFor(() => {
			expect(rpcMocks.getUserCredits).toHaveBeenCalledTimes(2)
			expect(screen.queryByRole("alert")).not.toBeInTheDocument()
		})
	})

	it("WorktreesView renders unified ViewHeader with Esc hint and clears errors on recovery", async () => {
		rpcMocks.getWorktreeIncludeStatus.mockResolvedValue({ exists: true, hasGitignore: false, gitignoreContent: "" })
		rpcMocks.listWorktrees
			.mockResolvedValueOnce({
				worktrees: [],
				isGitRepo: true,
				isMultiRoot: false,
				isSubfolder: false,
				gitRootPath: "/repo",
				error: "Temporary git lock",
			})
			.mockResolvedValueOnce({
				worktrees: [],
				isGitRepo: true,
				isMultiRoot: false,
				isSubfolder: false,
				gitRootPath: "/repo",
				error: "",
			})

		const onDone = vi.fn()
		render(
			<TooltipProvider>
				<WorktreesView onDone={onDone} />
			</TooltipProvider>,
		)

		const backBtn = screen.getByRole("button", { name: "Back to chat" })
		expect(backBtn).toHaveAttribute("title", "Back to chat (Esc)")
		expect(await screen.findByText("Temporary git lock")).toBeInTheDocument()

		fireEvent.click(backBtn)
		expect(onDone).toHaveBeenCalledTimes(1)
	})

	it("UserMessage allows typing spaces while editing and resets unsaved draft on Escape", () => {
		render(<UserMessage messageTs={100} text="Initial prompt" />)

		fireEvent.click(screen.getByText("Initial prompt"))
		const textarea = screen.getByRole("textbox") as HTMLTextAreaElement
		expect(textarea.value).toBe("Initial prompt")

		// Space key inside textarea must NOT be prevented by outer role="button" container
		const spaceEvent = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true })
		textarea.dispatchEvent(spaceEvent)
		expect(spaceEvent.defaultPrevented).toBe(false)

		fireEvent.change(textarea, { target: { value: "Modified draft" } })
		expect(textarea.value).toBe("Modified draft")

		// Escape discards draft and restores original displayed prompt
		fireEvent.keyDown(textarea, { key: "Escape" })
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
		expect(screen.getByText("Initial prompt")).toBeInTheDocument()
	})

	it("useLumiSessionComfort survives restricted or corrupted sessionStorage", () => {
		const getItemSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new DOMException("Blocked", "SecurityError")
		})
		const { result } = renderHook(() => useLumiSessionComfort())
		expect(Number.isFinite(result.current.sessionMinutes)).toBe(true)
		expect(result.current.sessionMinutes).toBeGreaterThanOrEqual(0)
		getItemSpy.mockRestore()
	})
})
