/** [LAYER: UI] */
import { StringRequest } from "@shared/proto/dietcode/common"
import { marked } from "marked"
import type { ComponentProps } from "react"
import React, { memo, useEffect, useMemo, useRef, useState } from "react"
import ReactMarkdown from "react-markdown"
import rehypeHighlight, { Options } from "rehype-highlight"
import remarkGfm from "remark-gfm"
import type { Node } from "unist"
import { visit } from "unist-util-visit"
import MermaidBlock from "@/components/common/MermaidBlock"
import { Button } from "@/components/ui/button"
import { Icon } from "@/components/ui/icons"
import { cn } from "@/lib/utils"
import { FileServiceClient } from "@/services/grpc-client"
import { normalizeCodeLanguagePlugin } from "./CodeBlock"
import { WithCopyButton } from "./CopyButton"

function parseMarkdownIntoBlocks(markdown: string): string[] {
	try {
		const tokens = marked.lexer(markdown)
		return tokens?.map((token) => token.raw)
	} catch {
		return [markdown]
	}
}

const REHYPE_PLUGINS = [[rehypeHighlight as any, {} as Options]] as any

const FILE_EXISTS_CACHE_MAX = 512
const FILE_EXISTS_TTL_MS = 30_000
const FILE_EXISTS_MAX_INFLIGHT = 64
const FILE_EXISTS_TIMEOUT_MS = 5_000
const fileExistsCache = new Map<string, { exists: boolean; expiresAt: number }>()
const fileExistsInFlight = new Map<string, Promise<boolean>>()

function checkFileExistsCached(filePath: string): Promise<boolean> {
	const now = Date.now()
	const cached = fileExistsCache.get(filePath)
	if (cached && cached.expiresAt > now) {
		// Refresh LRU order
		fileExistsCache.delete(filePath)
		fileExistsCache.set(filePath, cached)
		return Promise.resolve(cached.exists)
	}
	const inflight = fileExistsInFlight.get(filePath)
	if (inflight) {
		return inflight
	}
	if (fileExistsInFlight.size >= FILE_EXISTS_MAX_INFLIGHT) {
		return Promise.resolve(false)
	}
	let timeoutId: ReturnType<typeof setTimeout> | undefined
	const deadline = new Promise<never>((_resolve, reject) => {
		timeoutId = setTimeout(() => reject(new Error("file-exists probe timed out")), FILE_EXISTS_TIMEOUT_MS)
	})
	const promise = Promise.race([
		FileServiceClient.ifFileExistsRelativePath(StringRequest.create({ value: filePath })),
		deadline,
	])
		.then((res) => {
			const exists = Boolean(res?.value)
			if (fileExistsCache.size >= FILE_EXISTS_CACHE_MAX) {
				const oldest = fileExistsCache.keys().next().value
				if (oldest !== undefined) fileExistsCache.delete(oldest)
			}
			fileExistsCache.set(filePath, { exists, expiresAt: Date.now() + FILE_EXISTS_TTL_MS })
			return exists
		})
		.catch(() => false)
		.finally(() => {
			if (timeoutId !== undefined) clearTimeout(timeoutId)
			fileExistsInFlight.delete(filePath)
		})
	fileExistsInFlight.set(filePath, promise)
	return promise
}

const MemoizedMarkdownBlock = memo(
	({ content, isStreaming = false }: { content: string; isStreaming?: boolean }) => {
		const components = useMemo(
			() => ({
				pre: ({ children, ...preProps }: React.HTMLAttributes<HTMLPreElement>) => {
					if (Array.isArray(children) && children.length === 1 && React.isValidElement(children[0])) {
						const child = children[0] as React.ReactElement<{ className?: string }>
						if (child.props?.className?.includes("language-mermaid")) {
							return child
						}
					}
					return <PreWithCopyButton {...preProps}>{children}</PreWithCopyButton>
				},
				code: (props: ComponentProps<"code"> & { [key: string]: any }) => {
					const className = props.className || ""
					if (className.includes("language-mermaid")) {
						const codeText = String(props.children || "")
						return <MermaidBlock code={codeText} />
					}

					// Defer async file-exists RPC while the active block is mid-stream
					return <InlineCodeWithFileCheck {...props} deferFileCheck={isStreaming} />
				},
				strong: (props: ComponentProps<"strong">) => {
					const childrenText = React.Children.toArray(props.children)
						.map((child) => {
							if (typeof child === "string") {
								return child
							}
							if (typeof child === "object" && "props" in child && child.props.children) {
								return String(child.props.children)
							}
							return ""
						})
						.join("")

					if (/^act mode\s*\(⌘⇧A\)$/i.test(childrenText)) {
						return <strong {...props}>Act Mode</strong>
					}

					return <strong {...props} />
				},
			}),
			[isStreaming],
		)

		return (
			<ReactMarkdown components={components} rehypePlugins={REHYPE_PLUGINS} remarkPlugins={REMARK_PLUGINS}>
				{content}
			</ReactMarkdown>
		)
	},
	(prevProps, nextProps) => prevProps.content === nextProps.content && prevProps.isStreaming === nextProps.isStreaming,
)

