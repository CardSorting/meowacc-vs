/** [LAYER: UI] */
import {
	COMPLETION_RESULT_CHANGES_FLAG,
	type DietCodeAskQuestion,
	type DietCodeAskUseMcpServer,
	type DietCodeMessage,
	type DietCodePlanModeResponse,
} from "@shared/ExtensionMessage"
import type { McpServer } from "@shared/mcp"
import type React from "react"
import { ActionCheckboxes } from "@/components/chat/ActionCheckboxes"
import { OptionsButtons } from "@/components/chat/OptionsButtons"
import { WithCopyButton } from "@/components/common/CopyButton"
import McpResourceRow from "@/components/mcp/configuration/tabs/installed/server-row/McpResourceRow"
import McpToolRow from "@/components/mcp/configuration/tabs/installed/server-row/McpToolRow"
import { Icon } from "@/components/ui/icons"
import { APPROVAL } from "@/copy/lumiVoice"
import { findMatchingResourceOrTemplate } from "@/utils/mcp"
import { safeJsonParse } from "@/utils/safeJson"
import CodeAccordian from "../common/CodeAccordian"
import { AlignmentGuard } from "./AlignmentGuard"
import { ClarificationHub } from "./ClarificationHub"
import { CompletionOutputRow } from "./CompletionOutputRow"
import ErrorRow from "./ErrorRow"
import { GroundingHeader } from "./GroundingHeader"
import { IntentDecomposition } from "./IntentDecomposition"
import { MarkdownRow } from "./MarkdownRow"
import NewTaskPreview from "./NewTaskPreview"
import { OutcomeMapper } from "./OutcomeMapper"
import PlanCompletionOutputRow from "./PlanCompletionOutputRow"
import { RedTeamAlerts } from "./RedTeamAlerts"
import ReportBugPreview from "./ReportBugPreview"

const HEADER_CLASSNAMES = "flex items-center gap-2.5 mb-3"
const ASK_PANEL_CLASSNAMES = "rounded-lg border border-description/10 bg-black/[0.02] dark:bg-white/[0.03] p-3.5 mb-1"
const InvisibleSpacer = () => <div aria-hidden className="h-px" />

interface ChatRowMcpServerViewProps {
	message: DietCodeMessage
	mcpServers: McpServer[]
	icon: JSX.Element | null
	title: JSX.Element | null
	handleToggle: () => void
}

export function ChatRowMcpServerView({ message, mcpServers, icon, title, handleToggle }: ChatRowMcpServerViewProps) {
			const useMcpServer = safeJsonParse<DietCodeAskUseMcpServer | null>(message.text, null)
			if (!useMcpServer) {
				return null
			}
			const server = mcpServers.find((server) => server.name === useMcpServer.serverName)
			return (
				<div>
					<div className={HEADER_CLASSNAMES}>
						{icon}
						{title}
					</div>

					<div className="bg-code rounded-xs py-2 px-2.5 mt-2">
						{useMcpServer.type === "access_mcp_resource" && (
							<McpResourceRow
								item={{
									...(findMatchingResourceOrTemplate(
										useMcpServer.uri || "",
										server?.resources,
										server?.resourceTemplates,
									) || {
										name: "",
										mimeType: "",
										description: "",
									}),
									uri: useMcpServer.uri || "",
								}}
							/>
						)}

						{useMcpServer.type === "use_mcp_tool" && (
							<div>
								<div onClick={(e) => e.stopPropagation()}>
									<McpToolRow
										serverName={useMcpServer.serverName}
										tool={{
											name: useMcpServer.toolName || "",
											description:
												server?.tools?.find((tool) => tool.name === useMcpServer.toolName)?.description ||
												"",
											autoApprove:
												server?.tools?.find((tool) => tool.name === useMcpServer.toolName)?.autoApprove ||
												false,
										}}
									/>
								</div>
								{useMcpServer.arguments && useMcpServer.arguments !== "{}" && (
									<div className="mt-2">
										<div className="mb-1 text-[10px] font-medium text-muted-foreground">Details</div>
										<CodeAccordian
											code={useMcpServer.arguments}
											isExpanded={true}
											language="json"
											onToggleExpand={handleToggle}
										/>
									</div>
								)}
							</div>
						)}
					</div>
				</div>
			)
}

