/** [LAYER: UI] */
import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { MEOWACC_URLS } from "@/constants"
import { UiServiceClient } from "@/services/grpc-client"
import AboutSection from "./AboutSection"

vi.mock("@/services/grpc-client", () => ({
	UiServiceClient: {
		openUrl: vi.fn().mockResolvedValue({}),
	},
}))

describe("AboutSection", () => {
	const renderHeader = (tabId: string) => <div data-testid={`header-${tabId}`}>About MEOWACC</div>

	beforeEach(() => {
		vi.mocked(UiServiceClient.openUrl).mockClear()
	})

	it("presents MEOWACC-VS Classic and upsells MEOWACC Native & flat org plans with zero legacy dietcode links", () => {
		const { container } = render(<AboutSection renderSectionHeader={renderHeader} version="0.1.10" />)

		expect(screen.getByTestId("about-classic-card")).toHaveTextContent("MEOWACC-VS Classic")
		expect(screen.getByTestId("about-classic-card")).toHaveTextContent("v0.1.10")
		expect(screen.getByTestId("about-native-upsell-card")).toHaveTextContent("$8/mo")
		expect(container).not.toHaveTextContent(/dietcode\.bot/i)
		expect(container.querySelector("button button")).toBeNull()
	})

	it("routes Native upsell CTAs and all platform links to meowacc.com via UiServiceClient.openUrl", () => {
		render(<AboutSection renderSectionHeader={renderHeader} version="0.1.10" />)
		const openUrlSpy = vi.mocked(UiServiceClient.openUrl)

		fireEvent.click(screen.getByTestId("about-explore-native-btn"))
		expect(openUrlSpy).toHaveBeenCalledWith(expect.objectContaining({ value: MEOWACC_URLS.CODE }))

		fireEvent.click(screen.getByTestId("about-get-native-btn"))
		expect(openUrlSpy).toHaveBeenCalledWith(expect.objectContaining({ value: MEOWACC_URLS.NATIVE_SIGNUP }))

		fireEvent.click(screen.getByTestId("about-compare-pricing-btn"))
		expect(openUrlSpy).toHaveBeenCalledWith(expect.objectContaining({ value: MEOWACC_URLS.PRICING }))

		const linksContainer = screen.getByTestId("about-meowacc-links")
		const links = linksContainer.querySelectorAll("a")
		expect(links.length).toBeGreaterThanOrEqual(6)
		for (const anchor of links) {
			expect(anchor.getAttribute("href")).toMatch(/^https:\/\/meowacc\.com\//)
		}

		fireEvent.click(screen.getByRole("link", { name: /CreditWatch/i }))
		expect(openUrlSpy).toHaveBeenCalledWith(expect.objectContaining({ value: MEOWACC_URLS.CREDITWATCH }))
	})
})
