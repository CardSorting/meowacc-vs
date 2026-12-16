/** [LAYER: UI] */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { RuntimeEventMessage } from "@shared/proto/dietcode/runtime"
import { RuntimeServiceClient } from "@/services/grpc-client"
import { SovereignRuntimeBar } from "./SovereignRuntimeBar"

describe("SovereignRuntimeBar", () => {
	beforeEach(() => {
		vi.restoreAllMocks()
	})

	it("hydrates runtime health, cycles posture, triggers undo, omits compact/spider/studio buttons, and syncs live push events", async () => {
		let eventHandler: ((ev: RuntimeEventMessage) => void) | undefined

		vi.spyOn(RuntimeServiceClient, "getRuntimeHealth").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ running: true, posture: "plan", version: "1.1.0" }),
		})
		vi.spyOn(RuntimeServiceClient, "subscribeToRuntimeEvents").mockImplementation((_req, callbacks) => {
			eventHandler = callbacks.onResponse
			return () => {}
		})
		const stepSpy = vi.spyOn(RuntimeServiceClient, "stepPosture").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ posture: "auto_review" }),
		})
		const undoSpy = vi.spyOn(RuntimeServiceClient, "undoLastTurn").mockResolvedValue({
			ok: true,
			json: JSON.stringify({ restoredCount: 1 }),
		})

		render(<SovereignRuntimeBar />)

		await waitFor(() => {
			expect(screen.getByTestId("runtime-posture-btn")).toHaveTextContent("Plan")
		})
		expect(screen.getByTestId("runtime-health-dot")).toHaveAttribute("aria-label", "Runtime connected")
		expect(screen.getByTestId("runtime-health-dot")).toHaveAttribute("title", "heav3ns-micro v1.1.0 connected")
		expect(screen.queryByTestId("runtime-compact-btn")).not.toBeInTheDocument()
		expect(screen.queryByTestId("runtime-spider-btn")).not.toBeInTheDocument()
		expect(screen.queryByTestId("runtime-studio-btn")).not.toBeInTheDocument()
		expect(screen.queryByTestId("runtime-telemetry-pill")).not.toBeInTheDocument()

		fireEvent.click(screen.getByTestId("runtime-posture-btn"))
		await waitFor(() => {
			expect(stepSpy).toHaveBeenCalledTimes(1)
			expect(screen.getByTestId("runtime-posture-btn")).toHaveTextContent("Auto-Review")
		})

		fireEvent.click(screen.getByTestId("runtime-undo-btn"))
		await waitFor(() => {
			expect(undoSpy).toHaveBeenCalledTimes(1)
			expect(screen.getByTestId("runtime-feedback")).toHaveTextContent("Undid 1 file(s)")
		})

		act(() => {
			eventHandler?.(RuntimeEventMessage.create({ eventType: "posture.changed", payloadJson: JSON.stringify({ posture: "full_access" }) }))
		})

		expect(screen.getByTestId("runtime-posture-btn")).toHaveTextContent("Full Access")

		act(() => {
			eventHandler?.(RuntimeEventMessage.create({ eventType: "runtime.exited", payloadJson: "{}" }))
		})
		expect(screen.getByTestId("runtime-reconnect-btn")).toBeInTheDocument()

		const snapSpy = vi.spyOn(RuntimeServiceClient, "getRuntimeSnapshot").mockResolvedValue({ ok: true, json: "{}" })
		fireEvent.click(screen.getByTestId("runtime-reconnect-btn"))
		await waitFor(() => {
			expect(snapSpy).toHaveBeenCalledTimes(1)
			expect(screen.getByTestId("runtime-feedback")).toHaveTextContent("Reconnected")
		})

		const cancelAllSpy = vi.spyOn(RuntimeServiceClient, "cancelAllTasks").mockResolvedValue({ ok: true, json: "{}" })
		act(() => {
			eventHandler?.(RuntimeEventMessage.create({ eventType: "run.state", payloadJson: JSON.stringify({ id: "r1", state: "running" }) }))
			eventHandler?.(RuntimeEventMessage.create({ eventType: "run.state", payloadJson: JSON.stringify({ id: "r2", state: "queued" }) }))
		})
		expect(screen.getByTestId("runtime-stop-all-btn")).toHaveTextContent("Stop All (1+1q)")
		fireEvent.click(screen.getByTestId("runtime-stop-all-btn"))
		await waitFor(() => {
			expect(cancelAllSpy).toHaveBeenCalledTimes(1)
			expect(screen.getByTestId("runtime-feedback")).toHaveTextContent("Cancelled all")
		})
	})
})
