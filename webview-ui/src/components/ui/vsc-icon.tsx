/** [LAYER: UI] */
import * as React from "react"
import { cn } from "@/lib/utils"
import { CODICONS } from "./icons/index"

interface VscIconProps extends React.SVGProps<SVGSVGElement> {
	name: string
	className?: string
	title?: string
	slot?: string
}

export const VscIcon = React.forwardRef<SVGSVGElement, VscIconProps>(({ name, className, title, ...props }, ref) => {
	const pathData = CODICONS[name] || CODICONS.question
	const paths = Array.isArray(pathData) ? pathData : [pathData]

	return (
		<svg
			className={cn("size-2 shrink-0 fill-current", className)}
			fill="currentColor"
			height="16"
			ref={ref}
			viewBox="0 0 16 16"
			width="16"
			xmlns="http://www.w3.org/2000/svg"
			{...props}>
			{title && <title>{title}</title>}
			{paths.map((d, i) => (
				<path clipRule="evenodd" d={d} fillRule="evenodd" key={`${name}-${i}`} />
			))}
		</svg>
	)
})

VscIcon.displayName = "VscIcon"
