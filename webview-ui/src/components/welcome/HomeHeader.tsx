/** [LAYER: UI] */
import { StringRequest } from "@shared/proto/dietcode/common"
import { ArrowUpRight } from "lucide-react"
import { MEOWACC_URLS } from "@/constants"
import { UiServiceClient } from "@/services/grpc-client"

/** Compact welcome — title, prompt hint, and clean route to MEOWACC Native. */
const HomeHeader = () => {
	const handleOpenNative = (event: React.MouseEvent<HTMLAnchorElement>) => {
		event.preventDefault()
		void UiServiceClient.openUrl(StringRequest.create({ value: MEOWACC_URLS.CODE })).catch(() => undefined)
	}

	return (
		<div className="px-3 py-6 text-center animate-fade-slide-in">
			<h1 className="m-0 text-base font-semibold tracking-tight text-foreground leading-tight">What can I help with?</h1>
			<p className="text-muted-foreground text-xs leading-snug m-0 mt-1.5">Pick a suggestion or type below.</p>
			<div className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground flex-wrap">
				<span>MEOWACC-VS Classic ($0)</span>
				<span aria-hidden>·</span>
				<a
					className="inline-flex items-center gap-0.5 text-link hover:text-link-hover hover:underline"
					href={MEOWACC_URLS.CODE}
					onClick={handleOpenNative}>
					Explore Native Mac ($8/mo)
					<ArrowUpRight aria-hidden className="size-3" />
				</a>
			</div>
		</div>
	)
}

export default HomeHeader
