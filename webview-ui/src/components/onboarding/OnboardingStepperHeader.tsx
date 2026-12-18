/** [LAYER: UI] */
import { Check, Sparkles } from "lucide-react"
import type React from "react"
import { useCallback, useRef } from "react"
import { Button } from "@/components/ui/button"
import type { OnboardingStep } from "./onboardingTypes"

interface OnboardingStepperHeaderProps {
	step: OnboardingStep
	setStep: (step: OnboardingStep) => void
	runtimeRunning: boolean
	routeConfigured: boolean
	busy: boolean
	onSkip: () => void
}

const STEPS: ReadonlyArray<{ id: OnboardingStep; label: string; shortLabel: string }> = [
	{ id: 1, label: "Runtime", shortLabel: "Runtime" },
	{ id: 2, label: "Intelligence", shortLabel: "Models" },
	{ id: 3, label: "Safety & Finish", shortLabel: "Finish" },
]

export function OnboardingStepperHeader({
	step,
	setStep,
	runtimeRunning,
	routeConfigured,
	busy,
	onSkip,
}: OnboardingStepperHeaderProps) {
	const tabListRef = useRef<HTMLDivElement | null>(null)

	const handleStepperKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			let nextStep: OnboardingStep | null = null
			if (event.key === "ArrowRight") {
				nextStep = step === 3 ? 1 : ((step + 1) as OnboardingStep)
			} else if (event.key === "ArrowLeft") {
				nextStep = step === 1 ? 3 : ((step - 1) as OnboardingStep)
			} else if (event.key === "Home") {
				nextStep = 1
			} else if (event.key === "End") {
				nextStep = 3
			}
			if (nextStep !== null) {
				event.preventDefault()
				setStep(nextStep)
				const nextBtn = tabListRef.current?.querySelector<HTMLButtonElement>(`[data-testid="onboarding-step-${nextStep}"]`)
				nextBtn?.focus()
			}
		},
		[setStep, step],
	)

	const isStepComplete = (id: OnboardingStep) => {
		if (id === 1) return runtimeRunning && step > 1
		if (id === 2) return routeConfigured && step > 2
		return false
	}

	const progressPercent = step === 1 ? 33 : step === 2 ? 66 : 100

	return (
		<header className="shrink-0 border-b border-border-panel bg-background px-4 pt-3.5 pb-3">
			<div className="max-w-xl w-full mx-auto flex flex-col gap-3">
				<div className="flex items-start justify-between gap-3">
					<div className="flex items-center gap-2.5 min-w-0">
						<div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-lumi/15 text-lumi border border-lumi/30">
							<Sparkles aria-hidden className="size-3.5" />
						</div>
						<div className="min-w-0">
							<h1 className="m-0 text-sm font-semibold tracking-tight text-foreground truncate">
								Set up MEOWACC
							</h1>
							<p className="m-0 text-[11px] text-description leading-snug">
								Step {step} of 3 · Takes about a minute · Change anytime in Settings
							</p>
						</div>
					</div>
					<Button
						className="shrink-0 text-xs text-description hover:text-foreground"
						data-testid="onboarding-skip-btn"
						disabled={busy}
						onClick={onSkip}
						size="sm"
						variant="ghost">
						Skip for now
					</Button>
				</div>

				<div className="flex flex-col gap-1.5">
					<div
						aria-label="Setup steps"
						className="grid grid-cols-3 gap-1.5"
						onKeyDown={handleStepperKeyDown}
						ref={tabListRef}
						role="tablist">
						{STEPS.map((item) => {
							const active = step === item.id
							const completed = isStepComplete(item.id)
							return (
								<button
									aria-controls={`onboarding-panel-${item.id}`}
									aria-current={active ? "step" : undefined}
									aria-selected={active}
									className={`group flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors duration-150 cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border ${
										active
											? "border-lumi bg-lumi/12 text-foreground font-medium"
											: completed
												? "border-border-panel bg-input-background/40 text-foreground hover:border-lumi/50"
												: "border-border-panel/70 bg-transparent text-description hover:text-foreground hover:bg-list-hover"
									}`}
									data-testid={`onboarding-step-${item.id}`}
									key={item.id}
									onClick={() => setStep(item.id)}
									role="tab"
									tabIndex={active ? 0 : -1}
									type="button">
									<span
										className={`flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold transition-colors ${
											completed
												? "bg-success/20 text-success"
												: active
													? "bg-lumi text-lumi-foreground"
													: "bg-muted text-description"
										}`}>
										{completed ? <Check aria-hidden className="size-2.5" /> : item.id}
									</span>
									<span className="truncate hidden xs:inline">{item.label}</span>
									<span className="truncate xs:hidden">{item.shortLabel}</span>
								</button>
							)
						})}
					</div>
					<div aria-hidden className="h-0.5 w-full overflow-hidden rounded-full bg-border-panel/60">
						<div
							className="h-full rounded-full bg-lumi transition-all duration-200 ease-out"
							style={{ width: `${progressPercent}%` }}
						/>
					</div>
				</div>
			</div>
		</header>
	)
}
