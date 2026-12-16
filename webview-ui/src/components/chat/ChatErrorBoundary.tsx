/** [LAYER: UI] */
import React from "react"
import { Button } from "@/components/ui/button"

interface ChatErrorBoundaryProps {
	children: React.ReactNode
	errorTitle?: string
	errorBody?: string
	height?: string
	onReset?: () => void
}

interface ChatErrorBoundaryState {
	hasError: boolean
	error: Error | null
}

/**
 * Reusable error boundary for chat widgets with inline recovery.
 */
class ChatErrorBoundary extends React.Component<ChatErrorBoundaryProps, ChatErrorBoundaryState> {
	constructor(props: ChatErrorBoundaryProps) {
		super(props)
		this.state = { hasError: false, error: null }
	}

	static getDerivedStateFromError(error: Error): ChatErrorBoundaryState {
		return { hasError: true, error }
	}

	componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
		console.error("Error in ChatErrorBoundary:", error.message, errorInfo.componentStack)
	}

	private handleRetry = () => {
		this.setState({ hasError: false, error: null })
		this.props.onReset?.()
	}

	render() {
		const { errorTitle, errorBody, height } = this.props

		if (this.state.hasError) {
			return (
				<div
					className="p-2.5 rounded border border-error/50 bg-error/10 text-error max-w-[512px] overflow-auto flex flex-col gap-2"
					role="alert"
					style={{ height: height || "auto" }}>
					<h3 className="m-0 text-xs font-semibold">{errorTitle || "Couldn't render this block"}</h3>
					<p className="m-0 text-xs text-foreground/85">
						{errorBody || "Something went wrong while rendering this item."}
					</p>
					<div>
						<Button onClick={this.handleRetry} size="xs" variant="secondary">
							Try again
						</Button>
					</div>
				</div>
			)
		}

		return this.props.children
	}
}

export default ChatErrorBoundary
