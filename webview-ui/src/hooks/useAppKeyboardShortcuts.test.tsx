/** [LAYER: UI] */
import { fireEvent, render } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { useAppKeyboardShortcuts } from "./useAppKeyboardShortcuts"

function Harness(props: Parameters<typeof useAppKeyboardShortcuts>[0]) {
	useAppKeyboardShortcuts(props)
	return <input data-testid="test-input" defaultValue="" />
}

function makeBaseProps(overrides: Partial<Parameters<typeof useAppKeyboardShortcuts>[0]> = {}) {
	return {
		showOnboarding: false,
		showSettings: false,
		showMcp: false,
		showAccount: false,
		showWorktrees: false,
		showHistory: false,
		hideOnboarding: vi.fn(),
		hideSettings: vi.fn(),
		closeMcpView: vi.fn(),
		hideAccount: vi.fn(),
		hideWorktrees: vi.fn(),
		hideHistory: vi.fn(),
		navigateToSettings: vi.fn(),
		navigateToHistory: vi.fn(),
		...overrides,
	}
}

describe("useAppKeyboardShortcuts", () => {
	it("closes onboarding on Escape and blocks Cmd+, from stacking Settings over onboarding", () => {
		const props = makeBaseProps({ showOnboarding: true })
		render(<Harness {...props} />)

		fireEvent.keyDown(window, { key: ",", metaKey: true })
		expect(props.navigateToSettings).not.toHaveBeenCalled()

		fireEvent.keyDown(window, { key: "Escape" })
		expect(props.hideOnboarding).toHaveBeenCalledTimes(1)
	})

	it("does not hijack Escape when a populated input is focused during onboarding", () => {
		const props = makeBaseProps({ showOnboarding: true })
		const { getByTestId } = render(<Harness {...props} />)
		const input = getByTestId("test-input") as HTMLInputElement
		input.value = "sk-ant-123"

		fireEvent.keyDown(input, { key: "Escape" })
		expect(props.hideOnboarding).not.toHaveBeenCalled()
	})
})