MemoizedMarkdownBlock.displayName = "MemoizedMarkdownBlock"

const MemoizedMarkdown = memo(({ content, id, showCursor }: { content: string; id: string; showCursor?: boolean }) => {
	const blocks = useMemo(() => parseMarkdownIntoBlocks(content), [content])
	return blocks?.map((block, index) => (
		<MemoizedMarkdownBlock
			content={block}
			isStreaming={Boolean(showCursor && index === blocks.length - 1)}
			key={`${id}-block_${index}`}
		/>
	))
})

MemoizedMarkdown.displayName = "MemoizedMarkdown"

interface MarkdownBlockProps {
	markdown?: string
	compact?: boolean
	showCursor?: boolean
}

/**
 * Custom remark plugin that converts plain URLs in text into clickable links
 *
 * The original bug: We were converting text nodes into paragraph nodes,
 * which broke the markdown structure because text nodes should remain as text nodes
 * within their parent elements (like paragraphs, list items, etc.).
 * This caused the entire content to disappear because the structure became invalid.
 */
const remarkUrlToLink = () => {
	return (tree: Node) => {
		// Visit all "text" nodes in the markdown AST (Abstract Syntax Tree)
		visit(tree, "text", (node: any, index, parent) => {
			const urlRegex = /https?:\/\/[^\s<>)"]+/g
			const matches = node.value.match(urlRegex)
			if (!matches) {
				return
			}

			const parts = node.value.split(urlRegex)
			const children: any[] = []

			parts.forEach((part: string, i: number) => {
				if (part) {
					children.push({ type: "text", value: part })
				}
				if (matches[i]) {
					children.push({
						type: "link",
						url: matches[i],
						children: [{ type: "text", value: matches[i] }],
					})
				}
			})

			// Fix: Instead of converting the node to a paragraph (which broke things),
			// we replace the original text node with our new nodes in the parent's children array.
			// This preserves the document structure while adding our links.
			if (parent) {
				parent.children.splice(index, 1, ...children)
			}
		})
	}
}

/**
 * Custom remark plugin that prevents filenames with extensions from being parsed as bold text
 * For example: __init__.py should not be rendered as bold "init" followed by ".py"
 * Solves https://github.com/dietcode/dietcode/issues/1028
 */
const remarkPreventBoldFilenames = () => {
	return (tree: any) => {
		visit(tree, "strong", (node: any, index: number | undefined, parent: any) => {
			// Only process if there's a next node (potential file extension)
			if (!parent || typeof index === "undefined" || index === parent.children.length - 1) {
				return
			}

			const nextNode = parent.children[index + 1]

			// Check if next node is text and starts with . followed by extension
			if (nextNode.type !== "text" || !nextNode.value.match(/^\.[a-zA-Z0-9]+/)) {
				return
			}

			// If the strong node has multiple children, something weird is happening
			if (node.children?.length !== 1) {
				return
			}

			// Get the text content from inside the strong node
			const strongContent = node.children?.[0]?.value
			if (!strongContent || typeof strongContent !== "string") {
				return
			}

			// Validate that the strong content is a valid filename
			if (!strongContent.match(/^[a-zA-Z0-9_-]+$/)) {
				return
			}

			// Combine into a single text node
			const newNode = {
				type: "text",
				value: `__${strongContent}__${nextNode.value}`,
			}

			// Replace both nodes with the combined text node
			parent.children.splice(index, 2, newNode)
		})
	}
}

