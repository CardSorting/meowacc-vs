/** [LAYER: INFRASTRUCTURE] */
import { createHash } from "node:crypto"
import * as http from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { MeowAccHttpError, MeowAccTransportClient } from "../MeowAccTransportClient"

interface RecordedRequest {
	method: string
	url: string
	headers: http.IncomingHttpHeaders
	rawBody: string
	jsonBody: Record<string, unknown> | null
}

async function startMockMeowAccServer(
	handler: (req: RecordedRequest) => { status?: number; body?: unknown },
): Promise<{ baseUrl: string; requests: RecordedRequest[]; close: () => Promise<void> }> {
	const requests: RecordedRequest[] = []
	const server = http.createServer((req, res) => {
		const chunks: Buffer[] = []
		req.on("data", (chunk) => chunks.push(Buffer.from(chunk)))
		req.on("end", () => {
			const rawBody = Buffer.concat(chunks).toString("utf8")
			let jsonBody: Record<string, unknown> | null = null
			if (rawBody.trim()) {
				try {
					jsonBody = JSON.parse(rawBody) as Record<string, unknown>
				} catch {
					jsonBody = null
				}
			}
			const recorded: RecordedRequest = {
				method: req.method ?? "GET",
				url: req.url ?? "/",
				headers: req.headers,
				rawBody,
				jsonBody,
			}
			requests.push(recorded)
			const reply = handler(recorded)
			res.statusCode = reply.status ?? 200
			res.setHeader("Content-Type", "application/json")
			res.end(JSON.stringify(reply.body ?? {}))
		})
	})

	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
	const addr = server.address() as AddressInfo
	return {
		baseUrl: `http://127.0.0.1:${addr.port}`,
		requests,
		close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
	}
}

