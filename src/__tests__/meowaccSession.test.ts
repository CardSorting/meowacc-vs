// [LAYER: UI]
import {
	getUserOrganizations,
	setUserOrganization,
	subscribeToAuthStatusUpdate,
} from "@core/controller/account/index"
import { getCreditWatch, getHarnessTrends, getMeowAccSummary } from "@core/controller/runtime/index"
import {
	cancelMeowAccDeviceFlow,
	getExecutionTelemetry,
	signInMeowAcc,
	signOutMeowAcc,
	startMeowAccDeviceFlow,
	switchMeowAccWorkspace,
	syncMeowAccEntitlement,
} from "@core/controller/runtime/onboardingAndTelemetry"
import {
	allowsPosture,
	clampPosture,
	deriveMeowAccPermissions,
	nextAllowedPosture,
	normalizeMeowAccSummary,
} from "@core/runtime/meowaccSession"
import {
	buildZeroPiiTelemetryEvent,
	enqueueRunTelemetryEvent,
	flushTelemetryOutbox,
	getTelemetrySyncStats,
} from "@core/runtime/meowaccTelemetrySync"
import {
	getMeowAccTransport,
	type IMeowAccTransportClient,
	registerMeowAccTransport,
} from "@domain/interfaces/index"
import type { IHeav3nsRuntimeClient, RuntimePushEvent } from "@domain/runtime-types"
import { RuntimeServiceClient } from "@generated/client/rpc-client"
import { type AuthState, UserOrganizationUpdateRequest } from "@shared/proto/dietcode/account"
import { BooleanRequest, EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { MeowAccDeviceStartRequest, MeowAccSignInRequest } from "@shared/proto/dietcode/runtime"
import { createTestRpcHarness, type TestRpcHarness } from "@testing/harness"
import { afterEach, describe, expect, it, vi } from "vitest"

class MockMeowAccRuntime implements IHeav3nsRuntimeClient {
	public calls: Array<{ method: string; params: Record<string, unknown> }> = []
	public pollResponses: Array<Record<string, unknown>> = []
	public syncShouldFail = false
	public signedIn = false
	public activeTier = "solo"
	public seatRole = "member"
	private readonly listeners = new Set<(event: RuntimePushEvent) => void>()
	public running = true

	async start() {
		return { protocol: 1, runtime: "heav3ns-micro", workspace: "/tmp/ws", session: "s1", path: "/tmp/ws" }
	}
	isRunning() {
		return this.running
	}
	async request<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
		this.calls.push({ method, params })
		if (method === "meowaccDeviceStart") {
			return {
				endpointUrl: "https://meowacc.com",
				deviceCode: "dev_123",
				userCode: "MEOW-999",
				verificationUri: "https://meowacc.com/auth/device",
				expiresInSecs: 120,
				intervalSecs: 1,
				authProvider: params.provider ?? "meowacc",
			} as T
		}
		if (method === "meowaccDevicePoll") {
			const next = this.pollResponses.shift() ?? { status: "pending" }
			return next as T
		}
		if (method === "meowaccSignIn") {
			this.signedIn = true
			this.activeTier = String(params.tier ?? "solo")
			return {
				authenticated: true,
				legalAccepted: Boolean(params.acceptTerms && params.acceptPrivacy && params.acceptTelemetry),
				telemetryOptIn: Boolean(params.acceptTelemetry),
				accountId: "acc_1",
				email: params.email ?? "pilot@meowacc.dev",
				displayName: params.displayName ?? "Pilot",
				orgId: "org_solo",
				orgName: params.workspaceName ?? "Solo Desk",
				planTier: this.activeTier,
				seatRole: this.seatRole,
				seatStatus: "active",
				clientInstallHash: "inst_rt_1",
				workspaces: [{ orgId: "org_solo", name: "Solo Desk", tier: this.activeTier, active: true }],
			} as T
		}
		if (method === "meowaccStatus") {
			if (this.syncShouldFail && params.sync) {
				throw new Error("network timeout")
			}
			if (!this.signedIn) {
				return { authenticated: false } as T
			}
			return {
				authenticated: true,
				legalAccepted: true,
				telemetryOptIn: true,
				accountId: "acc_1",
				displayName: "Pilot",
				orgId: "org_studio",
				orgName: "Studio Prime",
				planTier: params.sync ? "studio" : this.activeTier,
				seatRole: "owner",
				seatStatus: "active",
				clientInstallHash: "inst_rt_1",
				workspaces: [
					{ orgId: "org_studio", name: "Studio Prime", tier: "studio", active: true },
					{ orgId: "org_ent", name: "Enterprise Core", tier: "enterprise", active: false },
				],
			} as T
		}
		if (method === "meowaccSwitchOrg") {
			return {
				authenticated: true,
				legalAccepted: true,
				telemetryOptIn: true,
				accountId: "acc_1",
				displayName: "Pilot",
				orgId: params.orgId,
				orgName: "Enterprise Core",
				planTier: "enterprise",
				seatRole: "owner",
				seatStatus: "active",
				clientInstallHash: "inst_rt_2",
				workspaces: [
					{ orgId: "org_studio", name: "Studio Prime", tier: "studio", active: false },
					{ orgId: "org_ent", name: "Enterprise Core", tier: "enterprise", active: true },
				],
			} as T
		}
		return { ok: true } as T
	}
	onEvent(listener: (event: RuntimePushEvent) => void): () => void {
		this.listeners.add(listener)
		return () => this.listeners.delete(listener)
	}
	getInfo() {
		return { binaryPath: "mock", workspacePath: "/tmp/ws", capabilities: ["native"] }
	}
	getHealth() {
		return {
			running: this.running,
			binaryPath: "mock",
			workspacePath: "/tmp/ws",
			version: "1.1.12",
			uptimeMs: 1000,
			crashCount: 0,
			restartEpoch: 1,
			stderrTail: [],
			capabilities: ["native"],
		}
	}
	async dispose(): Promise<void> {
		this.running = false
		this.listeners.clear()
	}
}

