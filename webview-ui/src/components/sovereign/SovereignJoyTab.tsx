/** [LAYER: UI] */
import { EmptyRequest } from "@shared/proto/dietcode/common"
import { JoyCommandRequest } from "@shared/proto/dietcode/runtime"
import { BookOpen, GitFork, HeartPulse, ShieldAlert, Sparkles, Stethoscope, Wrench } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface JoyFindingItem {
	file?: string
	line?: number
	severity?: string
	rule?: string
	code?: string
	message?: string
}

export const SovereignJoyTab = () => {
	const mountedRef = useMountedRef()
	const [busy, setBusy] = useState(false)
	const [explainCode, setExplainCode] = useState("SPI-206")
	const [outputTitle, setOutputTitle] = useState<string | null>(null)
	const [outputBody, setOutputBody] = useState<string | null>(null)
	const [findings, setFindings] = useState<JoyFindingItem[]>([])

	useEffect(() => {
		const client = RuntimeServiceClient as unknown as {
			subscribeToRuntimeEvents?: (
				req: EmptyRequest,
				callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
			) => () => void
		}
		if (typeof client?.subscribeToRuntimeEvents !== "function") return
		return client.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => {
				if (!mountedRef.current || ev.eventType !== "spider.checked") return
				try {
					const payload = JSON.parse(ev.payloadJson) as { findings?: JoyFindingItem[] }
					if (Array.isArray(payload.findings)) {
						setFindings(payload.findings)
					}
				} catch {
					// ignore
				}
			},
			onError: () => {},
		})
	}, [mountedRef])

	const runJoy = useCallback(
		async (command: string, params: Record<string, unknown>, title: string) => {
			if (busy) return
			setBusy(true)
			try {
				const res = await RuntimeServiceClient.runJoyCommand(
					JoyCommandRequest.create({ command, paramsJson: JSON.stringify(params) }),
				)
				if (!mountedRef.current) return
				setOutputTitle(title)
				if (!res.ok) {
					setOutputBody(res.error || `${command} failed`)
					setFindings([])
					return
				}
				const parsed = safeParseRuntimeJson<Record<string, unknown>>(res, {})
				const list =
					(parsed.findings as JoyFindingItem[] | undefined) ??
					(parsed.violations as JoyFindingItem[] | undefined) ??
					(parsed.issues as JoyFindingItem[] | undefined) ??
					[]
				setFindings(Array.isArray(list) ? list : [])
				setOutputBody(JSON.stringify(parsed, null, 2))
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

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="sovereign-joy-tab">
			<div className="rounded border border-border/30 p-2.5 flex flex-col gap-2">
				<div className="flex items-center gap-1.5 font-medium">
					<HeartPulse className="size-3.5 text-primary" />
					<span>MEOW-JOY 5-Pillar Engine</span>
				</div>
				<div className="flex flex-wrap gap-1.5">
					<Button
						data-testid="joy-doctor-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.doctor", {}, "5-Pillar Doctor")}
						size="sm"
						variant="secondary">
						<Stethoscope className="size-3 mr-1" />
						Doctor
					</Button>
					<Button
						data-testid="joy-check-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.check", { rot: true, theme: "zenith" }, "Zenith Check")}
						size="sm"
						variant="secondary">
						Check (Zenith)
					</Button>
					<Button
						data-testid="joy-heal-dry-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.heal", { headers: true, rot: true, dryRun: true }, "Heal Dry-Run")}
						size="sm"
						variant="ghost">
						<Wrench className="size-3 mr-1" />
						Heal Preview
					</Button>
					<Button
						data-testid="joy-heal-apply-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.heal", { headers: true, rot: true, dryRun: false }, "Heal Applied")}
						size="sm"
						variant="ghost">
						Apply Heal
					</Button>
					<Button
						data-testid="joy-trust-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.trust", { action: "scan", mode: "full-audit" }, "Trust & Security Scan")}
						size="sm"
						variant="ghost">
						<ShieldAlert className="size-3 mr-1" />
						Trust Scan
					</Button>
					<Button
						data-testid="joy-docs-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.docsCheck", {}, "Documentation Check")}
						size="sm"
						variant="ghost">
						<BookOpen className="size-3 mr-1" />
						Docs Check
					</Button>
					<Button
						data-testid="joy-init-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.init", {}, "MEOW-JOY Workspace Init")}
						size="sm"
						variant="ghost">
						<Sparkles className="size-3 mr-1" />
						Init Workspace
					</Button>
					<Button
						data-testid="joy-arch-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.arch", {}, "Architecture Graph")}
						size="sm"
						variant="ghost">
						<GitFork className="size-3 mr-1" />
						Arch Graph
					</Button>
					<Button
						data-testid="joy-sweep-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.sweep", {}, "Zenith Sweep")}
						size="sm"
						variant="ghost">
						Sweep
					</Button>
					<Button
						data-testid="joy-skills-deploy-btn"
						disabled={busy}
						onClick={() => void runJoy("joy.skills", { action: "deploy" }, "Deploy MEOW-JOY Skills")}
						size="sm"
						variant="ghost">
						Deploy Skills
					</Button>
				</div>
			</div>

			<div className="rounded border border-border/30 p-2.5 flex flex-col gap-2">
				<span className="font-medium">Explain Rule / Protocol Code</span>
				<div className="flex items-center gap-1.5">
					<input
						className="flex-1 rounded border border-border/40 bg-background px-2 py-1 text-xs"
						data-testid="joy-explain-input"
						onChange={(e) => setExplainCode(e.target.value)}
						placeholder="SPI-206, SEC-001, TRUST, ZENITH..."
						type="text"
						value={explainCode}
					/>
					<Button
						data-testid="joy-explain-btn"
						disabled={busy || !explainCode.trim()}
						onClick={() => void runJoy("joy.explain", { code: explainCode.trim() }, `Explain ${explainCode.trim()}`)}
						size="sm"
						variant="secondary">
						Explain
					</Button>
				</div>
			</div>

			{findings.length > 0 && (
				<div className="rounded border border-border/30 p-2.5 flex flex-col gap-1.5" data-testid="joy-findings-list">
					<div className="font-medium">Findings ({findings.length})</div>
					{findings.slice(0, 15).map((f, idx) => {
						const code = f.rule ?? f.code ?? "MEOW-JOY"
						return (
							<div className="flex items-center justify-between gap-2 rounded bg-accent/15 px-2 py-1 text-[11px]" key={`${code}-${idx}`}>
								<div className="min-w-0">
									<span className="font-mono font-medium mr-1.5">{code}</span>
									<span className="text-muted-foreground">
										{f.file ?? ""}
										{f.line ? `:${f.line}` : ""} — {f.message ?? ""}
									</span>
								</div>
								<Button
									onClick={() => {
										setExplainCode(code)
										void runJoy("joy.explain", { code }, `Explain ${code}`)
									}}
									size="sm"
									variant="ghost">
									Explain
								</Button>
							</div>
						)
					})}
				</div>
			)}

			{outputBody && (
				<div className="rounded border border-border/30 p-2.5 flex flex-col gap-1">
					<div className="font-medium text-[11px]">{outputTitle}</div>
					<pre
						className="m-0 max-h-56 overflow-auto rounded bg-background/60 p-2 text-[10px] font-mono whitespace-pre-wrap"
						data-testid="joy-output-pre">
						{outputBody}
					</pre>
				</div>
			)}
		</div>
	)
}
