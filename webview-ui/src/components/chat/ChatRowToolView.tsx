/** [LAYER: UI] */
import type { DietCodeMessage, DietCodeSayTool } from "@shared/ExtensionMessage"
import { StringRequest } from "@shared/proto/dietcode/common"
import { Icon } from "@/components/ui/icons"
import { APPROVAL } from "@/copy/lumiVoice"
import { cn } from "@/lib/utils"
import { FileServiceClient, UiServiceClient } from "@/services/grpc-client"
import CodeAccordian, { cleanPathPrefix } from "../common/CodeAccordian"
import { DiffEditRow } from "./DiffEditRow"
import SearchResultsDisplay from "./SearchResultsDisplay"
import { StreamingDiffCard } from "./StreamingDiffCard"

const HEADER_CLASSNAMES = "flex items-center gap-2.5 mb-3"
const ASK_PANEL_CLASSNAMES = "rounded-lg border border-description/10 bg-black/[0.02] dark:bg-white/[0.03] p-3.5 mb-1"
const InvisibleSpacer = () => <div aria-hidden className="h-px" />

const isImageFile = (filePath: string): boolean => {
	const imageExtensions = [".png", ".jpg", ".jpeg", ".webp"]
	const extension = filePath.toLowerCase().split(".").pop()
	return extension ? imageExtensions.includes(`.${extension}`) : false
}

interface ChatRowToolViewProps {
	tool: DietCodeSayTool
	message: DietCodeMessage
	isExpanded: boolean
	handleToggle: () => void
	backgroundEditEnabled?: boolean
	onQuoteLine?: (snippet: string) => void
}

