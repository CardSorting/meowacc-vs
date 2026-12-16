/** [LAYER: UI] */
import { EmptyRequest } from "@shared/proto/dietcode/common"
import { RawJsonRequest } from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface SoulInfo {
	activeSoul?: string | { name?: string; title?: string }
	competencies?: Record<string, number>
}

export const SovereignAutomationTab = () => {
	const mountedRef = useMountedRef()
	const [busy, setBusy] = useState(false)
	const [goalInput, setGoalInput] = useState("")
	const [selectorInput, setSelectorInput] = useState("#submit")
	const [browserUrl, setBrowserUrl] = useState("https://example.com")
	const [forgePrompt, setForgePrompt] = useState("")
	const [soulInfo, setSoulInfo] = useState<SoulInfo>({})
	const [outputTitle, setOutputTitle] = useState<string | null>(null)
	const [outputBody, setOutputBody] = useState<string | null>(null)

	const loadSoul = useCallback(async () => {
		const res = await RuntimeServiceClient.getSoulStatus(EmptyRequest.create({}))
		if (!mountedRef.current) return
		setSoulInfo(safeParseRuntimeJson<SoulInfo>(res, {}))
	}, [mountedRef])

	useEffect(() => {
		void loadSoul()
	}, [loadSoul])

	const runAction = useCallback(
		async (
			title: string,
			fn: () => Promise<{ ok: boolean; json: string; error?: string }>,
		) => {
			if (busy) return
			setBusy(true)
			try {
				const res = await fn()
				if (!mountedRef.current) return
				setOutputTitle(title)
				if (res.ok && res.json) {
					try {
						setOutputBody(JSON.stringify(JSON.parse(res.json), null, 2))
					} catch {
						setOutputBody(res.json)
					}
				} else {
					setOutputBody(res.error || `${title} failed`)
				}
			} catch (err) {
				if (mountedRef.current) {
					setOutputTitle(title)
					setOutputBody(err instanceof Error ? err.message : String(err))
				}
			} finally {
				if (mountedRef.current) setBusy(false)
			}
		},
		[busy, mountedRef],
	)

	const soulLabel =
		typeof soulInfo.activeSoul === "string"
			? soulInfo.activeSoul
			: soulInfo.activeSoul?.name ?? soulInfo.activeSoul?.title ?? "Sovereign Operator"

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-automation-tab">
			<section className="rounded border border-border/40 p-2.5 flex flex-col gap-2">
				<div className="font-medium text-foreground">Computer Use &amp; Virtual Display</div>
				<div className="flex flex-wrap gap-1.5">
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="cua-capture-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Computer Capture", () =>
								RuntimeServiceClient.runComputerAction(
									RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "capture" }) }),
								),
							)
						}
						type="button">
						Capture
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="cua-health-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Computer SLA Health", () =>
								RuntimeServiceClient.runComputerAction(
									RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "health" }) }),
								),
							)
						}
						type="button">
						SLA Health
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="cua-observe-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Environmental Observe", () =>
								RuntimeServiceClient.runComputerAction(
									RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "observe" }) }),
								),
							)
						}
						type="button">
						Observe
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="cua-interpret-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Interpret Scene", () =>
								RuntimeServiceClient.runComputerAction(
									RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "interpret" }) }),
								),
							)
						}
						type="button">
						Interpret
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="cua-patterns-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Learned Patterns", () =>
								RuntimeServiceClient.runComputerAction(
									RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "patterns" }) }),
								),
							)
						}
						type="button">
						Patterns
					</button>
				</div>
				<div className="flex gap-1.5">
					<input
						className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="cua-goal-input"
						onChange={(e) => setGoalInput(e.target.value)}
						placeholder="Goal for swarm consult / orchestrate..."
						value={goalInput}
					/>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="cua-consult-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Consult Swarm", () =>
								RuntimeServiceClient.runComputerAction(
									RawJsonRequest.create({
										paramsJson: JSON.stringify({
											action: "consult",
											goal: goalInput.trim() || "Inspect active workspace display",
										}),
									}),
								),
							)
						}
						type="button">
						Consult
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="cua-orchestrate-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Orchestrate Goal", () =>
								RuntimeServiceClient.runComputerAction(
									RawJsonRequest.create({
										paramsJson: JSON.stringify({
											action: "orchestrate",
											goal: goalInput.trim() || "Verify active display state",
										}),
									}),
								),
							)
						}
						type="button">
						Orchestrate
					</button>
				</div>
			</section>

			<section className="rounded border border-border/40 p-2.5 flex flex-col gap-2">
				<div className="font-medium text-foreground">Spatial Interaction &amp; Browser DOM</div>
				<div className="flex gap-1.5">
					<input
						className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="spatial-selector-input"
						onChange={(e) => setSelectorInput(e.target.value)}
						placeholder="UI selector or label (e.g. #submit)"
						value={selectorInput}
					/>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="spatial-ground-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Spatial Ground", () =>
								RuntimeServiceClient.runSpatialAction(
									RawJsonRequest.create({
										paramsJson: JSON.stringify({
											action: "ground",
											targetSelector: selectorInput.trim() || "#submit",
										}),
									}),
								),
							)
						}
						type="button">
						Ground
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="spatial-health-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Spatial Health", () =>
								RuntimeServiceClient.runSpatialAction(
									RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "health" }) }),
								),
							)
						}
						type="button">
						Health
					</button>
				</div>
				<div className="flex gap-1.5">
					<input
						className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="browser-url-input"
						onChange={(e) => setBrowserUrl(e.target.value)}
						placeholder="https://example.com"
						value={browserUrl}
					/>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="browser-navigate-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Browser Navigate", () =>
								RuntimeServiceClient.runBrowserAction(
									RawJsonRequest.create({
										paramsJson: JSON.stringify({ action: "navigate", url: browserUrl.trim() }),
									}),
								),
							)
						}
						type="button">
						Navigate
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="browser-snapshot-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Browser DOM Snapshot", () =>
								RuntimeServiceClient.runBrowserAction(
									RawJsonRequest.create({ paramsJson: JSON.stringify({ action: "snapshot" }) }),
								),
							)
						}
						type="button">
						DOM Snapshot
					</button>
				</div>
			</section>

			<section className="rounded border border-border/40 p-2.5 flex flex-col gap-2">
				<div className="flex items-center justify-between">
					<span className="font-medium text-foreground">Skill Tree Forge &amp; Soul Vault</span>
					<span className="text-[10px] text-muted-foreground" data-testid="automation-soul-label">
						Soul: {soulLabel}
					</span>
				</div>
				<div className="flex gap-1.5">
					<input
						className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="skill-forge-input"
						onChange={(e) => setForgePrompt(e.target.value)}
						placeholder="Describe a custom skill to forge into DAG..."
						value={forgePrompt}
					/>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="skill-forge-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Forge Skill", () =>
								RuntimeServiceClient.forgeSkill(
									RawJsonRequest.create({
										paramsJson: JSON.stringify({
											prompt: forgePrompt.trim() || "sovereign-custom-operator",
										}),
									}),
								),
							)
						}
						type="button">
						Forge Skill
					</button>
				</div>
				<div className="flex flex-wrap gap-1.5">
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="automation-skills-dag-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Skill Tree DAG", () =>
								RuntimeServiceClient.listSkillsDag(EmptyRequest.create({})),
							)
						}
						type="button">
						Evaluate DAG
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="automation-skills-lint-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Lint Skills", () => RuntimeServiceClient.lintSkills(EmptyRequest.create({})))
						}
						type="button">
						Lint Skills
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="automation-soul-btn"
						disabled={busy}
						onClick={() =>
							void runAction("Soul Status", async () => {
								const res = await RuntimeServiceClient.getSoulStatus(EmptyRequest.create({}))
								if (mountedRef.current) setSoulInfo(safeParseRuntimeJson<SoulInfo>(res, {}))
								return res
							})
						}
						type="button">
						Inspect Soul
					</button>
				</div>
			</section>

			{outputBody && (
				<section className="rounded border border-border/40 p-2.5 flex flex-col gap-1">
					<div className="font-medium text-[11px] text-foreground">{outputTitle}</div>
					<pre
						className="m-0 max-h-52 overflow-auto rounded bg-background/60 p-2 text-[10px] font-mono whitespace-pre-wrap"
						data-testid="automation-output-pre">
						{outputBody}
					</pre>
				</section>
			)}
		</div>
	)
}
