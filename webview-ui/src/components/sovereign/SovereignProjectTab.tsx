/** [LAYER: UI] */
import { BooleanRequest, EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { ProjectConfigureRequest, ProjectStartRequest, ProjectTaskMoveRequest } from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface ProjectTargetItem {
	id: string
	title?: string
	name?: string
}

interface ProjectTaskItem {
	id: string
	title?: string
	column?: string
	status?: string
}

interface ProjectStatusPayload {
	running?: boolean
	state?: string
	healing?: boolean
	selfHealing?: boolean
	output?: string
	logs?: string[]
	previewUrl?: string
	launchId?: string
}

export const SovereignProjectTab = () => {
	const mountedRef = useMountedRef()
	const [running, setRunning] = useState(false)
	const [healing, setHealing] = useState(false)
	const [targets, setTargets] = useState<ProjectTargetItem[]>([])
	const [targetId, setTargetId] = useState("default")
	const [previewUrl, setPreviewUrl] = useState<string | null>(null)
	const [launchId, setLaunchId] = useState("latest")
	const [outputTail, setOutputTail] = useState("")
	const [cmdInput, setCmdInput] = useState("")
	const [cwdInput, setCwdInput] = useState(".")
	const [statusMsg, setStatusMsg] = useState<string | null>(null)
	const [tasks, setTasks] = useState<ProjectTaskItem[]>([])

	const applyStatusPayload = useCallback((data: ProjectStatusPayload) => {
		setRunning(Boolean(data.running || data.state === "running" || data.state === "ready"))
		if (data.healing !== undefined || data.selfHealing !== undefined) {
			setHealing(Boolean(data.healing ?? data.selfHealing))
		}
		if (typeof data.previewUrl === "string" && data.previewUrl.trim()) {
			setPreviewUrl(data.previewUrl.trim())
		}
		if (typeof data.launchId === "string" && data.launchId.trim()) {
			setLaunchId(data.launchId.trim())
		}
		const nextOut = data.output ?? (Array.isArray(data.logs) ? data.logs.slice(-25).join("\n") : undefined)
		if (nextOut !== undefined) {
			setOutputTail(nextOut)
		}
	}, [])

	const load = useCallback(async () => {
		const [dRes, sRes, tRes] = await Promise.allSettled([
			RuntimeServiceClient.discoverProject(EmptyRequest.create({})),
			RuntimeServiceClient.getProjectStatus(EmptyRequest.create({})),
			RuntimeServiceClient.listProjectTasks(EmptyRequest.create({})),
		])
		if (!mountedRef.current) return
		if (dRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ targets?: ProjectTargetItem[]; defaultTarget?: string }>(dRes.value, {})
			const foundTargets = Array.isArray(data.targets) ? data.targets : []
			setTargets(foundTargets)
			setTargetId(data.defaultTarget ?? foundTargets[0]?.id ?? "default")
		}
		if (sRes.status === "fulfilled") {
			applyStatusPayload(safeParseRuntimeJson<ProjectStatusPayload>(sRes.value, {}))
		}
		if (tRes.status === "fulfilled") {
			const data = safeParseRuntimeJson<{ tasks?: ProjectTaskItem[] }>(tRes.value, {})
			setTasks(Array.isArray(data.tasks) ? data.tasks : [])
		}
	}, [applyStatusPayload, mountedRef])

	useEffect(() => {
		void load()
		const client = RuntimeServiceClient as unknown as {
			subscribeToRuntimeEvents?: (
				req: EmptyRequest,
				callbacks: { onResponse: (ev: { eventType: string; payloadJson: string }) => void; onError?: () => void },
			) => () => void
		}
		if (typeof client?.subscribeToRuntimeEvents !== "function") return
		return client.subscribeToRuntimeEvents(EmptyRequest.create({}), {
			onResponse: (ev) => {
				if (!mountedRef.current || ev.eventType !== "project.state") return
				try {
					applyStatusPayload(JSON.parse(ev.payloadJson) as ProjectStatusPayload)
				} catch {
					// ignore malformed push payload
				}
			},
			onError: () => {},
		})
	}, [applyStatusPayload, load, mountedRef])

	const handleStart = async () => {
		await RuntimeServiceClient.startProject(ProjectStartRequest.create({ targetId }))
		if (mountedRef.current) {
			setRunning(true)
			await load()
		}
	}

	const handleStop = async () => {
		await RuntimeServiceClient.stopProject(EmptyRequest.create({}))
		if (mountedRef.current) {
			setRunning(false)
			await load()
		}
	}

	const handleToggleHealing = async () => {
		const next = !healing
		await RuntimeServiceClient.setProjectHealing(BooleanRequest.create({ value: next }))
		if (mountedRef.current) {
			setHealing(next)
		}
	}

	const handleClearOutput = async () => {
		await RuntimeServiceClient.clearProjectOutput(EmptyRequest.create({}))
		if (mountedRef.current) {
			setOutputTail("")
		}
	}

	const handleRepair = async () => {
		const res = await RuntimeServiceClient.repairProject(StringRequest.create({ value: launchId }))
		if (mountedRef.current) {
			setStatusMsg(res.ok ? "Launched autonomous project repair turn" : res.error || "Repair launch failed")
		}
	}

	const handleConfigure = async () => {
		if (!cmdInput.trim()) return
		await RuntimeServiceClient.configureProject(
			ProjectConfigureRequest.create({ command: cmdInput.trim(), cwd: cwdInput.trim() || "." }),
		)
		if (mountedRef.current) {
			await load()
		}
	}

	const handleMove = async (taskId: string, column: string) => {
		await RuntimeServiceClient.moveProjectTask(ProjectTaskMoveRequest.create({ taskId, column }))
		if (mountedRef.current) {
			await load()
		}
	}

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-project-tab">
			{statusMsg && (
				<div className="rounded bg-accent/20 px-2 py-1 text-[11px]" data-testid="project-status-msg">
					{statusMsg}
				</div>
			)}

			<section className="flex flex-col gap-2 rounded border border-border/40 p-2.5">
				<div className="flex items-center justify-between gap-2">
					<div className="min-w-0">
						<div className="font-medium text-foreground truncate">Project Runner ({targetId})</div>
						<div className="text-[11px] text-muted-foreground" data-testid="project-runner-status">
							{running ? "Running" : "Stopped"} · Self-Healing: {healing ? "On" : "Off"}
						</div>
					</div>
					<div className="flex flex-wrap gap-1 shrink-0">
						<button
							className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
							data-testid="project-start-btn"
							onClick={() => void handleStart()}
							type="button">
							Start
						</button>
						<button
							className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
							data-testid="project-stop-btn"
							onClick={() => void handleStop()}
							type="button">
							Stop
						</button>
						<button
							className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
							data-testid="project-healing-btn"
							onClick={() => void handleToggleHealing()}
							type="button">
							Healing
						</button>
						<button
							className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
							data-testid="project-repair-btn"
							onClick={() => void handleRepair()}
							type="button">
							Repair
						</button>
						<button
							className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
							data-testid="project-clear-output-btn"
							onClick={() => void handleClearOutput()}
							type="button">
							Clear
						</button>
					</div>
				</div>
				{targets.length > 1 && (
					<select
						className="rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="project-target-select"
						onChange={(e) => setTargetId(e.target.value)}
						value={targetId}>
						{targets.map((t) => (
							<option key={t.id} value={t.id}>
								{t.title ?? t.name ?? t.id}
							</option>
						))}
					</select>
				)}
				{previewUrl && (
					<div className="text-[11px] text-muted-foreground truncate" data-testid="project-preview-url">
						Preview: <span className="font-mono text-foreground">{previewUrl}</span>
					</div>
				)}
				<div className="flex gap-1.5">
					<input
						className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="project-cmd-input"
						onChange={(e) => setCmdInput(e.target.value)}
						placeholder="Custom run command (e.g. npm run dev)"
						value={cmdInput}
					/>
					<input
						className="w-20 rounded border border-border/50 bg-background px-2 py-1 text-[11px]"
						data-testid="project-cwd-input"
						onChange={(e) => setCwdInput(e.target.value)}
						placeholder="cwd"
						value={cwdInput}
					/>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="project-configure-btn"
						onClick={() => void handleConfigure()}
						type="button">
						Save
					</button>
				</div>
				{outputTail && (
					<pre className="max-h-32 overflow-auto rounded border border-border/40 bg-background/60 p-2 text-[10px] font-mono whitespace-pre-wrap">
						{outputTail}
					</pre>
				)}
			</section>

			<section className="flex flex-col gap-1.5">
				<div className="font-medium text-foreground">Project Task Board</div>
				{tasks.length === 0 ? (
					<div className="text-[11px] text-muted-foreground">No project tasks queued.</div>
				) : (
					tasks.map((t) => {
						const col = t.column ?? t.status ?? "todo"
						return (
							<div className="flex items-center justify-between gap-2 rounded border border-border/40 p-2" key={t.id}>
								<div className="min-w-0">
									<div className="font-medium truncate">{t.title ?? t.id}</div>
									<div className="text-[10px] text-muted-foreground">{col}</div>
								</div>
								<div className="flex gap-1 shrink-0">
									{col !== "in_progress" && (
										<button
											className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
											data-testid={`task-move-progress-${t.id}`}
											onClick={() => void handleMove(t.id, "in_progress")}
											type="button">
											In Progress
										</button>
									)}
									{col !== "done" && (
										<button
											className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
											data-testid={`task-move-done-${t.id}`}
											onClick={() => void handleMove(t.id, "done")}
											type="button">
											Done
										</button>
									)}
								</div>
							</div>
						)
					})
				)}
			</section>
		</div>
	)
}
