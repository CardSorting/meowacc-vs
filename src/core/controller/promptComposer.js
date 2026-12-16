/** [LAYER: CORE] */
const MAX_RUNTIME_PROMPT_CHARS = 16_000;
const TRUNCATED_SUFFIX = "\n...[truncated to fit runtime limit]";
function formatImageAttachment(rawImage, index) {
    const dataMatch = /^data:(image\/[^;]+);base64,(.*)$/i.exec(rawImage.trim());
    if (dataMatch) {
        const mime = dataMatch[1] ?? "image/*";
        const base64Body = dataMatch[2] ?? "";
        const approxBytes = Math.floor((base64Body.length * 3) / 4);
        const kb = Math.max(1, Math.round(approxBytes / 1024));
        return `- [attached image #${index + 1}: ${mime}, ~${kb} KiB]`;
    }
    return `- ${rawImage.trim()}`;
}
export function composeTaskSubmitText(text, files = [], images = [], maxChars = MAX_RUNTIME_PROMPT_CHARS) {
    const parts = [];
    const trimmedText = text.trim();
    if (trimmedText) {
        parts.push(trimmedText);
    }
    const cleanFiles = files.map((f) => f.trim()).filter(Boolean);
    if (cleanFiles.length > 0) {
        parts.push(`<attached_files>\n${cleanFiles.map((f) => `- ${f}`).join("\n")}\n</attached_files>`);
    }
    const cleanImages = images.map((img) => img.trim()).filter(Boolean);
    if (cleanImages.length > 0) {
        parts.push(`<attached_images>\n${cleanImages.map((img, i) => formatImageAttachment(img, i)).join("\n")}\n</attached_images>`);
    }
    const combined = parts.join("\n\n");
    if (combined.length <= maxChars) {
        return combined;
    }
    if (maxChars <= TRUNCATED_SUFFIX.length) {
        return combined.slice(0, maxChars);
    }
    return `${combined.slice(0, maxChars - TRUNCATED_SUFFIX.length)}${TRUNCATED_SUFFIX}`;
}
//# sourceMappingURL=promptComposer.js.map