const PreWithCopyButton = ({ children, ...preProps }: React.HTMLAttributes<HTMLPreElement>) => {
	const preRef = useRef<HTMLPreElement>(null)

	const handleCopy = () => {
		if (preRef.current) {
			const codeElement = preRef.current.querySelector("code")
			const textToCopy = codeElement ? codeElement.textContent : preRef.current.textContent

			if (!textToCopy) {
				return
			}
			return textToCopy
		}
		return null
	}

	return (
		<WithCopyButton ariaLabel="Copy code" onCopy={handleCopy} position="top-right" variant="overlay">
			<pre {...preProps} ref={preRef}>
				{children}
			</pre>
		</WithCopyButton>
	)
}

// Regex to detect potential file paths — requires a path separator or extension so bare identifiers never spam RPCs
const FILE_PATH_REGEX = /^(?!\/)(?=.*[/.])[\w\-./]+(?<!\/)$/

/**
 * Custom remark plugin that marks potential file paths in inline code blocks
 * This is synchronous - actual file existence checking happens in the React component
 */
const remarkMarkPotentialFilePaths = () => {
	return (tree: Node) => {
		visit(tree, "inlineCode", (node: Node & { value: string; data?: any }) => {
			if (FILE_PATH_REGEX.test(node.value) && !node.value.includes("\n")) {
				// Mark as potential file path - actual checking happens in React component
				node.data = node.data || {}
				node.data.hProperties = node.data.hProperties || {}
				node.data.hProperties["data-potential-file-path"] = "true"
			}
		})
	}
}

const REMARK_PLUGINS: any[] = [
	[remarkGfm, { singleTilde: false }],
	remarkPreventBoldFilenames,
	remarkUrlToLink,
	remarkMarkPotentialFilePaths,
	normalizeCodeLanguagePlugin,
]

/**
 * Component that renders inline code and checks if it's a valid file path asynchronously
 * Uses a bounded LRU + single-flight cache and defers RPC checks while a block is actively streaming.
 */
const InlineCodeWithFileCheck: React.FC<ComponentProps<"code"> & { deferFileCheck?: boolean; [key: string]: any }> = ({
	deferFileCheck = false,
	...props
}) => {
	const filePath = typeof props.children === "string" ? props.children : String(props.children || "")
	const isPotentialFilePath = props["data-potential-file-path"] === "true"
	const [isFilePath, setIsFilePath] = useState<boolean | null>(() => {
		if (!isPotentialFilePath) return null
		const cached = fileExistsCache.get(filePath)
		return cached && cached.expiresAt > Date.now() ? cached.exists : null
	})

	useEffect(() => {
		if (!isPotentialFilePath || deferFileCheck) {
			return
		}

		let cancelled = false

		void checkFileExistsCached(filePath).then((exists) => {
			if (!cancelled) {
				setIsFilePath(exists)
			}
		})

		return () => {
			cancelled = true
		}
	}, [deferFileCheck, filePath, isPotentialFilePath])

	// If confirmed as a file path, render as clickable button
	if (isFilePath) {
		return (
			<Button
				className="p-0 ml-0.5 leading-none align-middle transition-opacity text-preformat gap-0.5 inline text-left"
				onClick={() => FileServiceClient.openFileRelativePath({ value: filePath })}
				size="icon"
				title={`Open ${filePath} in editor`}
				type="button"
				variant="icon">
				<code {...props} />
				<Icon className="inline align-middle ml-0.5" name="SquareArrowOutUpRightIcon" />
			</Button>
		)
	}

	// Otherwise render as regular code (shows immediately, before file check completes)
	return <code {...props} />
}

const MarkdownBlock = memo(({ markdown, compact, showCursor }: MarkdownBlockProps) => {
	return (
		<div className="inline-markdown-block">
			<span
				className={cn("inline [&>p]:mt-0", {
					"inline-cursor-container": showCursor,
					"[&>p]:m-0": compact,
				})}>
				{markdown ? <MemoizedMarkdown content={markdown} id="markdown-block" showCursor={showCursor} /> : markdown}
			</span>
		</div>
	)
})

export default MarkdownBlock
