/** [LAYER: UI] */
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import {
	RawJsonRequest,
	RawRpcRequest,
	SwarmFormationRequest,
	SwarmStreamRequest,
} from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface SwarmFormationItem {
	id: string
	objective?: string
	status?: string
	assignments?: Array<{ id?: string; role?: string }>
}

export const SovereignSwarmTab = () => {
	const mountedRef = useMountedRef()
	const [objective, setObjective] = useState("")
	const [strategy, setStrategy] = useState("adaptive")
	const [maxSpecialists, setMaxSpecialists] = useState(5)
	const [liveExecution, setLiveExecution] = useState(false)
	const [classification, setClassification] = useState<string | null>(null)
	const [history, setHistory] = useState<SwarmFormationItem[]>([])
	const [selectedStatus, setSelectedStatus] = useState<string | null>(null)

	const load = useCallback(async () => {
		const res = await RuntimeServiceClient.listSwarmHistory(EmptyRequest.create({}))
		if (!mountedRef.current) return
		const data = safeParseRuntimeJson<{ formations?: SwarmFormationItem[]; history?: SwarmFormationItem[] }>(res, {})
		const items = data.formations ?? data.history ?? []
		setHistory(Array.isArray(items) ? items : [])
	}, [mountedRef])

	useEffect(() => {
		void load()
	}, [load])

	const handleClassify = async () => {
		if (!objective.trim()) return
		const res = await RuntimeServiceClient.classifySwarm(StringRequest.create({ value: objective.trim() }))
		if (mountedRef.current) {
			setClassification(res.ok ? res.json : res.error || "Classification failed")
		}
	}

	const handleLaunch = async () => {
		if (!objective.trim()) return
		const res = await RuntimeServiceClient.runSwarmFormation(
			SwarmFormationRequest.create({
				objective: objective.trim(),
				paramsJson: JSON.stringify({
					strategy,
					maxSpecialists,
					live: liveExecution,
				}),
			}),
		)
		if (mountedRef.current) {
			setSelectedStatus(res.ok ? res.json : res.error || "Formation failed")
			await load()
		}
	}

	const handleSyncSettings = async () => {
		const res = await RuntimeServiceClient.updateSwarmSettings(
			RawJsonRequest.create({
				paramsJson: JSON.stringify({ strategy, maxSpecialists }),
			}),
		)
		if (mountedRef.current) {
			setSelectedStatus(res.ok ? res.json : res.error || "Swarm settings failed")
		}
	}

	const handleInspect = async (id: string) => {
		const res = await RuntimeServiceClient.getSwarmStatus(StringRequest.create({ value: id }))
		if (mountedRef.current) {
			setSelectedStatus(res.ok ? res.json : res.error || "Inspect failed")
		}
	}

	const handleStream = async (f: SwarmFormationItem) => {
		const specialistId = f.assignments?.[0]?.id ?? "spec-1"
		const res = await RuntimeServiceClient.getSwarmStream(
			SwarmStreamRequest.create({ formationId: f.id, specialistId }),
		)
		if (mountedRef.current) {
			setSelectedStatus(res.ok ? res.json : res.error || "Stream failed")
		}
	}

	const handleReconcile = async (id: string) => {
		const res = await RuntimeServiceClient.reconcileSwarmFormation(StringRequest.create({ value: id }))
		if (mountedRef.current) {
			setSelectedStatus(res.ok ? res.json : res.error || "Reconcile failed")
			await load()
		}
	}

	const handleResume = async (id: string) => {
		const res = await RuntimeServiceClient.invokeRawRpc(
			RawRpcRequest.create({ method: "agentSwarm.formResume", paramsJson: JSON.stringify({ formationId: id, id }) }),
		)
		if (mountedRef.current) {
			setSelectedStatus(res.ok ? res.json : res.error || "Resume failed")
			await load()
		}
	}

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-swarm-tab">
			<div className="font-medium text-foreground">Synthetic Swarm Formations</div>
			<div className="flex flex-col gap-1.5 rounded border border-border/40 p-2">
				<input
					className="rounded border border-border/50 bg-background px-2 py-1 text-xs"
					data-testid="swarm-objective-input"
					onChange={(e) => setObjective(e.target.value)}
					placeholder="Describe swarm objective..."
					value={objective}
				/>
				<div className="flex flex-wrap items-center gap-1.5 text-[11px]">
					<select
						className="rounded border border-border/50 bg-background px-1.5 py-0.5 text-[11px]"
						data-testid="swarm-strategy-select"
						onChange={(e) => setStrategy(e.target.value)}
						value={strategy}>
						<option value="adaptive">Adaptive</option>
						<option value="parallel">Parallel</option>
						<option value="sequential">Sequential</option>
					</select>
					<label className="flex items-center gap-1 text-muted-foreground">
						<span>Max:</span>
						<input
							className="w-12 rounded border border-border/50 bg-background px-1 py-0.5 text-[11px] text-foreground"
							data-testid="swarm-max-input"
							max={8}
							min={1}
							onChange={(e) => setMaxSpecialists(Math.max(1, Math.min(8, Number(e.target.value) || 5)))}
							type="number"
							value={maxSpecialists}
						/>
					</label>
					<label className="flex items-center gap-1 text-muted-foreground cursor-pointer">
						<input
							checked={liveExecution}
							data-testid="swarm-live-toggle"
							onChange={(e) => setLiveExecution(e.target.checked)}
							type="checkbox"
						/>
						<span>Live Run</span>
					</label>
				</div>
				<div className="flex flex-wrap gap-1.5">
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="swarm-classify-btn"
						onClick={() => void handleClassify()}
						type="button">
						Classify
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="swarm-launch-btn"
						onClick={() => void handleLaunch()}
						type="button">
						{liveExecution ? "Run Live Formation" : "Launch Formation"}
					</button>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="swarm-settings-btn"
						onClick={() => void handleSyncSettings()}
						type="button">
						Settings
					</button>
				</div>
			</div>

			{classification && (
				<pre
					className="rounded border border-border/40 p-2 text-[10px] font-mono whitespace-pre-wrap"
					data-testid="swarm-classify-output">
					{classification}
				</pre>
			)}

			<div className="flex flex-col gap-1.5">
				{history.length === 0 ? (
					<div className="text-[11px] text-muted-foreground">No swarm formations recorded yet.</div>
				) : (
					history.map((f) => (
						<div className="flex items-center justify-between gap-2 rounded border border-border/40 p-2" key={f.id}>
							<div className="min-w-0">
								<div className="font-medium truncate">{f.objective ?? f.id}</div>
								<div className="text-[10px] text-muted-foreground">
									{f.id} · {f.status ?? "unknown"}
								</div>
							</div>
							<div className="flex flex-wrap gap-1 shrink-0">
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									onClick={() => void handleInspect(f.id)}
									type="button">
									Inspect
								</button>
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									data-testid={`swarm-stream-${f.id}`}
									onClick={() => void handleStream(f)}
									type="button">
									Stream
								</button>
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									data-testid={`swarm-reconcile-${f.id}`}
									onClick={() => void handleReconcile(f.id)}
									type="button">
									Reconcile
								</button>
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									data-testid={`swarm-resume-${f.id}`}
									onClick={() => void handleResume(f.id)}
									type="button">
									Resume
								</button>
							</div>
						</div>
					))
				)}
			</div>

			{selectedStatus && (
				<pre
					className="max-h-40 overflow-auto rounded border border-border/40 p-2 text-[10px] font-mono whitespace-pre-wrap"
					data-testid="swarm-status-output">
					{selectedStatus}
				</pre>
			)}
		</div>
	)
}
