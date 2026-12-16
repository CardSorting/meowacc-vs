/** [LAYER: UI] */
import { McpViewTab } from "@shared/mcp"
import { EmptyRequest } from "@shared/proto/dietcode/common"
import { McpServers } from "@shared/proto/dietcode/mcp"
import { convertProtoMcpServersToMcpServers } from "@shared/proto-conversions/mcp/mcp-server-conversion"
import { useEffect, useState } from "react"
import { TabButton } from "@/components/common/TabButton"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { McpServiceClient } from "@/services/grpc-client"
import ViewHeader from "../../common/ViewHeader"
import AddRemoteServerForm from "./tabs/add-server/AddRemoteServerForm"
import ConfigureServersView from "./tabs/installed/ConfigureServersView"

type McpViewProps = {
	onDone: () => void
	initialTab?: McpViewTab
}

const McpConfigurationView = ({ onDone, initialTab }: McpViewProps) => {
	const { remoteConfigSettings, setMcpServers, environment } = useExtensionState()
	const showRemoteServers = remoteConfigSettings?.blockPersonalRemoteMCPServers !== true
	const [activeTab, setActiveTab] = useState<McpViewTab>(
		initialTab === "addRemote" && showRemoteServers ? "addRemote" : "configure",
	)

	const handleTabChange = (tab: McpViewTab) => {
		setActiveTab(tab)
	}

	useEffect(() => {
		if (!showRemoteServers && activeTab === "addRemote") {
			setActiveTab("configure")
		}
	}, [showRemoteServers, activeTab])

	useEffect(() => {
		let isMounted = true
		McpServiceClient.getLatestMcpServers(EmptyRequest.create({}))
			.then((response: McpServers) => {
				if (isMounted && response.mcpServers) {
					setMcpServers(convertProtoMcpServersToMcpServers(response.mcpServers))
				}
			})
			.catch((error) => {
				console.error("Failed to fetch MCP servers:", error)
			})
		return () => {
			isMounted = false
		}
	}, [setMcpServers])

	return (
		<div className="fixed inset-0 flex flex-col bg-background">
			<ViewHeader environment={environment} onDone={onDone} title="Extra tools" />

			<div className="flex-1 overflow-auto">
				{showRemoteServers && (
					<div
						aria-label="MCP sections"
						className="flex gap-px px-5 border-b border-(--vscode-panel-border)"
						role="tablist">
						<TabButton isActive={activeTab === "configure"} onClick={() => handleTabChange("configure")}>
							Configure
						</TabButton>
						<TabButton isActive={activeTab === "addRemote"} onClick={() => handleTabChange("addRemote")}>
							Remote Servers
						</TabButton>
					</div>
				)}

				<div className="w-full" role="tabpanel">
					{showRemoteServers && activeTab === "addRemote" && (
						<AddRemoteServerForm onServerAdded={() => handleTabChange("configure")} />
					)}
					{activeTab === "configure" && <ConfigureServersView />}
				</div>
			</div>
		</div>
	)
}

export default McpConfigurationView