describe("MeowAccTransportClient HTTP wire parity", () => {
	let closeServer: (() => Promise<void>) | undefined

	afterEach(async () => {
		if (closeServer) {
			await closeServer()
			closeServer = undefined
		}
	})

	it("speaks canonical MEOWACC snake_case signup/enroll, device flow, settings sync, SHA-256 telemetry ingest, and logout", async () => {
		const srv = await startMockMeowAccServer((req) => {
			if (req.url === "/api/auth/client-enroll") {
				return {
					status: 200,
					body: {
						bearer_token: "meow_tok_test_enrolled",
						token_id: "tok_001",
						account_id: "usr_001",
						email: "pilot@meowacc.dev",
						display_name: "Pilot",
						org_id: "org_001",
						org_name: "Alpha Studio",
						plan_tier: "studio",
						cost_center_code: "R&D-6240",
						seat_id: "seat_001",
						seat_handle: "pilot",
						seat_role: "owner",
						seat_status: "active",
						client_install_hash: "inst_hash_001",
						telemetry_opt_in: true,
						legal_consent: {
							terms_version: "2026.12",
							privacy_version: "2026.12",
							telemetry_policy_version: "2026.12",
						},
						native_permissions: {
							tier: "studio",
							tier_label: "Small Studio",
							seat_limit: 15,
							max_concurrent_workspaces: 6,
							allowed_postures: ["plan", "ask", "accept_edits", "auto_review"],
						},
						workspaces: [{ org_id: "org_001", name: "Alpha Studio", tier: "studio", active: true }],
					},
				}
			}
			if (req.url === "/api/auth/device/start") {
				return {
					status: 201,
					body: {
						device_code: "meow_dev_abc",
						user_code: "MEOW-999999",
						verification_uri: "https://meowacc.com/auth/device?code=MEOW-999999",
						expires_in_secs: 600,
						interval_secs: 2,
						auth_provider: "google",
					},
				}
			}
			if (req.url === "/api/auth/device/poll") {
				return {
					status: 200,
					body: {
						status: "approved",
						binding: {
							bearer_token: "meow_tok_device_approved",
							account_id: "usr_001",
							org_id: "org_001",
							plan_tier: "studio",
							telemetry_opt_in: true,
						},
					},
				}
			}
			if (req.url === "/api/auth/settings") {
				return {
					status: 200,
					body: { telemetry_contributor_opt_in: req.jsonBody?.telemetry_contributor_opt_in },
				}
			}
			if (req.url === "/api/telemetry/ingest") {
				const expected = createHash("sha256").update(req.rawBody, "utf8").digest("hex")
				if (req.headers["x-heav3ns-payload-sha256"] !== expected) {
					return { status: 400, body: { error: "payload_sha256_mismatch" } }
				}
				return { status: 200, body: { accepted: 1, deduplicated: 0 } }
			}
			if (req.url === "/api/account/insights?days=30&scope=personal") {
				return {
					status: 200,
					body: {
						kpis: { total_sessions: 4, total_turns: 19, open_error_codes_count: 1 },
					},
				}
			}
			if (req.url === "/api/auth/logout") {
				return { status: 200, body: { ok: true } }
			}
			return { status: 404, body: { error: "not_found" } }
		})
		closeServer = srv.close

		const client = new MeowAccTransportClient({ timeoutMs: 5000 })

		const enrolled = await client.enroll({
			endpoint: srv.baseUrl,
			mode: "signup",
			email: "pilot@meowacc.dev",
			password: "test-enroll-pass-only",
			displayName: "Pilot",
			workspaceName: "Alpha Studio",
			tier: "studio",
			acceptTerms: true,
			acceptPrivacy: true,
			acceptTelemetryPolicy: true,
		})
		expect(enrolled.authenticated).toBe(true)
		expect(enrolled.bearer_token).toBe("meow_tok_test_enrolled")
		expect(srv.requests[0]!.headers["x-meowacc-harness"]).toBe("meowacc-vs")
		expect(srv.requests[0]!.headers["x-extension-id"]).toBe("meowacc.meowacc-vs")
		expect(srv.requests[0]!.jsonBody?.accept_telemetry_policy).toBe(true)
		expect(srv.requests[0]!.jsonBody?.display_name).toBe("Pilot")

		const started = await client.startDeviceFlow({ endpoint: srv.baseUrl, provider: "google" })
		expect(started.deviceCode).toBe("meow_dev_abc")
		expect(started.userCode).toBe("MEOW-999999")
		expect(started.authProvider).toBe("google")

		const polled = await client.pollDeviceFlow({ endpoint: srv.baseUrl, deviceCode: "meow_dev_abc" })
		expect(polled.status).toBe("approved")
		expect(polled.binding?.bearer_token).toBe("meow_tok_device_approved")

		const optOut = await client.updateTelemetryOptIn({
			endpoint: srv.baseUrl,
			bearerToken: "meow_tok_test_enrolled",
			telemetryOptIn: false,
		})
		expect(optOut.telemetryOptIn).toBe(false)
		const settingsReq = srv.requests.find((r) => r.url === "/api/auth/settings")!
		expect(settingsReq.method).toBe("PATCH")
		expect(settingsReq.headers.authorization).toBe("Bearer meow_tok_test_enrolled")
		expect(settingsReq.jsonBody?.telemetry_contributor_opt_in).toBe(false)

		const ingest = await client.ingestTelemetryEvents({
			endpoint: srv.baseUrl,
			bearerToken: "meow_tok_test_enrolled",
			events: [{ eventId: "ev-1", clientInstallHash: "inst_hash_001" }],
		})
		expect(ingest.accepted).toBe(1)

		const insights = (await client.getPersonalInsights({
			endpoint: srv.baseUrl,
			bearerToken: "meow_tok_test_enrolled",
			days: 30,
		})) as { kpis?: { total_turns?: number } }
		expect(insights.kpis?.total_turns).toBe(19)

		await client.logout({ endpoint: srv.baseUrl, bearerToken: "meow_tok_test_enrolled" })
		const logoutReq = srv.requests.find((r) => r.url === "/api/auth/logout")!
		expect(logoutReq.headers.authorization).toBe("Bearer meow_tok_test_enrolled")
	})

	it("surfaces structured HTTP status errors and blocks SSRF/credential endpoints", async () => {
		const srv = await startMockMeowAccServer(() => ({
			status: 401,
			body: { error: "unauthorized", message: "token revoked" },
		}))
		closeServer = srv.close

		const client = new MeowAccTransportClient({ timeoutMs: 5000 })
		await expect(
			client.getEntitlement({ endpoint: srv.baseUrl, bearerToken: "meow_tok_revoked" }),
		).rejects.toSatisfy((err: unknown) => err instanceof MeowAccHttpError && err.status === 401 && err.message === "token revoked")

		await expect(
			client.getEntitlement({ endpoint: "http://169.254.169.254", bearerToken: "meow_tok_x" }),
		).rejects.toThrow(/Blocked private/)

		await expect(
			client.getEntitlement({ endpoint: "https://alice:secret@meowacc.com", bearerToken: "meow_tok_x" }),
		).rejects.toThrow(/credentials/)
	})
})
