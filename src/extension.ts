/** [LAYER: UI] */
import { resolveHeav3nsBinary } from "@infrastructure/runtime/binaryResolver"
import { Heav3nsRuntimeClient } from "@infrastructure/runtime/Heav3nsRuntimeClient"
import type { ExecutionPostureSlug, SpiderCheckReport } from "@domain/runtime-types"
import { HostProvider } from "@infrastructure/hosts/host-provider"
import { registerMeowAccCommands } from "@ui/vscode/commands"
import { registerDiffContentProvider } from "@infrastructure/hosts/vscode/diffProvider"
import { getHostBridgeRpcHandler, vscodeHostBridgeClient } from "@infrastructure/hosts/vscode/hostbridge/client/host-rpc-client"
import { disposeOutputChannel, registerOutputChannel } from "@infrastructure/hosts/vscode/hostbridge/env/debugLog"
import {
	JOY_DIAGNOSTIC_SOURCE,
	JoyCodeActionProvider,
	registerJoySaveWatcher,
	updateJoyDiagnostics,
} from "@ui/vscode/joyDiagnostics"
import { VscodeWebviewProvider } from "@ui/vscode/VscodeWebviewProvider"
import { getNativeVoiceCapture } from "@domain/interfaces/index"
import { Logger } from "@infrastructure/logger"
import "@infrastructure/audio/nativeCapture"
import "@infrastructure/audio/transcriber"
import "@infrastructure/meowacc/MeowAccTransportClient"
import "@infrastructure/security"
import { createStorageContext } from "@infrastructure/storage/storage-context"
import * as vscode from "vscode"
import { initialize, tearDown } from "./common"
import { ExtensionRegistryInfo } from "@plumbing/registry"

const POSTURE_LABELS: Record<ExecutionPostureSlug, string> = {
	ask: "Ask",
	accept_edits: "Accept Edits",
	plan: "Plan",
	auto_review: "Auto-Review",
	full_access: "Full Access",
}

