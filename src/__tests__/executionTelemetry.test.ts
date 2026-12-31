// [LAYER: UI]
import {
	completeOnboarding,
	getExecutionTelemetry,
	getOnboardingStatus,
	setTelemetryOptIn,
	signInMeowAcc,
	signOutMeowAcc,
	switchMeowAccWorkspace,
} from "@core/controller/runtime/index"
import { getMeowAccTransport, type IMeowAccTransportClient, registerMeowAccTransport } from "@domain/interfaces/index"
import {
	formatCompactTimingSummary,
	formatDetailedTimingSummary,
	formatDurationMs,
	projectExecutionTelemetry,
} from "@core/runtime/executionTelemetry"
import { ExecutionTelemetryTracker } from "@core/runtime/executionTelemetryTracker"
import type { IHeav3nsRuntimeClient, RuntimePushEvent } from "@domain/runtime-types"
import { RuntimeServiceClient } from "@generated/client/rpc-client"
import { BooleanRequest, EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { MeowAccSignInRequest, OnboardingCompleteRequest } from "@shared/proto/dietcode/runtime"
import { createTestRpcHarness, type TestRpcHarness } from "@testing/harness"
import { afterEach, describe, expect, it } from "vitest"

class MockTelemetryRuntime implements IHeav3nsRuntimeClient {
	public calls: Array<{ method: string; params: Record<string, unknown> }> = []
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
		if (method === "meowaccStatus") {
			return {
				authenticated: true,
				legalAccepted: true,
				telemetryOptIn: true,
				planTier: "studio",
				orgName: "Sovereign Labs",
				monthlyBudgetCapUsd: 200,
				currentMonthSpendUsd: 24.5,
			} as T
		}
		if (method === "meowaccSignIn") {
			return {
				authenticated: true,
				accountId: "acc_99",
				displayName: "Pilot",
				seatHandle: "pilot@meowacc.dev",
				planTier: "pro",
				legalAccepted: Boolean(params.acceptTerms && params.acceptPrivacy),
				telemetryOptIn: Boolean(params.acceptTelemetry),
			} as T
		}
		if (method === "meowaccCreditWatch") {
			return { standing: "healthy", remainingUsd: 175.5 } as T
		}
		if (method === "meowaccHarnessTrends") {
			return { passRate: 0.98, window: "7d" } as T
		}
		if (method === "providers.list") {
			return { providers: [{ id: "anthropic" }, { id: "ollama" }] } as T
		}
		return { ok: true } as T
	}
	onEvent(listener: (event: RuntimePushEvent) => void): () => void {
		this.listeners.add(listener)
		return () => this.listeners.delete(listener)
	}
	emit(event: RuntimePushEvent): void {
		for (const listener of this.listeners) listener(event)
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

describe("Execution Telemetry Engine", () => {
	it("formats durations and compact/detailed timing summaries truthfully", () => {
		expect(formatDurationMs(-5)).toBe("—")
		expect(formatDurationMs(420)).toBe("420ms")
		expect(formatDurationMs(2350)).toBe("2.4s")
		expect(formatDurationMs(125_000)).toBe("2m 5s")
		expect(formatDurationMs(3_720_000)).toBe("1h 2m")

		const compact = formatCompactTimingSummary(
			{
				totalElapsedMs: 12_000,
				queueMs: 500,
				externalWaitMs: 6_000,
				toolExecMs: 1_500,
				approvalWaitMs: 1_000,
				timeSinceMeaningfulActivityMs: 20_000,
			},
			"running",
		)
		expect(compact).toContain("Elapsed 12.0s")
		expect(compact).toContain("Queued 500ms")
		expect(compact).toContain("Provider wait 6.0s")
		expect(compact).toContain("Tools 1.5s")
		expect(compact).toContain("Review wait 1.0s")
		expect(compact).toContain("Quiet 20.0s")
		expect(formatDetailedTimingSummary({})).toBe("No timing recorded yet.")
	})

	it("normalizes Unix-second timestamps, clamps implausible durations, and classifies all phases", () => {
		const nowMs = 1_700_000_100_000
		const verifying = projectExecutionTelemetry({
			workspaceId: "ws1",
			workspaceName: "Demo",
			connected: true,
			nowMs,
			runs: [
				{
					id: "r1",
					state: "running",
					text: "Verify auth module",
					submittedAt: 1_700_000_000, // 10-digit seconds -> normalized to ms
					dispatchedAt: 1_700_000_002,
					activities: [
						{
							activityId: "a1",
							sequence: 1,
							phase: "verifying",
							status: "running",
							message: "Running spider_check",
							timestamp: 1_700_000_070,
							elapsedMs: 1200,
							metadata: { operation: "verify", itemType: "spider_check" },
						},
					],
				},
			],
		})
		expect(verifying.lifecyclePhase).toBe("verifying")
		expect(verifying.activityKind).toBe("testing")
		expect(verifying.timing.queueMs).toBe(2000)
		expect(verifying.timing.toolExecMs).toBe(1200)
		expect(verifying.timing.timeSinceMeaningfulActivityMs).toBe(30_000)
		expect(verifying.narrativeSummary).toContain("quiet for 30s")
		expect(verifying.isLiveWork).toBe(true)
		expect(verifying.isStalled).toBe(false)

		const stalled = projectExecutionTelemetry({
			workspaceId: "ws1",
			workspaceName: "Demo",
			connected: true,
			nowMs: 1_700_000_130_000,
			runs: [
				{
					id: "r1",
					state: "running",
					dispatchedAt: 1_700_000_000_000,
					lastMeaningfulActivityAt: 1_700_000_060_000,
				},
			],
		})
		expect(stalled.isStalled).toBe(true)
		expect(stalled.stallWarning).toContain("70s")

		const disconnected = projectExecutionTelemetry({
			workspaceId: "ws1",
			workspaceName: "Demo",
			connected: false,
			nowMs,
			runs: [{ id: "r2", state: "running", text: "Active work" }],
		})
		expect(disconnected.lifecyclePhase).toBe("disconnected")
		expect(disconnected.isUncertain).toBe(true)
		expect(disconnected.requiresUserAttention).toBe(true)

		const approval = projectExecutionTelemetry({
			workspaceId: "ws1",
			workspaceName: "Demo",
			connected: true,
			hasApprovalRequest: true,
			nowMs,
			runs: [{ id: "r3", state: "awaiting_approval", approval: { tool: "run_command", reason: "Needs check" } }],
		})
		expect(approval.lifecyclePhase).toBe("awaiting_input")
		expect(approval.requiresUserAttention).toBe(true)
	})

	it("tracks live runtime events in ExecutionTelemetryTracker", () => {
		const tracker = new ExecutionTelemetryTracker()
		tracker.setWorkspace("/tmp/app", "app")
		tracker.setConnected(true)
		tracker.ingestRun({ id: "run-1", state: "queued", createdAt: 1000 })
		expect(tracker.getSnapshot(1500).lifecyclePhase).toBe("queued")

		tracker.ingestRun({ id: "run-1", state: "running", dispatchedAt: 1500 })
		tracker.ingestActivity("run-1", {
			activityId: "act-1",
			sequence: 1,
			phase: "writing",
			status: "running",
			message: "Editing file",
			timestamp: 2000,
			metadata: { operation: "write", files: ["src/a.ts"] },
		})
		const running = tracker.getSnapshot(2500)
		expect(running.lifecyclePhase).toBe("running")
		expect(running.activityKind).toBe("implementing")

		tracker.ingestRun({ id: "run-1", state: "completed", finishedAt: 3000 })
		expect(tracker.getSnapshot(3000).lifecyclePhase).toBe("completed")
	})
})

describe("Onboarding & Telemetry Consent Controller Sync", () => {
	let harness: TestRpcHarness | undefined

	afterEach(async () => {
		if (harness) {
			await harness.dispose()
			harness = undefined
		}
	})

	it("completes onboarding with zero-key local provider and syncs telemetryOptIn + legalAccepted", async () => {
		const rt = new MockTelemetryRuntime()
		harness = createTestRpcHarness({ runtime: rt })
		const { controller } = harness
		const { storage } = controller

		const events: Array<{ eventType: string; payloadJson: string }> = []
		const unsub = RuntimeServiceClient.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => events.push({ eventType: ev.eventType, payloadJson: ev.payloadJson }),
		})
		await new Promise((r) => setTimeout(r, 10))

		const completeRes = await completeOnboarding(
			controller,
			OnboardingCompleteRequest.create({
				provider: "ollama",
				model: "qwen2.5-coder:32b",
				baseUrl: "http://127.0.0.1:11434",
				posture: "auto_review",
				acceptTerms: true,
				acceptPrivacy: true,
				acceptTelemetry: true,
				skipped: false,
			}),
		)
		expect(completeRes.ok).toBe(true)
		expect(storage.globalState.get("welcomeViewCompleted")).toBe(true)
		expect(storage.globalState.get("telemetryOptIn")).toBe(true)
		expect(storage.globalState.get("legalAccepted")).toBe(true)
		expect(controller.getActivePosture()).toBe("auto_review")

		const statusRes = await getOnboardingStatus(controller, EmptyRequest.create({}))
		const statusJson = JSON.parse(statusRes.json)
		expect(statusJson.providerReadiness.localZeroKey).toBe(true)
		expect(statusJson.providerReadiness.ready).toBe(true)
		expect(statusJson.telemetryOptIn).toBe(true)

		const optOutRes = await setTelemetryOptIn(controller, BooleanRequest.create({ value: false }))
		expect(JSON.parse(optOutRes.json).telemetryOptIn).toBe(false)
		expect(events.some((e) => e.eventType === "onboarding.completed")).toBe(true)
		expect(events.some((e) => e.eventType === "telemetry.updated")).toBe(true)
		unsub()
	})

	it("forwards consent flags on signInMeowAcc and returns FinOps + harness trends in getExecutionTelemetry", async () => {
		const rt = new MockTelemetryRuntime()
		harness = createTestRpcHarness({ runtime: rt })
		const { controller } = harness
		const { storage } = controller

		const signInRes = await signInMeowAcc(
			controller,
			MeowAccSignInRequest.create({
				mode: "login",
				email: "pilot@meowacc.dev",
				password: "super-secret-password",
				acceptTerms: true,
				acceptPrivacy: true,
				acceptTelemetry: true,
			}),
		)
		expect(signInRes.ok).toBe(true)
		const call = rt.calls.find((c) => c.method === "meowaccSignIn")
		expect(call?.params.acceptTelemetry).toBe(true)
		expect(call?.params.acceptTerms).toBe(true)
		expect(storage.globalState.get("meowaccAuthenticated")).toBe(true)

		const telRes = await getExecutionTelemetry(controller, EmptyRequest.create({}))
		const telJson = JSON.parse(telRes.json)
		expect(telJson.snapshot.connected).toBe(true)
		expect(telJson.creditWatch.standing).toBe("healthy")
		expect(telJson.harnessTrends.passRate).toBe(0.98)
		expect(telJson.sessionMetrics.turns).toBe(0)
	})

	it("rejects invalid baseUrl, retired providers, and enforces workspace allowedPostures server-side", async () => {
		const rt = new MockTelemetryRuntime()
		harness = createTestRpcHarness({ runtime: rt })
		const { controller } = harness

		const badUrlRes = await completeOnboarding(
			controller,
			OnboardingCompleteRequest.create({
				provider: "ollama",
				baseUrl: "javascript:alert(1)",
				posture: "accept_edits",
				acceptTerms: false,
				acceptPrivacy: false,
				acceptTelemetry: false,
				skipped: false,
			}),
		)
		expect(badUrlRes.ok).toBe(false)
		expect(badUrlRes.error).toContain("http:// or https://")

		const retiredRes = await completeOnboarding(
			controller,
			OnboardingCompleteRequest.create({
				provider: "bard",
				posture: "accept_edits",
				acceptTerms: false,
				acceptPrivacy: false,
				acceptTelemetry: false,
				skipped: false,
			}),
		)
		expect(retiredRes.ok).toBe(false)
		expect(retiredRes.error).toContain("retired")

		const removedClinePassRes = await completeOnboarding(
			controller,
			OnboardingCompleteRequest.create({
				provider: "cline-pass",
				posture: "accept_edits",
				acceptTerms: false,
				acceptPrivacy: false,
				acceptTelemetry: false,
				skipped: false,
			}),
		)
		expect(removedClinePassRes.ok).toBe(false)
		expect(removedClinePassRes.error).toContain("removed")

		await controller.applyMeowAccSummary({
			authenticated: true,
			orgId: "org_studio",
			orgName: "Sovereign Labs",
			planTier: "solo",
			seatRole: "member",
		})

		// Open Access allows full_access for all non-Finance roles regardless of legacy tier
		const openRes = await completeOnboarding(
			controller,
			OnboardingCompleteRequest.create({
				provider: "ollama",
				baseUrl: "http://127.0.0.1:11434",
				model: "qwen2.5-coder:7b",
				posture: "full_access",
				acceptTerms: true,
				acceptPrivacy: true,
				acceptTelemetry: false,
				skipped: false,
			}),
		)
		expect(openRes.ok).toBe(true)
		const openJson = JSON.parse(openRes.json)
		expect(openJson.posture).toBe("full_access")
		expect(openJson.postureAdjusted).toBe(false)
		expect(controller.getActivePosture()).toBe("full_access")

		// Finance auditor seats remain read-only (Plan / Ask)
		await controller.applyMeowAccSummary({
			authenticated: true,
			orgId: "org_studio",
			orgName: "Sovereign Labs",
			planTier: "enterprise",
			seatRole: "finance",
		})
		const clampedRes = await completeOnboarding(
			controller,
			OnboardingCompleteRequest.create({
				provider: "ollama",
				baseUrl: "http://127.0.0.1:11434",
				model: "qwen2.5-coder:7b",
				posture: "full_access",
				acceptTerms: true,
				acceptPrivacy: true,
				acceptTelemetry: false,
				skipped: false,
			}),
		)
		expect(clampedRes.ok).toBe(true)
		const clampedJson = JSON.parse(clampedRes.json)
		expect(clampedJson.posture).toBe("ask")
		expect(clampedJson.postureAdjusted).toBe(true)
		expect(controller.getActivePosture()).toBe("ask")

		const statusRes = await getOnboardingStatus(controller, EmptyRequest.create({}))
		const statusJson = JSON.parse(statusRes.json)
		expect(statusJson.providerReadiness.baseUrl).toBe("http://127.0.0.1:11434")
	})

	it("syncs signup, telemetry opt-in, workspace token rotation, and server logout via direct IMeowAccTransportClient when runtime is offline", async () => {
		const prevTransport = getMeowAccTransport()
		const calls: Array<{ op: string; args: unknown }> = []
		const mockTransport: IMeowAccTransportClient = {
			async enroll(params) {
				calls.push({ op: "enroll", args: params })
				return {
					authenticated: true,
					bearer_token: "meow_tok_direct_1",
					account_id: "usr_direct",
					email: params.email,
					display_name: params.displayName ?? "Direct Pilot",
					org_id: "org_solo",
					org_name: "Direct Studio",
					plan_tier: "studio",
					seat_role: "owner",
					seat_status: "active",
					client_install_hash: "inst_direct_1",
					telemetry_opt_in: true,
					legal_consent: { terms_version: "2026.12", privacy_version: "2026.12", telemetry_policy_version: "2026.12" },
					workspaces: [
						{ org_id: "org_solo", name: "Direct Studio", tier: "studio", active: true },
						{ org_id: "org_ent", name: "Enterprise Org", tier: "enterprise", active: false },
					],
				}
			},
			async startDeviceFlow() {
				return { deviceCode: "dev_1", userCode: "MEOW-111111", verificationUri: "https://meowacc.com/auth/device" }
			},
			async pollDeviceFlow() {
				return { status: "pending" }
			},
			async getEntitlement(params) {
				calls.push({ op: "getEntitlement", args: params })
				return {
					authenticated: true,
					account_id: "usr_direct",
					org_id: "org_ent",
					plan_tier: "enterprise",
					telemetry_opt_in: false,
					legal_consent: { terms_version: "2026.12", privacy_version: "2026.12" },
				}
			},
			async switchWorkspace(params) {
				calls.push({ op: "switchWorkspace", args: params })
				return {
					authenticated: true,
					bearer_token: "meow_tok_direct_rotated",
					account_id: "usr_direct",
					org_id: params.orgId,
					org_name: "Enterprise Org",
					plan_tier: "enterprise",
					telemetry_opt_in: false,
					legal_consent: { terms_version: "2026.12", privacy_version: "2026.12" },
				}
			},
			async updateTelemetryOptIn(params) {
				calls.push({ op: "updateTelemetryOptIn", args: params })
				return { telemetryOptIn: params.telemetryOptIn }
			},
			async logout(params) {
				calls.push({ op: "logout", args: params })
			},
			async getCreditWatch() {
				return { standing: "AAA" }
			},
			async getHarnessTrends() {
				return { passRate: 0.99 }
			},
			async getPersonalInsights() {
				return { kpis: { total_sessions: 1, total_turns: 4, open_error_codes_count: 0 } }
			},
			async ingestTelemetryEvents() {
				return { accepted: 1 }
			},
		}

		registerMeowAccTransport(mockTransport)
		try {
			harness = createTestRpcHarness({ runtime: null })
			const { controller } = harness

			const signInRes = await signInMeowAcc(
				controller,
				MeowAccSignInRequest.create({
					mode: "signup",
					email: "direct@meowacc.dev",
					password: "direct-test-value",
					displayName: "Direct Pilot",
					workspaceName: "Direct Studio",
					tier: "studio",
					acceptTerms: true,
					acceptPrivacy: true,
					acceptTelemetry: true,
				}),
			)
			expect(signInRes.ok).toBe(true)
			const signedIn = JSON.parse(signInRes.json)
			expect(signedIn.authenticated).toBe(true)
			expect(signedIn.clientInstallHash).toBe("inst_direct_1")
			expect(controller.storage.secrets.get("meowaccBearerToken")).toBe("meow_tok_direct_1")

			const optOutRes = await setTelemetryOptIn(controller, BooleanRequest.create({ value: false }))
			expect(JSON.parse(optOutRes.json)).toMatchObject({ telemetryOptIn: false, syncedWithMeowAcc: true })
			expect(calls.some((c) => c.op === "updateTelemetryOptIn")).toBe(true)

			const switched = await switchMeowAccWorkspace(controller, StringRequest.create({ value: "org_ent" }))
			expect(switched.ok).toBe(true)
			expect(controller.storage.secrets.get("meowaccBearerToken")).toBe("meow_tok_direct_rotated")

			const telRes = await getExecutionTelemetry(controller, EmptyRequest.create({}))
			const telJson = JSON.parse(telRes.json)
			expect(telJson.creditWatch).toEqual({ standing: "AAA" })
			expect(telJson.harnessTrends).toBeNull()

			const outRes = await signOutMeowAcc(controller, EmptyRequest.create({}))
			expect(outRes.ok).toBe(true)
			expect(calls.some((c) => c.op === "logout")).toBe(true)
			expect(controller.storage.secrets.get("meowaccBearerToken")).toBeUndefined()
		} finally {
			registerMeowAccTransport(prevTransport)
		}
	})
})
