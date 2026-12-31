/** [LAYER: UI] */
import { StringRequest } from "@shared/proto/dietcode/common"
import { ArrowUpRight, Check, ExternalLink, Layers, Sparkles } from "lucide-react"
import { useCallback } from "react"
import { LumiOrbPaths } from "@/assets/LumiOrbIcon"
import { Button } from "@/components/ui/button"
import { MEOWACC_URLS } from "@/constants"
import { UiServiceClient } from "@/services/grpc-client"
import Section from "../Section"

interface AboutSectionProps {
	version: string
	renderSectionHeader: (tabId: string) => JSX.Element | null
}

const NATIVE_HIGHLIGHTS = [
	"Signed, notarized Swift/AppKit macOS 14+ cockpit — zero Electron overhead",
	"Up to 32 concurrent workspaces, Agent Swarm (Legion) & all 5 execution postures",
	"Double-Wrapped Computer Use, Projects, Bots, Window Overlay & Sparkle auto-updates",
	"Shared .heav3ns workspace history & live MEOW/ACC telemetry sync — zero subscription tiers",
] as const

const PLATFORM_LINKS: ReadonlyArray<{ label: string; description: string; href: string }> = [
	{ label: "meowacc.com", description: "Live Tokenomics & Market Cap", href: MEOWACC_URLS.HOME },
	{ label: "MEOWACC Native (MA-001)", description: "macOS Cockpit & Release Evidence", href: MEOWACC_URLS.CODE },
	{ label: "Connect Hub (MCP)", description: "1-Click MCP Sync & Diagnostics", href: MEOWACC_URLS.CONNECT },
	{ label: "Usage & Insights", description: "Personal Sessions, Tokens & Error Triage", href: MEOWACC_URLS.INSIGHTS },
	{ label: "Studio Releases", description: "MEOW/ACC Publishing Catalog", href: MEOWACC_URLS.RELEASES },
	{ label: "65+ Providers", description: "Exchange Trust & Velocity Scores", href: MEOWACC_URLS.PROVIDERS },
	{ label: "CreditWatch", description: "Provider Ratings & Drift Surveillance", href: MEOWACC_URLS.CREDITWATCH },
	{ label: "Methodology", description: "Verified Cap & Zero-PII Receipts", href: MEOWACC_URLS.METHODOLOGY },
	{ label: "Privacy Policy", description: "Zero-PII Telemetry Firewall", href: MEOWACC_URLS.PRIVACY },
]

