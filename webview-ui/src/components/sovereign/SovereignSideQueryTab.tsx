/** [LAYER: UI] */
import { StringArrayRequest, StringRequest } from "@shared/proto/dietcode/common"
import { useState } from "react"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { safeParseRuntimeJson } from "./types"
import { useMountedRef } from "./useMountedRef"

interface SpiderFinding {
	rule?: string
	code?: string
	severity?: string
	file?: string
	line?: number
	message?: string
}

export const SovereignSideQueryTab = () => {
	const mountedRef = useMountedRef()
	const [question, setQuestion] = useState("")
	const [answer, setAnswer] = useState<string | null>(null)
	const [spiderSummary, setSpiderSummary] = useState<string | null>(null)
	const [findings, setFindings] = useState<SpiderFinding[]>([])

	const handleAsk = async () => {
		if (!question.trim()) return
		const res = await RuntimeServiceClient.sideQuery(StringRequest.create({ value: question.trim() }))
		if (!mountedRef.current) return
		const data = safeParseRuntimeJson<{ response?: string }>(res, {})
		setAnswer(data.response ?? (res.error || "No response"))
	}

	const handleSpider = async () => {
		const res = await RuntimeServiceClient.runSpiderCheck(StringArrayRequest.create({ value: [] }))
		if (!mountedRef.current) return
		const data = safeParseRuntimeJson<{ summary?: string; outcome?: string; findings?: SpiderFinding[] }>(res, {})
		setSpiderSummary(data.summary ?? data.outcome ?? "completed")
		setFindings(Array.isArray(data.findings) ? data.findings : [])
	}

	return (
		<div className="flex flex-col gap-3 text-xs" data-testid="studio-sidequery-tab">
			<section className="flex flex-col gap-1.5 rounded border border-border/40 p-2.5">
				<div className="font-medium text-foreground">Side Query (Read-Only)</div>
				<div className="flex gap-1.5">
					<input
						className="flex-1 rounded border border-border/50 bg-background px-2 py-1 text-xs"
						data-testid="sidequery-input"
						onChange={(e) => setQuestion(e.target.value)}
						placeholder="Ask without interrupting the active turn..."
						value={question}
					/>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="sidequery-submit-btn"
						onClick={() => void handleAsk()}
						type="button">
						Ask
					</button>
				</div>
				{answer !== null && (
					<div className="rounded border border-border/30 bg-background/60 p-2 text-[11px] whitespace-pre-wrap" data-testid="sidequery-answer">
						{answer}
					</div>
				)}
			</section>

			<section className="flex flex-col gap-1.5 rounded border border-border/40 p-2.5">
				<div className="flex items-center justify-between">
					<span className="font-medium text-foreground">Spider / MEOW-JOY Audit</span>
					<button
						className="rounded border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/20 cursor-pointer"
						data-testid="studio-spider-run-btn"
						onClick={() => void handleSpider()}
						type="button">
						Run Audit
					</button>
				</div>
				{spiderSummary && <div className="text-[11px] text-muted-foreground">{spiderSummary}</div>}
				{findings.map((f, i) => (
					<div className="rounded border border-border/30 px-2 py-1 text-[11px]" key={`${f.rule ?? f.code ?? "spi"}-${i}`}>
						<span className="font-medium">
							[{f.severity ?? "info"}] {f.rule ?? f.code ?? "SPIDER"}
						</span>{" "}
						{f.file ? `(${f.file}${f.line ? `:${f.line}` : ""}) ` : ""}— {f.message ?? ""}
					</div>
				))}
			</section>
		</div>
	)
}