interface ChatRowAskViewProps {
	message: DietCodeMessage
	contentRef: React.RefObject<HTMLDivElement>
	handleMouseUp: (event: React.MouseEvent<HTMLDivElement>) => void
	seeNewChangesDisabled: boolean
	setSeeNewChangesDisabled: React.Dispatch<React.SetStateAction<boolean>>
	selectedActions: string[]
	setSelectedActions: React.Dispatch<React.SetStateAction<string[]>>
	inputValue?: string
	icon: JSX.Element | null
	title: JSX.Element | null
	isLast: boolean
	lastModifiedMessage?: DietCodeMessage
}

export function ChatRowAskView({
	message,
	contentRef,
	handleMouseUp,
	seeNewChangesDisabled,
	setSeeNewChangesDisabled,
	selectedActions,
	setSelectedActions,
	inputValue,
	icon,
	title,
	isLast,
	lastModifiedMessage,
}: ChatRowAskViewProps) {
				switch (message.ask) {
					case "mistake_limit_reached":
						return <ErrorRow errorType="mistake_limit_reached" message={message} />
					case "completion_result":
						if (message.text) {
							const hasChanges = message.text.endsWith(COMPLETION_RESULT_CHANGES_FLAG) ?? false
							const text = hasChanges ? message.text.slice(0, -COMPLETION_RESULT_CHANGES_FLAG.length) : message.text
							return (
								<div onMouseUp={handleMouseUp} ref={contentRef}>
									<CompletionOutputRow
										auditMetadata={message.auditMetadata}
										completionReview={message.completionReview}
										headClassNames={HEADER_CLASSNAMES}
										messageTs={message.ts}
										partial={message.partial}
										seeNewChangesDisabled={seeNewChangesDisabled}
										setSeeNewChangesDisabled={setSeeNewChangesDisabled}
										showActionRow={message.partial !== true && hasChanges}
										text={text || ""}
									/>
								</div>
							)
						}
						// Virtuoso cannot handle zero-height items; render a spacer instead of null
						return <InvisibleSpacer />
					case "followup":
						let question: string | undefined
						let options: string[] | undefined
						let selected: string | undefined
						let actions: DietCodeAskQuestion["actions"] | undefined
						let confidenceScore: number | undefined
						let ambiguityReasoning: string | undefined
						let verifiedEntities: string[] | undefined
						let risks: DietCodeAskQuestion["risks"] | undefined
						let intentDecomposition: DietCodeAskQuestion["intentDecomposition"] | undefined
						let constraints: string[] | undefined
						let constraintExplanations: Record<string, string> | undefined
						let architecturalLayers: DietCodeAskQuestion["architecturalLayers"] | undefined
						let policyCompliance: DietCodeAskQuestion["policyCompliance"] | undefined
						let outcomeMapping: DietCodeAskQuestion["outcomeMapping"] | undefined
						let adversarialCritique: DietCodeAskQuestion["adversarialCritique"] | undefined
						let interactiveClarifications: DietCodeAskQuestion["interactiveClarifications"] | undefined
						let swarmConsensus: DietCodeAskQuestion["swarmConsensus"] | undefined
						try {
							const parsedMessage = JSON.parse(message.text || "{}") as DietCodeAskQuestion
							question = parsedMessage.question
							options = parsedMessage.options
							selected = parsedMessage.selected
							actions = parsedMessage.actions
							confidenceScore = parsedMessage.confidenceScore
							ambiguityReasoning = parsedMessage.ambiguityReasoning
							verifiedEntities = parsedMessage.verifiedEntities
							risks = parsedMessage.risks
							intentDecomposition = parsedMessage.intentDecomposition
							constraints = parsedMessage.constraints
							constraintExplanations = parsedMessage.constraintExplanations
							architecturalLayers = parsedMessage.architecturalLayers
							policyCompliance = parsedMessage.policyCompliance
							outcomeMapping = parsedMessage.outcomeMapping
							adversarialCritique = parsedMessage.adversarialCritique
							interactiveClarifications = parsedMessage.interactiveClarifications
							swarmConsensus = parsedMessage.swarmConsensus
						} catch (_e) {
							// legacy messages would pass question directly
							question = message.text
						}

						return (
							<div>
								{title && (
									<div className={HEADER_CLASSNAMES}>
										{icon}
										{title}
									</div>
								)}
								<WithCopyButton className="pt-1" onMouseUp={handleMouseUp} ref={contentRef} textToCopy={question}>
									<MarkdownRow markdown={question} />
								</WithCopyButton>
								{confidenceScore !== undefined && (
									<GroundingHeader
										ambiguityReasoning={ambiguityReasoning}
										confidenceScore={confidenceScore}
										constraintExplanations={constraintExplanations}
										constraints={constraints}
										hasActions={!!actions?.length}
										risks={risks}
										verifiedEntities={verifiedEntities}
									/>
								)}
								{intentDecomposition && <IntentDecomposition phases={intentDecomposition} />}
								{(policyCompliance || architecturalLayers) && (
									<AlignmentGuard
										architecturalLayers={architecturalLayers}
										policyCompliance={policyCompliance}
									/>
								)}
								{outcomeMapping && <OutcomeMapper outcomeMapping={outcomeMapping} />}
								{adversarialCritique && <RedTeamAlerts adversarialCritique={adversarialCritique} />}
								{(interactiveClarifications || swarmConsensus) && (
									<ClarificationHub
										interactiveClarifications={interactiveClarifications}
										swarmConsensus={swarmConsensus}
									/>
								)}
								{actions && actions.length > 0 && (
									<ActionCheckboxes
										actions={actions.map((a) => ({
											...a,
											isChecked: selectedActions.includes(a.id),
										}))}
										onActionsChange={(updated) =>
											setSelectedActions(updated.filter((a) => a.isChecked).map((a) => a.id))
										}
									/>
								)}
								<div className="pt-3">
									<OptionsButtons
										inputValue={inputValue}
										isActive={
											(isLast && lastModifiedMessage?.ask === "followup") ||
											(!selected && options && options.length > 0)
										}
										options={options}
										selected={selected}
										selectedActions={selectedActions}
									/>
								</div>
							</div>
						)
					case "new_task":
						return (
							<div>
								<div className={HEADER_CLASSNAMES}>
									<Icon className="size-2" name="FilePlus2Icon" />
									<span className="text-foreground font-medium">Should we start fresh?</span>
								</div>
								<NewTaskPreview context={message.text || ""} />
							</div>
						)
					case "condense":
						return (
							<div className={ASK_PANEL_CLASSNAMES}>
								<div className={HEADER_CLASSNAMES}>
									<Icon className="size-2" name="FoldVerticalIcon" />
									<span className="text-foreground font-medium">{APPROVAL.condense}</span>
								</div>
								<NewTaskPreview context={message.text || ""} />
							</div>
						)
					case "report_bug":
						return (
							<div>
								<div className={HEADER_CLASSNAMES}>
									<Icon className="size-2" name="FilePlus2Icon" />
									<span className="text-foreground font-medium">Should I open a GitHub issue?</span>
								</div>
								<ReportBugPreview data={message.text || ""} />
							</div>
						)
					case "plan_mode_respond": {
						let response: string | undefined
						try {
							const parsedMessage = JSON.parse(message.text || "{}") as DietCodePlanModeResponse
							response = parsedMessage.response
						} catch (_e) {
							response = message.text
						}
						return (
							<div>
								<PlanCompletionOutputRow
									auditMetadata={message.auditMetadata}
									headClassNames={HEADER_CLASSNAMES}
									text={response || message.text || ""}
								/>
							</div>
						)
					}
					default:
						return <InvisibleSpacer />
				}
}
