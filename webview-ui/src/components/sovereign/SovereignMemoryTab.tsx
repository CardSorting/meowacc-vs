/** [LAYER: UI] */
import { EmptyRequest, StringRequest } from "@shared/proto/dietcode/common"
import { MemoryWriteRequest } from "@shared/proto/dietcode/runtime"
import { useCallback, useEffect, useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface MemoryEntry {
	key: string
	content?: string
}

export const SovereignMemoryTab = () => {
	const mountedRef = useMountedRef()
	const [keys, setKeys] = useState<string[]>([])
	const [keyInput, setKeyInput] = useState("")
	const [contentInput, setContentInput] = useState("")
	const [statusMsg, setStatusMsg] = useState<string | null>(null)

	const load = useCallback(async () => {
		const res = await RuntimeServiceClient.listMemory(EmptyRequest.create({}))
		if (!mountedRef.current) return
		const data = safeParseRuntimeJson<{ entries?: Array<string | MemoryEntry>; keys?: string[] }>(res, {})
		const raw = data.keys ?? data.entries ?? []
		setKeys(raw.map((item) => (typeof item === "string" ? item : item.key)).filter(Boolean))
	}, [mountedRef])

	useEffect(() => {
		void load()
	}, [load])

	const handleSelectKey = async (k: string) => {
		setKeyInput(k)
		const res = await RuntimeServiceClient.readMemory(StringRequest.create({ value: k }))
		if (!mountedRef.current) return
		const data = safeParseRuntimeJson<{ entry?: { value?: string; content?: string }; content?: string; value?: string }>(
			res,
			{},
		)
		setContentInput(data.entry?.value ?? data.entry?.content ?? data.content ?? data.value ?? "")
	}

	const handleSave = async () => {
		const trimmed = keyInput.trim()
		if (!trimmed) return
		await RuntimeServiceClient.writeMemory(MemoryWriteRequest.create({ key: trimmed, content: contentInput }))
		if (!mountedRef.current) return
		setStatusMsg(`Saved memory "${trimmed}"`)
		await load()
	}

	const handleDelete = async (k: string) => {
		await RuntimeServiceClient.removeMemory(StringRequest.create({ value: k }))
		if (!mountedRef.current) return
		if (keyInput === k) {
			setKeyInput("")
			setContentInput("")
		}
		setStatusMsg(`Removed memory "${k}"`)
		await load()
	}

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-memory-tab">
			<div className="font-medium text-foreground">Memory Vault</div>
			{statusMsg && <div className="rounded bg-accent/20 px-2 py-1 text-[11px]">{statusMsg}</div>}

			<div className="flex flex-col gap-1.5 rounded border border-border/40 p-2">
				<input
					className="rounded border border-border/50 bg-background px-2 py-1 text-xs"
					data-testid="memory-key-input"
					onChange={(e) => setKeyInput(e.target.value)}
					placeholder="Memory key (e.g. architecture-notes)"
					value={keyInput}
				/>
				<textarea
					className="min-h-20 rounded border border-border/50 bg-background px-2 py-1 text-xs"
					data-testid="memory-content-input"
					onChange={(e) => setContentInput(e.target.value)}
					placeholder="Memory content..."
					value={contentInput}
				/>
				<div className="flex gap-1.5">
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="memory-save-btn"
						onClick={() => void handleSave()}
						type="button">
						Save Entry
					</button>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				{keys.length === 0 ? (
					<div className="text-[11px] text-muted-foreground">No memory keys stored.</div>
				) : (
					keys.map((k) => (
						<div className="flex items-center justify-between gap-2 rounded border border-border/40 px-2 py-1" key={k}>
							<button
								className="bg-transparent border-0 text-left text-[11px] text-foreground hover:underline cursor-pointer truncate"
								data-testid={`memory-item-${k}`}
								onClick={() => void handleSelectKey(k)}
								type="button">
								{k}
							</button>
							<button
								className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] hover:bg-accent/20 cursor-pointer"
								data-testid={`memory-delete-${k}`}
								onClick={() => void handleDelete(k)}
								type="button">
								Delete
							</button>
						</div>
					))
				)}
			</div>
		</div>
	)
}
