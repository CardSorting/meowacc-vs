// [LAYER: UI]
import React from "react"
import ChatErrorBoundary from "@/components/chat/ChatErrorBoundary"

/**
 * Memoize a URL-keyed preview component and wrap it in ChatErrorBoundary.
 */
export function withUrlPreviewBoundary<P extends { url: string }>(
	Component: React.ComponentType<P>,
	errorTitle: string,
): React.FC<P> {
	const Memoized = React.memo(
		Component,
		(prevProps, nextProps) => prevProps.url === nextProps.url,
	)

	const BoundedPreview: React.FC<P> = (props) => (
		<ChatErrorBoundary errorTitle={errorTitle}>
			<Memoized {...(props as any)} />
		</ChatErrorBoundary>
	)

	return BoundedPreview
}
