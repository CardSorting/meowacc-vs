/** [LAYER: CORE] */
import { getHostProvider, getSecurityGuard } from "@domain/interfaces/index";
import { Empty } from "@shared/proto/dietcode/common";
import { IsImageUrl, OpenGraphData } from "@shared/proto/dietcode/web";
const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp|svg|bmp|ico)(\?.*)?$/i;
const MAX_OPENGRAPH_BYTES = 256 * 1024;
export async function openInBrowser(_controller, request) {
    await getHostProvider().hostBridge.envClient.openExternal(request);
    return Empty.create({});
}
export async function checkIsImageUrl(_controller, request) {
    const url = request.value.trim();
    let parsed;
    try {
        parsed = await getSecurityGuard().assertPublicHttpUrl(url);
    }
    catch {
        return IsImageUrl.create({ isImage: false, url });
    }
    if (IMAGE_EXTENSIONS.test(parsed.pathname)) {
        return IsImageUrl.create({ isImage: true, url });
    }
    try {
        const res = await fetch(parsed.toString(), { method: "HEAD", redirect: "error", signal: AbortSignal.timeout(3000) });
        const contentType = res.headers.get("content-type") ?? "";
        return IsImageUrl.create({ isImage: contentType.startsWith("image/"), url });
    }
    catch {
        return IsImageUrl.create({ isImage: false, url });
    }
}
export async function fetchOpenGraphData(_controller, request) {
    const url = request.value.trim();
    let parsed;
    try {
        parsed = await getSecurityGuard().assertPublicHttpUrl(url);
    }
    catch {
        return OpenGraphData.create({ title: "", description: "", image: "", url, siteName: "", type: "" });
    }
    try {
        const res = await fetch(parsed.toString(), { redirect: "error", signal: AbortSignal.timeout(4000) });
        const html = await getSecurityGuard().readBoundedText(res, MAX_OPENGRAPH_BYTES);
        const pick = (prop) => {
            const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, "i");
            return re.exec(html)?.[1] ?? "";
        };
        const titleMatch = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "";
        return OpenGraphData.create({
            title: pick("og:title") || titleMatch,
            description: pick("og:description") || pick("description"),
            image: pick("og:image"),
            url,
            siteName: pick("og:site_name"),
            type: pick("og:type"),
        });
    }
    catch {
        return OpenGraphData.create({ title: "", description: "", image: "", url, siteName: "", type: "" });
    }
}
//# sourceMappingURL=index.js.map