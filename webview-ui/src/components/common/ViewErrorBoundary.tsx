/** [LAYER: UI] */
import { AlertTriangle, RotateCcw } from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"

interface ViewErrorBoundaryProps {
	children: React.ReactNode
	viewName: string
	onReturnToChat?: () => void
	resetKey?: string | number | boolean
}

interface ViewErrorBoundaryState {
	hasError: boolean
	error: Error | null
}

/**
 * Top-level view error boundary preventing any single view failure from
 * white-screening the webview workspace.
 */
class ViewErrorBoundary extends React.Component<ViewErrorBoundaryProps, ViewErrorBoundaryState> {
	constructor(props: ViewErrorBoundaryProps) {
		super(props)
		this.state = { hasError: false, error: null }
	}

	static getDerivedStateFromError(error: Error): ViewErrorBoundaryState {
		return { hasError: true, error }
	}

	componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
		console.error(`[ViewErrorBoundary:${this.props.viewName}]`, error, errorInfo.componentStack)
	}

	componentDidUpdate(prevProps: ViewErrorBoundaryProps) {
		if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
			this.setState({ hasError: false, error: null })
		}
	}

	private handleRetry = () => {
		this.setState({ hasError: false, error: null })
	}

	private handleReturn = () => {
		this.setState({ hasError: false, error: null })
		this.props.onReturnToChat?.()
	}

	render() {
		if (!this.state.hasError) {
			return this.props.children
		}

		const message = this.state.error?.message || "An unexpected error occurred."

		return (
			<div
				className="flex flex-1 flex-col items-center justify-center p-6 text-center bg-background text-foreground"
				data-testid="view-error-boundary"
				role="alert">
				<div className="max-w-sm w-full rounded-lg border border-border/60 bg-editor-widget-background/40 p-4 flex flex-col items-center gap-3">
					<AlertTriangle aria-hidden className="size-6 text-error" />
					<div className="space-y-1">
						<h2 className="m-0 text-sm font-semibold">Something went wrong in {this.props.viewName}</h2>
						<p className="m-0 text-xs text-muted-foreground">
							Your session is intact. Retry this view or return to chat.
						</p>
					</div>
					<details className="w-full text-left text-[11px] text-muted-foreground border border-border/40 rounded px-2.5 py-1.5">
						<summary className="cursor-pointer select-none font-medium">Error details</summary>
						<pre className="mt-1.5 mb-0 whitespace-pre-wrap break-words font-mono text-[10px]">{message}</pre>
					</details>
					<div className="flex items-center gap-2">
						<Button onClick={this.handleRetry} size="sm" variant="default">
							<RotateCcw aria-hidden className="size-3.5" />
							Try again
						</Button>
						{this.props.onReturnToChat && (
							<Button onClick={this.handleReturn} size="sm" variant="secondary">
								Back to chat
							</Button>
						)}
					</div>
				</div>
			</div>
		)
	}
}

export default ViewErrorBoundary