function createRuntimeClient(
	context: vscode.ExtensionContext,
	preferredShell?: string,
): {
	runtime: Heav3nsRuntimeClient | null
	autoStartRuntime: boolean
	workspacePath: string
} {
	const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd()
	const config = vscode.workspace.getConfiguration("meowacc")
	const configuredRuntimePath = config.get<string>("runtimePath", "")
	const extraArgs = config.get<string[]>("runtimeArgs", [])
	const autoStartRuntime = config.get<boolean>("autoStartRuntime", true)

	const binaryPath = resolveHeav3nsBinary({
		configuredPath: configuredRuntimePath,
		extensionFsPath: context.extensionUri.fsPath,
		workspacePath,
		allowWorkspaceBinary: vscode.workspace.isTrusted,
	})

	const runtime = binaryPath
		? new Heav3nsRuntimeClient({
				binaryPath,
				workspacePath,
				extraArgs,
				preferredShell,
			})
		: null

	return { runtime, autoStartRuntime, workspacePath }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
	const startedAt = performance.now()
	const outputChannel = registerOutputChannel(context, "MEOWACC")
	registerDiffContentProvider(context)
	const spiderDiagnostics = vscode.languages.createDiagnosticCollection(JOY_DIAGNOSTIC_SOURCE)
	context.subscriptions.push(
		spiderDiagnostics,
		vscode.languages.registerCodeActionsProvider({ scheme: "file" }, new JoyCodeActionProvider(), {
			providedCodeActionKinds: JoyCodeActionProvider.providedCodeActionKinds,
		}),
	)

	try {
		const initialWorkspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd()
		const storage = createStorageContext({ workspacePath: initialWorkspacePath })
		const preferredShell = storage.globalState.get<string>("defaultTerminalProfile")
		const { runtime, autoStartRuntime, workspacePath } = createRuntimeClient(context, preferredShell)

		if (!runtime) {
			outputChannel.appendLine(
				"[Extension] heav3ns-micro binary not found. Set meowacc.runtimePath or run `npm run sync:runtime`.",
			)
		}

		// 1. Wire VS Code implementations into the platform-agnostic HostProvider.
		HostProvider.initialize({
			createWebviewProvider: () => new VscodeWebviewProvider(context, storage, undefined, runtime),
			hostBridge: vscodeHostBridgeClient,
			logToChannel: (msg) => outputChannel.appendLine(msg),
			extensionFsPath: context.extensionUri.fsPath,
			globalStorageFsPath: context.globalStorageUri.fsPath,
		})

		// 2. Run platform-agnostic initialization.
		const webview = (await initialize()) as VscodeWebviewProvider

		if (runtime && autoStartRuntime) {
			void webview.controller.ensureRuntime()
		}
		// Auto-restore and sync any persisted MEOW/ACC session (works with or without runtime)
		void webview.controller.hydrateMeowAccSession()

		// Status bar Execution Posture dial + live runtime health indicator
		const postureStatusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100)
		postureStatusItem.command = ExtensionRegistryInfo.commands.CyclePosture
		let runtimeHealthy = Boolean(runtime)
		const renderStatusBar = (posture: ExecutionPostureSlug, healthy: boolean) => {
			runtimeHealthy = healthy
			const label = POSTURE_LABELS[posture] ?? posture
			if (healthy) {
				postureStatusItem.text = `$(shield) MEOWACC: ${label}`
				postureStatusItem.backgroundColor = undefined
				postureStatusItem.tooltip = "MEOWACC Execution Posture (Click to cycle)"
			} else {
				postureStatusItem.text = `$(warning) MEOWACC: Offline (${label})`
				postureStatusItem.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground")
				postureStatusItem.tooltip = "heav3ns-micro runtime offline (Click to cycle posture or run MEOWACC: Restart Runtime)"
			}
		}
		const joyStatusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99)
		joyStatusItem.command = ExtensionRegistryInfo.commands.ShowJoyStudio
		joyStatusItem.text = "$(heart) MEOW-JOY"
		joyStatusItem.tooltip = "Open MEOW-JOY Studio (Architecture, Trust & Heal)"
		joyStatusItem.show()

		let initialJoyCheckDone = false
		const triggerInitialJoyCheck = () => {
			if (initialJoyCheckDone || !webview.controller.runtime?.isRunning()) return
			const enabled = vscode.workspace.getConfiguration("meowacc").get<boolean>("joy.checkOnSave", true)
			if (!enabled) return
			initialJoyCheckDone = true
			void webview.controller.runtime
				.request<SpiderCheckReport & { violations?: SpiderCheckReport["findings"] }>("joy.check", {
					theme: "zenith",
				})
				.then((res) =>
					webview.controller.emitSpiderReport({
						...res,
						findings: res?.findings ?? res?.violations ?? [],
					}),
				)
				.catch(() => undefined)
		}
		if (runtime?.isRunning()) {
			triggerInitialJoyCheck()
		}

		renderStatusBar(webview.controller.getActivePosture(), runtimeHealthy)
		postureStatusItem.show()
		const unsubPosture = webview.controller.onPostureChanged((posture) => renderStatusBar(posture, runtimeHealthy))
		const unsubHealth = webview.controller.onRuntimeHealthChanged((healthy) => {
			renderStatusBar(webview.controller.getActivePosture(), healthy)
			if (healthy) triggerInitialJoyCheck()
		})
		const unsubSpider = webview.controller.onSpiderReport((report) => {
			updateJoyDiagnostics(spiderDiagnostics, workspacePath, report, report.scopedPaths)
			const count = Array.isArray(report.findings) ? report.findings.length : 0
			if (count === 0) {
				joyStatusItem.text = "$(check) MEOW-JOY"
				joyStatusItem.backgroundColor = undefined
				joyStatusItem.tooltip = "MEOW-JOY: 0 findings (Click to open Studio)"
			} else {
				joyStatusItem.text = `$(warning) MEOW-JOY (${count})`
				joyStatusItem.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground")
				joyStatusItem.tooltip = `MEOW-JOY: ${count} finding(s) in Problems (Click to open Studio)`
			}
		})
		registerJoySaveWatcher(context, webview)
		context.subscriptions.push(
			postureStatusItem,
			joyStatusItem,
			{ dispose: unsubPosture },
			{ dispose: unsubHealth },
			{ dispose: unsubSpider },
		)

		// 3. Register VS Code WebviewViewProvider and commands.
		context.subscriptions.push(
			vscode.window.registerWebviewViewProvider(VscodeWebviewProvider.SIDEBAR_ID, webview, {
				webviewOptions: { retainContextWhenHidden: true },
			}),
		)

		registerMeowAccCommands(
			context,
			webview,
			createRuntimeClient,
			POSTURE_LABELS,
			HostProvider.get().hostBridge,
		)

		context.subscriptions.push(
			vscode.workspace.onDidChangeWorkspaceFolders(() => {
				const next = createRuntimeClient(context)
				void webview.controller.replaceRuntime(next.runtime)
			}),
			vscode.workspace.onDidChangeConfiguration((e) => {
				if (e.affectsConfiguration("meowacc.runtimePath") || e.affectsConfiguration("meowacc.runtimeArgs")) {
					const next = createRuntimeClient(context)
					void webview.controller.replaceRuntime(next.runtime).then(() => {
						if (next.runtime?.isRunning()) {
							void vscode.window.setStatusBarMessage("MEOWACC runtime reloaded", 2500)
						}
					})
				}
			}),
		)

		Logger.info(`[Extension] Activated in ${(performance.now() - startedAt).toFixed(1)} ms`)
	} catch (error) {
		outputChannel.appendLine(
			`[Extension] Activation failed, rolling back: ${error instanceof Error ? error.stack ?? error.message : String(error)}`,
		)
		await deactivate()
		throw error
	}
}

export async function deactivate(): Promise<void> {
	await getNativeVoiceCapture()?.dispose().catch(() => undefined)
	await tearDown()
	getHostBridgeRpcHandler().dispose()
	disposeOutputChannel()
	HostProvider.reset()
}