export function ChatRowToolView({
	tool,
	message,
	isExpanded,
	handleToggle,
	backgroundEditEnabled,
	onQuoteLine,
}: ChatRowToolViewProps) {
			const colorMap = {
				red: "var(--vscode-errorForeground)",
				yellow: "var(--vscode-editorWarning-foreground)",
				green: "var(--vscode-charts-green)",
			}
			const toolIcon = (name: string, color?: string, rotation?: number, title?: string) => (
				<Icon
					name={name}
					style={{
						color: color ? colorMap[color as keyof typeof colorMap] || color : "var(--vscode-foreground)",
						marginBottom: "-1.5px",
						transform: rotation ? `rotate(${rotation}deg)` : undefined,
					}}
					title={title}
				/>
			)

			const isFreshArrival =
				Boolean(message.partial) ||
				(typeof message.ts === "number" && Number.isFinite(message.ts) && Math.abs(Date.now() - message.ts) < 15_000)

			switch (tool.tool) {
				case "editedExistingFile": {
					const extTool = tool as DietCodeSayTool & {
						diff?: string
						codePreview?: string
						previewKind?: "diff" | "code" | "draft"
						isDraftStream?: boolean
						linesAdded?: number
						linesRemoved?: number
						previewLimited?: boolean
						activityId?: string
						activityMessage?: string
					}
					const content = tool?.content || ""
					const shortFileName = tool.path ? cleanPathPrefix(tool.path).split("/").pop() : undefined
					const isApplyingPatch =
						Boolean(extTool.diff && message.partial) ||
						(content?.startsWith("%%bash") && !content.endsWith("*** End Patch\nEOF"))
					const editToolTitle = isApplyingPatch
						? shortFileName
							? `Updating ${shortFileName}…`
							: "Updating this file for you…"
						: message.type === "ask"
							? APPROVAL.editFile
							: shortFileName
								? `Updated ${shortFileName}`
								: "I updated this file:"
					return (
						<div className={message.type === "ask" ? ASK_PANEL_CLASSNAMES : undefined}>
							<div className={HEADER_CLASSNAMES}>
								<Icon className="size-2" name="PencilIcon" />
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This file is outside of your workspace")}
								<span style={{ fontWeight: "bold" }}>{editToolTitle}</span>
							</div>
							{extTool.diff || extTool.codePreview ? (
								<StreamingDiffCard
									activityMessage={extTool.activityMessage}
									diffText={extTool.diff ?? extTool.codePreview ?? ""}
									filePath={tool.path}
									isDraftStream={Boolean(extTool.isDraftStream)}
									isFreshArrival={isFreshArrival}
									isLive={Boolean(message.partial)}
									limited={Boolean(extTool.previewLimited)}
									linesAdded={extTool.linesAdded}
									linesRemoved={extTool.linesRemoved}
									onQuoteLine={onQuoteLine}
									previewKind={extTool.diff ? "diff" : extTool.previewKind ?? "code"}
									rowId={`${message.ts}-${extTool.activityId ?? "edit"}`}
								/>
							) : backgroundEditEnabled && tool.path && tool.content ? (
								<DiffEditRow
									isFreshArrival={isFreshArrival}
									isLoading={message.partial}
									patch={tool.content}
									path={tool.path}
									rowId={`${message.ts}-${extTool.activityId ?? "edit"}`}
									startLineNumbers={tool.startLineNumbers}
								/>
							) : (
								<CodeAccordian
									// isLoading={message.partial}
									code={tool.content}
									isExpanded={isExpanded}
									onToggleExpand={handleToggle}
									path={tool.path!}
								/>
							)}
						</div>
					)
				}
				case "fileDeleted":
					return (
						<div className={message.type === "ask" ? ASK_PANEL_CLASSNAMES : undefined}>
							<div className={HEADER_CLASSNAMES}>
								<Icon className="size-2" name="SquareMinusIcon" />
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This file is outside of your workspace")}
								<span style={{ fontWeight: "500" }}>
									{message.type === "ask" ? APPROVAL.deleteFile : "I removed that file."}
								</span>
							</div>
							<CodeAccordian
								// isLoading={message.partial}
								code={tool.content}
								isExpanded={isExpanded}
								onToggleExpand={handleToggle}
								path={tool.path!}
							/>
						</div>
					)
				case "newFileCreated": {
					const extNewTool = tool as DietCodeSayTool & {
						diff?: string
						codePreview?: string
						previewKind?: "diff" | "code" | "draft"
						isDraftStream?: boolean
						linesAdded?: number
						linesRemoved?: number
						previewLimited?: boolean
						activityId?: string
						activityMessage?: string
					}
					const shortNewFile = tool.path ? cleanPathPrefix(tool.path).split("/").pop() : undefined
					return (
						<div className={message.type === "ask" ? ASK_PANEL_CLASSNAMES : undefined}>
							<div className={HEADER_CLASSNAMES}>
								<Icon className="size-2" name="FilePlus2Icon" />
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This file is outside of your workspace")}
								<span className="font-medium">
									{message.partial
										? shortNewFile
											? `Creating ${shortNewFile}…`
											: "Creating this file…"
										: message.type === "ask"
											? APPROVAL.newFile
											: shortNewFile
												? `Created ${shortNewFile}`
												: "I added this file for you."}
								</span>
							</div>
							{extNewTool.diff || extNewTool.codePreview ? (
								<StreamingDiffCard
									activityMessage={extNewTool.activityMessage}
									diffText={extNewTool.diff ?? extNewTool.codePreview ?? ""}
									filePath={tool.path}
									isDraftStream={Boolean(extNewTool.isDraftStream)}
									isFreshArrival={isFreshArrival}
									isLive={Boolean(message.partial)}
									isNewFile
									limited={Boolean(extNewTool.previewLimited)}
									linesAdded={extNewTool.linesAdded}
									linesRemoved={extNewTool.linesRemoved}
									onQuoteLine={onQuoteLine}
									previewKind={extNewTool.diff ? "diff" : extNewTool.previewKind ?? "code"}
									rowId={`${message.ts}-${extNewTool.activityId ?? "create"}`}
								/>
							) : backgroundEditEnabled && tool.path && tool.content ? (
								<DiffEditRow
									isFreshArrival={isFreshArrival}
									isLoading={message.partial}
									patch={tool.content}
									path={tool.path}
									rowId={`${message.ts}-${extNewTool.activityId ?? "create"}`}
									startLineNumbers={tool.startLineNumbers}
								/>
							) : (
								<CodeAccordian
									code={tool.content!}
									isExpanded={isExpanded}
									isLoading={message.partial}
									onToggleExpand={handleToggle}
									path={tool.path!}
								/>
							)}
						</div>
					)
				}
				case "readFile":
					const isImage = isImageFile(tool.path || "")
					return (
						<div className={message.type === "ask" ? ASK_PANEL_CLASSNAMES : undefined}>
							<div className={HEADER_CLASSNAMES}>
								{isImage ? (
									<Icon className="size-2" name="ImageUpIcon" />
								) : (
									<Icon className="size-2" name="FileCode2Icon" />
								)}
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This file is outside of your workspace")}
								<span className="font-medium">
									{message.type === "ask" ? APPROVAL.readFile : "I looked at this file."}
								</span>
							</div>
							<div className="bg-code rounded-sm overflow-hidden border border-editor-group-border">
								<div
									className={cn("text-description flex items-center cursor-pointer select-none py-2 px-2.5", {
										"cursor-default select-text": isImage,
									})}
									onClick={() => {
										if (!isImage) {
											FileServiceClient.openFile(StringRequest.create({ value: tool.content })).catch(
												(err) => console.error("Failed to open file:", err),
											)
										}
									}}>
									{tool.path?.startsWith(".") && <span>.</span>}
									{tool.path && !tool.path.startsWith(".") && <span>/</span>}
									<span className="whitespace-nowrap overflow-hidden text-ellipsis mr-2 text-left [direction: rtl]">
										{`${cleanPathPrefix(tool.path ?? "")}\u200E`}
									</span>
									<div className="grow" />
									{!isImage && <Icon className="size-2" name="SquareArrowOutUpRightIcon" />}
								</div>
							</div>
						</div>
					)
				case "listFilesTopLevel":
					return (
						<div>
							<div className={HEADER_CLASSNAMES}>
								{toolIcon("folder-opened")}
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This is outside of your workspace")}
								<span style={{ fontWeight: "500" }}>
									{message.type === "ask" ? APPROVAL.listFiles : "I peeked at the files here."}
								</span>
							</div>
							<CodeAccordian
								code={tool.content!}
								isExpanded={isExpanded}
								language="shell-session"
								onToggleExpand={handleToggle}
								path={tool.path!}
							/>
						</div>
					)
				case "listFilesRecursive":
					return (
						<div>
							<div className={HEADER_CLASSNAMES}>
								{toolIcon("folder-opened")}
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This is outside of your workspace")}
								<span style={{ fontWeight: "500" }}>
									{message.type === "ask" ? APPROVAL.listRecursive : "I took a quick look through the files."}
								</span>
							</div>
							<CodeAccordian
								code={tool.content!}
								isExpanded={isExpanded}
								language="shell-session"
								onToggleExpand={handleToggle}
								path={tool.path!}
							/>
						</div>
					)
				case "listCodeDefinitionNames":
					return (
						<div>
							<div className={HEADER_CLASSNAMES}>
								{toolIcon("file-code")}
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This file is outside of your workspace")}
								<span style={{ fontWeight: "500" }}>
									{message.type === "ask" ? APPROVAL.definitions : "I checked the definitions in this folder."}
								</span>
							</div>
							<CodeAccordian
								code={tool.content!}
								isExpanded={isExpanded}
								onToggleExpand={handleToggle}
								path={tool.path!}
							/>
						</div>
					)
				case "searchFiles":
					return (
						<div>
							<div className={HEADER_CLASSNAMES}>
								{toolIcon("search")}
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This is outside of your workspace")}
								<span className="font-medium">
									{message.type === "ask" ? (
										<>
											{APPROVAL.searchPrefix} <code className="break-all">{tool.regex}</code>?
										</>
									) : (
										<>Here&apos;s what I found in this folder.</>
									)}
								</span>
							</div>
							<SearchResultsDisplay
								content={tool.content!}
								filePattern={tool.filePattern}
								isExpanded={isExpanded}
								onToggleExpand={handleToggle}
								path={tool.path!}
							/>
						</div>
					)
				case "summarizeTask":
					return (
						<div>
							<div className={HEADER_CLASSNAMES}>
								<Icon className="size-2" name="FoldVerticalIcon" />
								<span className="font-medium">I tidied up our chat.</span>
							</div>
							<div className="bg-code overflow-hidden border border-editor-group-border rounded-[3px]">
								<div
									aria-label={isExpanded ? "Collapse summary" : "Expand summary"}
									className="text-description py-2 px-2.5 cursor-pointer select-none"
									onClick={handleToggle}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault()
											e.stopPropagation()
											handleToggle()
										}
									}}>
									{isExpanded ? (
										<div>
											<div className="flex items-center mb-2">
												<span className="font-medium mr-1">Summary</span>
												<div className="grow" />
												<Icon className="my-0.5 shrink-0 size-4" name="ChevronDownIcon" />
											</div>
											<span className="break-words whitespace-pre-wrap">{tool.content}</span>
										</div>
									) : (
										<div className="flex items-center">
											<span className="whitespace-nowrap overflow-hidden text-ellipsis text-left flex-1 mr-2 [direction:rtl]">
												{`${tool.content}\u200E`}
											</span>
											<Icon className="my-0.5 shrink-0 size-4" name="ChevronRightIcon" />
										</div>
									)}
								</div>
							</div>
						</div>
					)
				case "webFetch":
					return (
						<div>
							<div className={HEADER_CLASSNAMES}>
								<Icon className="size-2" name="Link2Icon" />
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This URL is external")}
								<span className="font-medium">
									{message.type === "ask" ? APPROVAL.webFetch : "Here's what I found on that page."}
								</span>
							</div>
							<div
								className="bg-code rounded-xs overflow-hidden border border-editor-group-border py-2 px-2.5 cursor-pointer select-none"
								onClick={() => {
									// Open the URL in the default browser using gRPC
									if (tool.path) {
										UiServiceClient.openUrl(StringRequest.create({ value: tool.path })).catch((err) => {
											console.error("Failed to open URL:", err)
										})
									}
								}}>
								<span className="whitespace-nowrap overflow-hidden text-ellipsis mr-2 [direction:rtl] text-left text-link underline">
									{`${tool.path}\u200E`}
								</span>
							</div>
						</div>
					)
				case "webSearch":
					return (
						<div>
							<div className={HEADER_CLASSNAMES}>
								<Icon className="size-2 rotate-90" name="SearchIcon" />
								{tool.operationIsLocatedInWorkspace === false &&
									toolIcon("sign-out", "yellow", -90, "This search is external")}
								<span className="font-medium">
									{message.type === "ask" ? APPROVAL.webSearch : "Here's what turned up:"}
								</span>
							</div>
							<div className="bg-code border border-editor-group-border overflow-hidden rounded-xs select-text py-[9px] px-2.5">
								<span className="whitespace-nowrap overflow-hidden text-ellipsis mr-2 text-left [direction:rtl]">
									{`${tool.path}\u200E`}
								</span>
							</div>
						</div>
					)
				case "useSkill":
					return (
						<div>
							<div className={HEADER_CLASSNAMES}>
								<Icon className="size-2" name="LightbulbIcon" />
								<span className="font-medium">Found a skill:</span>
							</div>
							<div className="bg-code border border-editor-group-border overflow-hidden rounded-xs py-[9px] px-2.5">
								<span className="font-medium">{tool.path}</span>
							</div>
						</div>
					)
				default:
					return <InvisibleSpacer />
			}
}
