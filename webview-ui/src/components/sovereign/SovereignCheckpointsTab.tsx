/** [LAYER: UI] */
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { CheckpointFlagRequest } from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface CheckpointItem {
	id: string
	label?: string
	files?: number
	flagged?: boolean
}

export const SovereignCheckpointsTab = () => {
	const mountedRef = useMountedRef()
	const [checkpoints, setCheckpoints] = useState<CheckpointItem[]>([])
	const [previewDiff, setPreviewDiff] = useState<string | null>(null)
	const [statusMsg, setStatusMsg] = useState<string | null>(null)

	const load = useCallback(async () => {
		const res = await RuntimeServiceClient.listCheckpoints(EmptyRequest.create({}))
		if (!mountedRef.current) return
		const data = safeParseRuntimeJson<{ checkpoints?: CheckpointItem[] }>(res, {})
		setCheckpoints(Array.isArray(data.checkpoints) ? data.checkpoints : [])
	}, [mountedRef])

	useEffect(() => {
		void load()
	}, [load])

	const handlePreview = async (id: string) => {
		const res = await RuntimeServiceClient.previewCheckpoint(StringRequest.create({ value: id }))
		if (!mountedRef.current) return
		const data = safeParseRuntimeJson<{ diff?: string }>(res, {})
		setPreviewDiff(data.diff?.trim() || "No file changes recorded for this checkpoint.")
	}

	const handleFlag = async (cp: CheckpointItem) => {
		await RuntimeServiceClient.flagCheckpoint(
			CheckpointFlagRequest.create({ checkpointId: cp.id, flagged: !cp.flagged }),
		)
		if (!mountedRef.current) return
		setStatusMsg(`${cp.flagged ? "Unflagged" : "Flagged"} ${cp.id}`)
		await load()
	}

	const handleRestore = async (id: string) => {
		const res = await RuntimeServiceClient.restoreCheckpoint(StringRequest.create({ value: id }))
		if (!mountedRef.current) return
		setStatusMsg(res.ok ? `Restored checkpoint ${id}` : res.error || "Restore failed")
		await load()
	}

	const handleUndo = async () => {
		const res = await RuntimeServiceClient.undoLastTurn(EmptyRequest.create({}))
		if (!mountedRef.current) return
		setStatusMsg(res.ok ? "Undid last turn" : res.error || "Undo failed")
		await load()
	}

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-checkpoints-tab">
			<div className="flex items-center justify-between">
				<span className="font-medium text-foreground">REWIND Checkpoints</span>
				<button
					className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
					onClick={() => void handleUndo()}
					type="button">
					Undo Last Turn
				</button>
			</div>

			{statusMsg && (
				<div className="rounded bg-accent/20 px-2 py-1 text-[11px]" data-testid="checkpoint-status-msg">
					{statusMsg}
				</div>
			)}

			{checkpoints.length === 0 ? (
				<div className="text-[11px] text-muted-foreground">No checkpoints recorded yet.</div>
			) : (
				<div className="flex flex-col gap-1.5">
					{checkpoints.map((cp) => (
						<div className="flex items-center justify-between gap-2 rounded border border-border/40 p-2" key={cp.id}>
							<div className="min-w-0">
								<div className="font-medium truncate">
									{cp.label ?? cp.id} {cp.flagged ? "★" : ""}
								</div>
								<div className="text-[10px] text-muted-foreground">
									{cp.id} · {cp.files ?? 0} file(s)
								</div>
							</div>
							<div className="flex items-center gap-1 shrink-0">
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									data-testid={`cp-preview-${cp.id}`}
									onClick={() => void handlePreview(cp.id)}
									type="button">
									Preview
								</button>
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									data-testid={`cp-flag-${cp.id}`}
									onClick={() => void handleFlag(cp)}
									type="button">
									{cp.flagged ? "Unflag" : "Flag"}
								</button>
								<button
									className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
									data-testid={`cp-restore-${cp.id}`}
									onClick={() => void handleRestore(cp.id)}
									type="button">
									Restore
								</button>
							</div>
						</div>
					))}
				</div>
			)}

			{previewDiff !== null && (
				<pre
					className="max-h-48 overflow-auto rounded border border-border/40 bg-background/60 p-2 text-[10px] font-mono whitespace-pre-wrap"
					data-testid="checkpoint-preview-diff">
					{previewDiff}
				</pre>
			)}
		</div>
	)
}
