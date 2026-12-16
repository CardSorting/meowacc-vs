/** [LAYER: UI] */
import React, { forwardRef, type HTMLAttributes, useCallback, useRef } from "react"
import { cn } from "@/lib/utils"

type TabProps = HTMLAttributes<HTMLDivElement>

export const Tab = ({ className, children, ...props }: TabProps) => (
	<div className={cn("fixed inset-0 flex flex-col bg-background", className)} {...props}>
		{children}
	</div>
)

export const TabContent = ({ className, children, ...props }: TabProps) => (
	<div className={cn("flex-1 overflow-auto", className)} role="tabpanel" {...props}>
		{children}
	</div>
)

export const TabList = forwardRef<
	HTMLDivElement,
	HTMLAttributes<HTMLDivElement> & {
		value: string
		onValueChange: (value: string) => void
		orientation?: "horizontal" | "vertical"
	}
>(({ children, className, value, onValueChange, orientation = "vertical", onKeyDown, ...props }, ref) => {
	const innerRef = useRef<HTMLDivElement | null>(null)

	const setRefs = useCallback(
		(node: HTMLDivElement | null) => {
			innerRef.current = node
			if (typeof ref === "function") {
				ref(node)
			} else if (ref) {
				ref.current = node
			}
		},
		[ref],
	)

	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			onKeyDown?.(event)
			if (event.defaultPrevented) {
				return
			}

			const container = innerRef.current
			if (!container) {
				return
			}

			const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])'))
			if (tabs.length === 0) {
				return
			}

			const currentIndex = tabs.findIndex((tab) => tab.dataset.value === value || tab === document.activeElement)
			const prevKey = orientation === "vertical" ? "ArrowUp" : "ArrowLeft"
			const nextKey = orientation === "vertical" ? "ArrowDown" : "ArrowRight"

			let nextIndex: number | null = null
			if (event.key === nextKey) {
				nextIndex = currentIndex >= 0 ? (currentIndex + 1) % tabs.length : 0
			} else if (event.key === prevKey) {
				nextIndex = currentIndex >= 0 ? (currentIndex - 1 + tabs.length) % tabs.length : tabs.length - 1
			} else if (event.key === "Home") {
				nextIndex = 0
			} else if (event.key === "End") {
				nextIndex = tabs.length - 1
			}

			if (nextIndex !== null) {
				event.preventDefault()
				const nextTab = tabs[nextIndex]
				const nextValue = nextTab?.dataset.value
				if (nextValue) {
					onValueChange(nextValue)
					nextTab.focus()
				}
			}
		},
		[onKeyDown, onValueChange, orientation, value],
	)

	return (
		<div
			aria-orientation={orientation}
			className={cn("flex", className)}
			onKeyDown={handleKeyDown}
			ref={setRefs}
			role="tablist"
			{...props}>
			{React.Children.map(children, (child) => {
				if (React.isValidElement<{ value?: string; isSelected?: boolean; onSelect?: () => void }>(child)) {
					const childValue = child.props.value
					return React.cloneElement(child, {
						isSelected: childValue === value,
						onSelect: () => {
							if (childValue) {
								onValueChange(childValue)
							}
						},
					})
				}
				return child
			})}
		</div>
	)
})
TabList.displayName = "TabList"

export const TabTrigger = forwardRef<
	HTMLButtonElement,
	React.ButtonHTMLAttributes<HTMLButtonElement> & {
		value: string
		isSelected?: boolean
		onSelect?: () => void
	}
>(({ children, className, value, isSelected, onSelect, type = "button", ...props }, ref) => (
	<button
		aria-selected={isSelected}
		className={cn(
			"focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-focusBorder",
			className,
		)}
		data-value={value}
		onClick={onSelect}
		ref={ref}
		role="tab"
		tabIndex={isSelected ? 0 : -1}
		type={type}
		{...props}>
		{children}
	</button>
))
TabTrigger.displayName = "TabTrigger"
