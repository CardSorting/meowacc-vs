/** [LAYER: CORE] */
import { getDomainLogger } from "@domain/interfaces/index"
import type {
	ExecutionPostureSlug,
	IHeav3nsRuntimeClient,
	MeowAccSummaryPayload,
	RuntimeSnapshotPayload,
} from "@domain/runtime-types"
import { AuthState, UserInfo } from "@shared/proto/dietcode/account"
import type { SubscriptionManager } from "@core/rpc/index"
import type { IStorageContext } from "@domain/interfaces/index"
import {
	normalizeProviderId,
	normalizeWebviewProviderId,
	resolveExecutionPosture,
	resolveSelectedModelId,
	SECRET_FIELD_KEYS,
	SECRET_KEY_TO_RUNTIME_PROVIDER,
} from "./providerMapping"

export async function syncApiConfiguration(
	storage: IStorageContext,
	ensureRuntime: () => Promise<IHeav3nsRuntimeClient | null>,
	config: Record<string, unknown>,
	maskPaths?: string[],
): Promise<void> {
	const existing = { ...(storage.globalState.get<Record<string, unknown>>("apiConfiguration") ?? {}) }
	const keysToProcess = maskPaths && maskPaths.length > 0 ? maskPaths : Object.keys(config)

	for (const key of keysToProcess) {
		const val = config[key]
		if (SECRET_FIELD_KEYS.has(key)) {
			const runtimeProvider = SECRET_KEY_TO_RUNTIME_PROVIDER[key]
			if (typeof val === "string" && val.length > 0) {
				await storage.secrets.update(key, val)
				getDomainLogger().registerSecret(val)
				if (runtimeProvider) {
					const rt = await ensureRuntime()
					await rt?.request("provider.saveKey", { provider: runtimeProvider, apiKey: val, persist: true }).catch(() => undefined)
				}
			} else if (maskPaths?.includes(key)) {
				await storage.secrets.update(key, undefined)
				if (runtimeProvider) {
					const rt = await ensureRuntime()
					await rt?.request("provider.clearKey", { provider: runtimeProvider, persist: true }).catch(() => undefined)
				}
			}
			continue
		}

		if (val === undefined && maskPaths?.includes(key)) {
			delete existing[key]
		} else if (val !== undefined) {
			if (key === "planModeApiProvider" || key === "actModeApiProvider") {
				const webviewProv = normalizeWebviewProviderId(val)
				if (webviewProv) {
					existing[key] = webviewProv
				}
			} else {
				existing[key] = val
			}
		}
	}

	await storage.globalState.update("apiConfiguration", existing)

	const mode = storage.globalState.get<string>("mode") === "plan" ? "plan" : "act"
	const rawProvider =
		(mode === "plan" ? existing.planModeApiProvider : existing.actModeApiProvider) ?? existing.actModeApiProvider
	const webviewProvider = normalizeWebviewProviderId(rawProvider)
	const provider = normalizeProviderId(rawProvider)
	const model = resolveSelectedModelId(existing, mode, webviewProvider)
	const reasoning =
		(mode === "plan" ? existing.planModeReasoningEffort : existing.actModeReasoningEffort) ??
		existing.actModeReasoningEffort

	if (provider || (typeof model === "string" && model) || (typeof reasoning === "string" && reasoning)) {
		const rt = await ensureRuntime()
		await rt
			?.request("models.select", {
				...(provider ? { provider } : {}),
				...(typeof model === "string" && model ? { model } : {}),
				...(typeof reasoning === "string" && reasoning ? { reasoningEffort: reasoning } : {}),
			})
			.catch((err) => getDomainLogger().warn("[Controller] models.select sync warning:", err))
	}
}