describe("MeowAccSession Open Access Permissions & Normalization", () => {
	it("grants full Open Access capabilities regardless of legacy tier name, while keeping Finance read-only", () => {
		const solo = deriveMeowAccPermissions("solo", "member", true)
		expect(solo.tierLabel).toBe("Open Access")
		expect(solo.seatLimit).toBe(250)
		expect(solo.maxConcurrentWorkspaces).toBe(32)
		expect(solo.agentSwarmEnabled).toBe(true)
		expect(solo.criticalReviewEnabled).toBe(true)
		expect(solo.studioProjectsEnabled).toBe(true)
		expect(solo.studioBotsEnabled).toBe(true)
		expect(solo.overlayEnabled).toBe(true)
		expect(allowsPosture(solo, "full_access")).toBe(true)
		expect(clampPosture(solo, "full_access")).toBe("full_access")
		expect(nextAllowedPosture(solo, "plan")).toBe("auto_review")

		const studio = deriveMeowAccPermissions("studio", "lead", false)
		expect(studio.tierLabel).toBe("Open Access")
		expect(studio.agentSwarmEnabled).toBe(true)
		expect(studio.criticalReviewEnabled).toBe(true)
		expect(allowsPosture(studio, "full_access")).toBe(true)

		const finance = deriveMeowAccPermissions("enterprise", "finance", false)
		expect(finance.allowedPostures).toEqual(["plan", "ask"])
		expect(finance.agentSwarmEnabled).toBe(false)
		expect(finance.studioProjectsEnabled).toBe(false)
		expect(clampPosture(finance, "accept_edits")).toBe("ask")
	})

	it("normalizes Rust payloads into Open Access without downgrading non-Finance users to legacy caps", () => {
		const active = normalizeMeowAccSummary({
			authenticated: true,
			legalAccepted: true,
			planTier: "solo",
			seatRole: "owner",
			seatStatus: "active",
			orgId: "org_1",
			native_permissions: {
				tier: "solo",
				tier_label: "Solo Maker",
				seat_limit: 1,
				max_concurrent_workspaces: 2,
				allowed_postures: ["plan", "ask", "accept_edits"],
				agent_swarm_enabled: false,
			},
			workspaces: [{ orgId: "org_1", name: "Alpha Studio", tier: "solo", active: true }],
		})
		expect(active.isOperationalAccessUnlocked).toBe(true)
		expect(active.nativeDesktopEntitled).toBe(true)
		expect(active.tierSubscribed).toBe(true)
		expect(active.workspaces[0]?.name).toBe("Alpha Studio")
		expect(active.workspaces[0]?.seatLimit).toBe(250)
		expect(active.effectivePermissions.tierLabel).toBe("Open Access")
		expect(active.effectivePermissions.agentSwarmEnabled).toBe(true)
		expect(allowsPosture(active.effectivePermissions, "full_access")).toBe(true)
		expect(active.permissionsSummaryLine).toContain("Open Access")

		const suspended = normalizeMeowAccSummary({
			authenticated: true,
			legalAccepted: true,
			seatStatus: "suspended",
		})
		expect(suspended.isOperationalAccessUnlocked).toBe(false)
	})
})

