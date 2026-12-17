/** [LAYER: UI] */
/** Gentle loading indicator — rests beside the user while thinking. */
export const LumiProgressIndicator = () => (
	<span aria-hidden className="inline-flex items-center gap-1 mr-2 h-3">
		<span className="size-1 rounded-full bg-lumi/55 dark:bg-lumi-cyan/60 animate-lumi-dot-pulse-slow motion-reduce:animate-none [animation-delay:0ms]" />
		<span className="size-1 rounded-full bg-lumi/55 dark:bg-lumi-cyan/60 animate-lumi-dot-pulse-slow motion-reduce:animate-none [animation-delay:320ms]" />
		<span className="size-1 rounded-full bg-lumi/55 dark:bg-lumi-cyan/60 animate-lumi-dot-pulse-slow motion-reduce:animate-none [animation-delay:640ms]" />
	</span>
)