async function hydrateControllerFromRuntime(
	runtime: IHeav3nsRuntimeClient | null,
	onPosture: (posture: ExecutionPostureSlug) => void,
	onAuth: (meow: MeowAccSummaryPayload) => Promise<void>,
	onCodexAuth?: (authenticated: boolean) => Promise<void>,
	onSnapshot?: (snapshot: RuntimeSnapshotPayload) => void,
	onMeowSync?: (meow: MeowAccSummaryPayload) => Promise<void>,
): Promise<void> {
	if (!runtime?.isRunning()) return
	try {
		const snap = await runtime.request<RuntimeSnapshotPayload>("snapshot", {})
		if (snap) {
			onSnapshot?.(snap)
		}
		if (snap?.posture) {
			onPosture(resolveExecutionPosture("act", false, false, snap.posture))
		}
		const meow = await runtime.request<MeowAccSummaryPayload>("meowaccStatus", { sync: false }).catch(() => undefined)
		if (meow) {
			await onMeowSync?.(meow)
			if (meow.authenticated) {
				await onAuth(meow)
			}
		}
		if (onCodexAuth) {
			const codex = await runtime.request<{ saved?: boolean; accounts?: unknown[] }>("status", {}).catch(() => undefined)
			if (codex) {
				const signedIn = Boolean(codex.saved || (Array.isArray(codex.accounts) && codex.accounts.length > 0))
				await onCodexAuth(signedIn)
			}
		}
	} catch {
		// Best-effort hydration
	}
}

export async function hydrateControllerAuthAndPosture(
	runtime: IHeav3nsRuntimeClient | null,
	storage: IStorageContext,
	authStatusSubscriptions: SubscriptionManager<AuthState>,
	onPosture: (posture: ExecutionPostureSlug) => void,
	onCodexChanged: (signedIn: boolean) => Promise<void>,
	onSnapshot?: (snapshot: RuntimeSnapshotPayload) => void,
	onMeowSummary?: (meow: MeowAccSummaryPayload) => Promise<unknown>,
): Promise<void> {
	await hydrateControllerFromRuntime(
		runtime,
		onPosture,
		async (meow) => {
			if (onMeowSummary) return
			await authStatusSubscriptions.broadcast(
				AuthState.create({
					user: UserInfo.create({
						uid: meow.accountId ?? meow.seatId ?? "meowacc",
						displayName: meow.displayName ?? meow.seatHandle ?? "MEOWACC User",
						email: meow.seatHandle ?? "",
						appBaseUrl: meow.endpointUrl ?? "",
					}),
				}),
			)
		},
		async (signedIn) => {
			if (storage.globalState.get<boolean>("openAiCodexIsAuthenticated") !== signedIn) {
				await onCodexChanged(signedIn)
			}
		},
		onSnapshot,
		async (meow) => {
			if (onMeowSummary) {
				await onMeowSummary(meow)
			} else {
				if (meow.telemetryOptIn !== undefined) {
					await storage.globalState.update("telemetryOptIn", Boolean(meow.telemetryOptIn))
				}
				if (meow.legalAccepted !== undefined) {
					await storage.globalState.update("legalAccepted", Boolean(meow.legalAccepted))
				}
				await storage.globalState.update("meowaccAuthenticated", Boolean(meow.authenticated))
			}
		},
	)
}

export async function resyncControllerRuntimeState(
	runtime: IHeav3nsRuntimeClient | null,
	storage: IStorageContext,
	activePosture: ExecutionPostureSlug,
): Promise<void> {
	if (!runtime?.isRunning()) return
	await runtime.request("posture.set", { posture: activePosture }).catch(() => undefined)
	for (const [secretKey, runtimeProvider] of Object.entries(SECRET_KEY_TO_RUNTIME_PROVIDER)) {
		const val = storage.secrets.get(secretKey)
		if (val) {
			await runtime
				.request("provider.saveKey", { provider: runtimeProvider, apiKey: val, persist: true })
				.catch(() => undefined)
		}
	}
	const existing = storage.globalState.get<Record<string, unknown>>("apiConfiguration") ?? {}
	const mode = storage.globalState.get<string>("mode") === "plan" ? "plan" : "act"
	const rawProvider =
		(mode === "plan" ? existing.planModeApiProvider : existing.actModeApiProvider) ?? existing.actModeApiProvider
	const provider = normalizeProviderId(rawProvider)
	const model = resolveSelectedModelId(existing, mode, normalizeWebviewProviderId(rawProvider))
	if (provider || model) {
		await runtime
			.request("models.select", {
				...(provider ? { provider } : {}),
				...(model ? { model } : {}),
			})
			.catch(() => undefined)
	}
}