describe("MEOW/ACC Auth, MCP Registration, Telemetry Outbox & Offline Direct Transport Sync", () => {
	let harness: TestRpcHarness | undefined
	const originalTransport = getMeowAccTransport()

	afterEach(async () => {
		registerMeowAccTransport(originalTransport)
		if (harness) {
			await harness.dispose()
			harness = undefined
		}
	})

	it("handles device-code polling (pending -> approved), Google provider, and cancel cleanly", async () => {
		const rt = new MockMeowAccRuntime()
		rt.pollResponses = [
			{ status: "pending" },
			{
				status: "approved",
				summary: {
					authenticated: true,
					legalAccepted: true,
					telemetryOptIn: true,
					accountId: "acc_dev",
					displayName: "Device Pilot",
					planTier: "studio",
					seatRole: "owner",
					seatStatus: "active",
				},
			},
		]
		harness = createTestRpcHarness({ runtime: rt })
		const { controller } = harness

		const events: Array<{ eventType: string; payloadJson: string }> = []
		const unsub = RuntimeServiceClient.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => events.push({ eventType: ev.eventType, payloadJson: ev.payloadJson }),
		})

		const startRes = await startMeowAccDeviceFlow(
			controller,
			MeowAccDeviceStartRequest.create({ provider: "google" }),
		)
		expect(startRes.ok).toBe(true)
		expect(JSON.parse(startRes.json).userCode).toBe("MEOW-999")
		expect(rt.calls.some((c) => c.method === "meowaccDeviceStart" && c.params.provider === "google")).toBe(true)

		const cancelRes = await cancelMeowAccDeviceFlow(controller, EmptyRequest.create({}))
		expect(cancelRes.ok).toBe(true)
		expect(events.some((e) => e.eventType === "meowacc.device")).toBe(true)
		unsub()
	})

	it("preserves full_access on Open Access sign-in, clamps Finance role, syncs MCP entry, switches workspace, and signs out", async () => {
		const rt = new MockMeowAccRuntime()
		harness = createTestRpcHarness({ runtime: rt })
		const { controller } = harness

		await controller.setActivePosture("full_access")
		const signInRes = await signInMeowAcc(
			controller,
			MeowAccSignInRequest.create({
				mode: "register",
				email: "solo@meowacc.dev",
				password: "pw",
				displayName: "Solo Dev",
				workspaceName: "Solo Desk",
				acceptTerms: true,
				acceptPrivacy: true,
				acceptTelemetry: true,
			}),
		)
		expect(signInRes.ok).toBe(true)
		const signInCall = rt.calls.find((c) => c.method === "meowaccSignIn")
		expect(signInCall?.params.mode).toBe("signup")
		// Open Access preserves full_access for non-Finance seats
		expect(controller.getActivePosture()).toBe("full_access")

		// Managed MEOW/ACC MCP server entry is automatically synced on sign-in
		const mcpAfterSignIn = await controller.getMcpServers()
		expect(mcpAfterSignIn.mcpServers.some((s) => s.name === "meowacc")).toBe(true)

		// Transient entitlement sync failure preserves local session
		rt.syncShouldFail = true
		const failSync = await syncMeowAccEntitlement(controller, EmptyRequest.create({}))
		expect(failSync.ok).toBe(false)
		expect(controller.meowaccSession.getStatus().authenticated).toBe(true)

		// Successful entitlement sync updates session
		rt.syncShouldFail = false
		const okSync = await syncMeowAccEntitlement(controller, EmptyRequest.create({}))
		expect(okSync.ok).toBe(true)
		expect(controller.meowaccSession.getStatus().orgId).toBe("org_studio")

		// Switch workspace
		const swRes = await switchMeowAccWorkspace(controller, StringRequest.create({ value: "org_ent" }))
		expect(swRes.ok).toBe(true)
		expect(controller.meowaccSession.getStatus().orgId).toBe("org_ent")

		// Finance auditor seat clamps full_access down to ask
		rt.seatRole = "finance"
		await signInMeowAcc(
			controller,
			MeowAccSignInRequest.create({
				mode: "login",
				email: "auditor@meowacc.dev",
				password: "pw",
				acceptTerms: true,
				acceptPrivacy: true,
				acceptTelemetry: true,
			}),
		)
		expect(controller.getActivePosture()).toBe("ask")

		// Sign out clears session and removes managed MCP server entry
		const outRes = await signOutMeowAcc(controller, EmptyRequest.create({}))
		expect(outRes.ok).toBe(true)
		expect(controller.meowaccSession.getStatus().authenticated).toBe(false)
		const mcpAfterSignOut = await controller.getMcpServers()
		expect(mcpAfterSignOut.mcpServers.some((s) => s.name === "meowacc")).toBe(false)
	})

	it("hydrates persisted session without runtime, serves account/runtime RPCs via direct transport, and flushes zero-PII telemetry outbox", async () => {
		const ingestedBatches: Record<string, unknown>[][] = []
		let shouldFailIngest = true
		let activeOrg = "org_a"

		const mockTransport: IMeowAccTransportClient = {
			enroll: vi.fn(),
			startDeviceFlow: vi.fn(),
			pollDeviceFlow: vi.fn(),
			getEntitlement: vi.fn(async () => ({
				authenticated: true,
				legalAccepted: true,
				account_id: "usr_direct",
				email: "direct@meowacc.dev",
				display_name: "Direct Pilot",
				org_id: activeOrg,
				org_name: activeOrg === "org_a" ? "Workspace A" : "Workspace B",
				plan_tier: "solo",
				seat_id: "seat_1",
				seat_handle: "direct",
				seat_role: "owner",
				seat_status: "active",
				client_install_hash: activeOrg === "org_a" ? "inst_direct_001" : "inst_direct_002",
				telemetry_opt_in: true,
				workspaces: [
					{ org_id: "org_a", name: "Workspace A", tier: "solo", active: activeOrg === "org_a" },
					{ org_id: "org_b", name: "Workspace B", tier: "studio", active: activeOrg === "org_b" },
				],
			})),
			switchWorkspace: vi.fn(async ({ orgId }) => {
				activeOrg = orgId
				return {
					authenticated: true,
					legalAccepted: true,
					bearer_token: "meow_tok_switched",
					account_id: "usr_direct",
					email: "direct@meowacc.dev",
					display_name: "Direct Pilot",
					org_id: orgId,
					org_name: "Workspace B",
					plan_tier: "studio",
					seat_id: "seat_2",
					seat_handle: "direct",
					seat_role: "owner",
					seat_status: "active",
					client_install_hash: "inst_direct_002",
					telemetry_opt_in: true,
					workspaces: [
						{ org_id: "org_a", name: "Workspace A", tier: "solo", active: false },
						{ org_id: "org_b", name: "Workspace B", tier: "studio", active: true },
					],
				}
			}),
			updateTelemetryOptIn: vi.fn(async ({ telemetryOptIn }) => ({ telemetryOptIn })),
			logout: vi.fn(async () => undefined),
			getCreditWatch: vi.fn(async () => ({ standing: "AAA" })),
			getHarnessTrends: vi.fn(async () => ({ tier: "pro_desk", points: [1, 2] })),
			getPersonalInsights: vi.fn(async () => ({
				kpis: { total_sessions: 3, total_turns: 12, open_error_codes_count: 0 },
			})),
			ingestTelemetryEvents: vi.fn(async ({ events }) => {
				if (shouldFailIngest) {
					throw new Error("temporary network outage")
				}
				ingestedBatches.push(events)
				return { accepted: events.length }
			}),
		}
		registerMeowAccTransport(mockTransport)

		// No heav3ns-micro runtime attached — everything runs cleanly through direct transport
		harness = createTestRpcHarness({ runtime: null })
		const { controller } = harness
		await controller.storage.secrets.update("meowaccBearerToken", "meow_tok_persisted")
		await controller.storage.globalState.update("meowaccEndpointUrl", "https://meowacc.com")
		await controller.storage.globalState.update("telemetryOptIn", true)

		// 1. Startup hydration restores live Open Access session & auth subscription
		const hydrated = await controller.hydrateMeowAccSession()
		expect(hydrated.authenticated).toBe(true)
		expect(hydrated.effectivePermissions.tierLabel).toBe("Open Access")
		expect(controller.storage.globalState.get("meowaccLastSummary")).toBeDefined()
		expect((controller.storage.globalState.get("meowaccLastSummary") as Record<string, unknown>).bearerToken).toBeUndefined()

		const authEvents: AuthState[] = []
		await subscribeToAuthStatusUpdate(controller, EmptyRequest.create({}), async (st) => {
			authEvents.push(st)
		})
		expect(authEvents[0]?.user?.uid).toBe("usr_direct")
		expect(authEvents[0]?.user?.email).toBe("direct@meowacc.dev")

		// 2. Account & runtime RPCs work seamlessly without runtime
		const orgs = await getUserOrganizations(controller, EmptyRequest.create({}))
		expect(orgs.organizations).toHaveLength(2)
		await setUserOrganization(controller, UserOrganizationUpdateRequest.create({ organizationId: "org_b" }))
		expect(controller.meowaccSession.getStatus().orgId).toBe("org_b")
		expect(controller.storage.secrets.get("meowaccBearerToken")).toBe("meow_tok_switched")

		const summaryRes = await getMeowAccSummary(controller, BooleanRequest.create({ value: false }))
		expect(summaryRes.ok).toBe(true)
		expect(JSON.parse(summaryRes.json).orgId).toBe("org_b")

		const cwRes = await getCreditWatch(controller, StringRequest.create({ value: "" }))
		expect(cwRes.ok).toBe(true)
		expect(JSON.parse(cwRes.json).standing).toBe("AAA")

		const trendsRes = await getHarnessTrends(controller, StringRequest.create({ value: "" }))
		expect(trendsRes.ok).toBe(true)
		expect(JSON.parse(trendsRes.json).tier).toBe("pro_desk")

		// 3. Telemetry outbox builds strict zero-PII event, retains on transient outage, then flushes cleanly
		const sampleEvent = buildZeroPiiTelemetryEvent({
			run: {
				id: "run_42",
				state: "completed",
				posture: "full_access",
				startedAt: 1000,
				finishedAt: 2500,
				receipt: {
					provider: "anthropic",
					model: "claude-sonnet-4-5",
					tokensIn: 1500,
					tokensOut: 320,
					cacheReads: 900,
					costUsd: 0.0042,
				},
				activities: [
					{
						activityId: "a1",
						phase: "tool",
						status: "completed",
						message: "Edit /Users/secret/path/foo.ts",
						timestamp: 1500,
						elapsedMs: 120,
						metadata: { operation: "write", itemType: "edit", files: ["/Users/secret/path/foo.ts"], linesAdded: 8, linesRemoved: 2 },
					},
				],
			},
			clientInstallHash: "inst_direct_002",
			sessionSeed: "task_1",
		})
		expect(sampleEvent).not.toBeNull()
		expect(JSON.stringify(sampleEvent)).not.toContain("/Users/secret/path")
		expect(sampleEvent?.harness).toBe("meowacc-vs")
		expect(sampleEvent?.privacyClass).toBe("structural_only")

		const queuedStats = await enqueueRunTelemetryEvent(controller.storage, {
			run: {
				id: "run_42",
				state: "completed",
				startedAt: 1000,
				finishedAt: 2500,
				receipt: { provider: "anthropic", model: "claude-sonnet-4-5", tokensIn: 1500, tokensOut: 320 },
			},
			clientInstallHash: "inst_direct_002",
		})
		expect(queuedStats.pendingTurns).toBe(1)
		expect(queuedStats.lastSyncError).toContain("temporary network outage")

		// Network recovers -> flush ships the queued turn and clears outbox
		shouldFailIngest = false
		const flushed = await flushTelemetryOutbox(controller.storage)
		expect(flushed.pendingTurns).toBe(0)
		expect(flushed.syncedTurns).toBe(1)
		expect(ingestedBatches).toHaveLength(1)
		expect(ingestedBatches[0]![0]!.clientInstallHash).toBe("inst_direct_002")
		expect(getTelemetrySyncStats(controller.storage).syncedTurns).toBe(1)

		// 4. Execution telemetry includes personalInsights & telemetrySync stats
		const execTel = await getExecutionTelemetry(controller, EmptyRequest.create({}))
		expect(execTel.ok).toBe(true)
		const parsedExec = JSON.parse(execTel.json)
		expect(parsedExec.telemetrySync.syncedTurns).toBe(1)
		expect(parsedExec.personalInsights.kpis.total_turns).toBe(12)
	})
})