const AboutSection = ({ version, renderSectionHeader }: AboutSectionProps) => {
	const openMeowAccUrl = useCallback((url: string) => {
		void UiServiceClient.openUrl(StringRequest.create({ value: url })).catch(() => undefined)
	}, [])

	const handleLinkClick = useCallback(
		(event: React.MouseEvent<HTMLAnchorElement>, url: string) => {
			event.preventDefault()
			openMeowAccUrl(url)
		},
		[openMeowAccUrl],
	)

	return (
		<div>
			{renderSectionHeader("about")}
			<Section className="pb-6">
				<div className="flex flex-col gap-3 px-2 sm:px-3">
					{/* Current VS Code Edition (MA-002 Classic) */}
					<div
						className="rounded-xl border border-border-panel bg-input-background/30 p-3.5 flex flex-col gap-2.5"
						data-testid="about-classic-card">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<div className="flex items-center gap-2.5 min-w-0">
								<svg aria-hidden className="size-8 shrink-0" fill="none" viewBox="0 0 100 100">
									<LumiOrbPaths accentColor="#6bb5c9" coreColor="var(--vscode-icon-foreground)" />
								</svg>
								<div className="min-w-0">
									<h3 className="m-0 text-sm font-semibold text-foreground leading-tight">
										MEOWACC-VS Classic <span className="font-mono text-xs font-normal text-description">v{version}</span>
									</h3>
									<div className="text-[11px] text-description">
										MA-002 · VS Code &amp; CLI · Published by MEOW/ACC
									</div>
								</div>
							</div>
							<span className="shrink-0 rounded-full border border-border-panel bg-background/70 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
								Open Access · 0% Markup
							</span>
						</div>

						<p className="m-0 line-clamp-none text-xs text-foreground/90 leading-relaxed">
							Open Access in VS Code, powered by the <strong>HEAV3NS-MICRO</strong> Rust engine and LUMI sidebar —
							with all 5 postures, Agent Swarm, Critical Review, REWIND checkpoints, live MEOW/ACC cloud sync, and 0%
							BYOK markup across 65+ providers.
						</p>

						<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
							<a
								className="inline-flex items-center gap-1 text-link hover:text-link-hover hover:underline"
								href={MEOWACC_URLS.HOME}
								onClick={(e) => handleLinkClick(e, MEOWACC_URLS.HOME)}>
								meowacc.com
								<ExternalLink aria-hidden className="size-3" />
							</a>
							<a
								className="inline-flex items-center gap-1 text-link hover:text-link-hover hover:underline"
								href={MEOWACC_URLS.RELEASES}
								onClick={(e) => handleLinkClick(e, MEOWACC_URLS.RELEASES)}>
								Studio Releases
								<ExternalLink aria-hidden className="size-3" />
							</a>
							<a
								className="inline-flex items-center gap-1 text-link hover:text-link-hover hover:underline"
								href={MEOWACC_URLS.HARNESSES}
								onClick={(e) => handleLinkClick(e, MEOWACC_URLS.HARNESSES)}>
								MCP &amp; Harnesses
								<ExternalLink aria-hidden className="size-3" />
							</a>
						</div>
					</div>

					{/* Companion Native macOS Cockpit (MA-001) */}
					<div
						className="rounded-xl border border-lumi/45 bg-lumi/10 p-3.5 flex flex-col gap-3"
						data-testid="about-native-upsell-card">
						<div className="flex flex-wrap items-start justify-between gap-2">
							<div className="flex items-center gap-2 min-w-0">
								<Sparkles aria-hidden className="size-4 shrink-0 text-lumi-cyan" />
								<div>
									<h3 className="m-0 text-sm font-semibold text-foreground leading-tight">
										Pair with MEOWACC Native (macOS)
									</h3>
									<div className="text-[11px] text-description">
										MA-001 · Two doors, one Rust engine
									</div>
								</div>
							</div>
							<div className="text-right shrink-0">
								<div className="text-sm font-semibold text-foreground leading-tight">Open Access</div>
								<div className="text-[10px] text-description">All features unlocked</div>
							</div>
						</div>

						<p className="m-0 line-clamp-none text-xs text-foreground/90 leading-relaxed">
							Move seamlessly between VS Code and the signed Swift/AppKit macOS cockpit — every MEOW/ACC account
							includes full access with zero subscription tiers, shared <code>.heav3ns</code> history, and 0% token
							markup.
						</p>

						<ul className="m-0 list-none p-0 flex flex-col gap-1.5">
							{NATIVE_HIGHLIGHTS.map((item) => (
								<li className="flex items-start gap-2 text-xs text-foreground/90 leading-snug" key={item}>
									<Check aria-hidden className="size-3.5 shrink-0 text-lumi-cyan mt-0.5" />
									<span>{item}</span>
								</li>
							))}
						</ul>

						<div className="flex flex-wrap items-center gap-2 pt-0.5">
							<Button
								data-testid="about-explore-native-btn"
								onClick={() => openMeowAccUrl(MEOWACC_URLS.CODE)}
								size="sm"
								type="button"
								variant="default">
								Explore Native Mac
								<ArrowUpRight aria-hidden className="size-3.5" />
							</Button>
							<Button
								data-testid="about-get-native-btn"
								onClick={() => openMeowAccUrl(MEOWACC_URLS.SIGNUP)}
								size="sm"
								type="button"
								variant="secondary">
								Create Free Account
								<ExternalLink aria-hidden className="size-3" />
							</Button>
						</div>
					</div>

					{/* Open Access Capabilities */}
					<div className="rounded-xl border border-border-panel bg-input-background/20 p-3.5 flex flex-col gap-2.5">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<div className="flex items-center gap-2">
								<Layers aria-hidden className="size-4 shrink-0 text-description" />
								<h3 className="m-0 text-xs font-semibold text-foreground">
									Open Access · Zero Subscription Tiers (0% BYOK Markup)
								</h3>
							</div>
							<button
								className="inline-flex items-center gap-1 text-[11px] font-medium text-link hover:text-link-hover hover:underline bg-transparent border-0 p-0 cursor-pointer"
								data-testid="about-connect-hub-btn"
								onClick={() => openMeowAccUrl(MEOWACC_URLS.CONNECT)}
								type="button">
								Open MCP Connect Hub on meowacc.com
								<ArrowUpRight aria-hidden className="size-3" />
							</button>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
							<div className="rounded-lg border border-border-panel/70 bg-background/60 p-2.5 flex flex-col gap-1">
								<div className="flex items-baseline justify-between gap-2">
									<span className="text-xs font-semibold text-foreground">Full Agent Capabilities</span>
									<span className="text-xs font-semibold text-foreground">Included</span>
								</div>
								<p className="m-0 line-clamp-none text-[11px] text-description leading-snug">
									All 5 execution postures, Agent Swarm (Legion), Critical Review, Projects, Bots, and Window Overlay
									across up to 32 concurrent workspaces.
								</p>
							</div>

							<div className="rounded-lg border border-border-panel/70 bg-background/60 p-2.5 flex flex-col gap-1">
								<div className="flex items-baseline justify-between gap-2">
									<span className="text-xs font-semibold text-foreground">Team Workspaces &amp; FinOps</span>
									<span className="text-xs font-semibold text-foreground">Up to 250 seats</span>
								</div>
								<p className="m-0 line-clamp-none text-[11px] text-description leading-snug">
									Pro Desk live rankings, CreditWatch ratings, personal usage insights, and optional SHA-256 quarterly
									OPEX statements with zero per-seat tax.
								</p>
							</div>
						</div>
					</div>

					{/* MEOW/ACC Routing Directory */}
					<div
						className="rounded-xl border border-border-panel bg-input-background/20 p-3.5 flex flex-col gap-2"
						data-testid="about-meowacc-links">
						<h3 className="m-0 text-xs font-semibold text-foreground">MEOW/ACC Platform &amp; Resources</h3>
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
							{PLATFORM_LINKS.map((item) => (
								<a
									className="flex items-center justify-between gap-2 rounded-lg border border-border-panel/50 bg-background/40 px-2.5 py-2 text-left no-underline hover:border-border hover:bg-list-hover transition-colors"
									href={item.href}
									key={item.href}
									onClick={(e) => handleLinkClick(e, item.href)}>
									<span className="min-w-0">
										<span className="block text-xs font-medium text-foreground truncate">{item.label}</span>
										<span className="block text-[10px] text-description truncate">{item.description}</span>
									</span>
									<ExternalLink aria-hidden className="size-3 shrink-0 text-description" />
								</a>
							))}
						</div>
					</div>
				</div>
			</Section>
		</div>
	)
}

export default AboutSection