export async function applyRuntimeModelSelectionToStorage(
	storage: IStorageContext,
	payload: { provider?: string; model?: string; reasoningEffort?: string } | undefined,
): Promise<boolean> {
	if (!payload || (!payload.provider && !payload.model && !payload.reasoningEffort)) {
		return false
	}
	const existing = { ...(storage.globalState.get<Record<string, unknown>>("apiConfiguration") ?? {}) }
	const mode = storage.globalState.get<string>("mode") === "plan" ? "plan" : "act"
	const prefix = mode === "plan" ? "planMode" : "actMode"
	let changed = false

	if (typeof payload.provider === "string" && payload.provider.trim()) {
		const nextProvider = normalizeWebviewProviderId(payload.provider.trim())
		if (nextProvider && existing[`${prefix}ApiProvider`] !== nextProvider) {
			existing[`${prefix}ApiProvider`] = nextProvider
			changed = true
		}
	}

	if (typeof payload.model === "string" && payload.model.trim()) {
		const nextModel = payload.model.trim()
		const prov = String(existing[`${prefix}ApiProvider`] ?? payload.provider ?? "").toLowerCase()
		const modelField =
			prov === "openrouter"
				? `${prefix}OpenRouterModelId`
				: prov === "nousresearch" || prov === "nous-research"
					? `${prefix}NousResearchModelId`
					: prov === "cline-pass"
						? `${prefix}ClinePassModelId`
						: prov === "opencode"
							? `${prefix}OpencodeModelId`
							: prov === "openai"
								? `${prefix}OpenAiModelId`
								: prov === "ollama"
									? `${prefix}OllamaModelId`
									: prov === "lmstudio"
										? `${prefix}LmStudioModelId`
										: prov === "litellm"
											? `${prefix}LiteLlmModelId`
											: `${prefix}ApiModelId`
		if (existing[modelField] !== nextModel) {
			existing[modelField] = nextModel
			existing[`${prefix}ApiModelId`] = nextModel
			changed = true
		}
	}

	if (typeof payload.reasoningEffort === "string" && payload.reasoningEffort.trim()) {
		const nextEffort = payload.reasoningEffort.trim()
		if (existing[`${prefix}ReasoningEffort`] !== nextEffort) {
			existing[`${prefix}ReasoningEffort`] = nextEffort
			changed = true
		}
	}

	if (changed) {
		await storage.globalState.update("apiConfiguration", existing)
	}
	return changed
}

export async function reconcileWalkthroughSnapshot(
	runtime: IHeav3nsRuntimeClient | null,
	walkthrough: import("@core/runtime/walkthroughProjection").WalkthroughProjectionStore,
	onSnapshot: (snap: RuntimeSnapshotPayload) => void,
	broadcastWalkthrough: (payloadJson: string, seq: number) => Promise<void>,
): Promise<boolean> {
	if (!runtime?.isRunning()) return false
	try {
		const snap = await runtime.request<RuntimeSnapshotPayload>("snapshot", {})
		if (!snap || !walkthrough.applySnapshot(snap)) return false
		onSnapshot(snap)
		const state = walkthrough.getState()
		await broadcastWalkthrough(JSON.stringify({ state }), state.lastSeq)
		return true
	} catch {
		return false
	}
}
