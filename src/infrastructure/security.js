/** [LAYER: INFRASTRUCTURE] */
import { registerDomainSecurityGuard } from "@domain/interfaces/index";
import * as dns from "node:dns/promises";
import * as fs from "node:fs/promises";
import * as net from "node:net";
import * as path from "node:path";
const BLOCKED_HOSTNAMES = new Set(["localhost", "ip6-localhost", "ip6-loopback"]);
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
function isPrivateIpv4(ip) {
    const parts = ip.split(".");
    if (parts.length !== 4)
        return true;
    const octets = parts.map((p) => Number.parseInt(p, 10));
    if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255))
        return true;
    const [a, b, c] = octets;
    if (a === 0)
        return true; // 0.0.0.0/8 unspecified
    if (a === 10)
        return true; // 10.0.0.0/8 RFC1918
    if (a === 100 && b >= 64 && b <= 127)
        return true; // 100.64.0.0/10 CGNAT
    if (a === 127)
        return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254)
        return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31)
        return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 0 && c === 0)
        return true; // 192.0.0.0/24 IETF protocol
    if (a === 192 && b === 0 && c === 2)
        return true; // 192.0.2.0/24 TEST-NET-1
    if (a === 192 && b === 168)
        return true; // 192.168.0.0/16 RFC1918
    if (a === 198 && (b === 18 || b === 19))
        return true; // 198.18.0.0/15 benchmarking
    if (a >= 224)
        return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
    return false;
}
export function isPrivateOrReservedIp(rawIp) {
    const cleaned = rawIp.replace(/^\[/, "").replace(/\]$/, "").split("%")[0]?.trim() ?? "";
    if (!cleaned)
        return true;
    const family = net.isIP(cleaned);
    if (family === 4) {
        return isPrivateIpv4(cleaned);
    }
    if (family !== 6) {
        return true;
    }
    const lower = cleaned.toLowerCase();
    if (lower === "::" || lower === "::1" || /^0+(:0+)*$/.test(lower) || /^0+(:0+)*:0*1$/.test(lower)) {
        return true;
    }
    // IPv4-mapped dotted: ::ffff:127.0.0.1 or ::127.0.0.1
    const v4Dotted = /^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(lower);
    if (v4Dotted?.[1]) {
        return isPrivateIpv4(v4Dotted[1]);
    }
    // IPv4-mapped hex: ::ffff:7f00:1 or ::ffff:7f00:0001
    const v4Hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(lower);
    if (v4Hex?.[1] && v4Hex[2]) {
        const hi = Number.parseInt(v4Hex[1], 16);
        const lo = Number.parseInt(v4Hex[2], 16);
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateIpv4(ipv4);
    }
    // fc00::/7 ULA, fe80::/10 link-local, ff00::/8 multicast
    const firstSegment = lower.split(":")[0] ?? "";
    if (/^(fc|fd)[0-9a-f]{2}$/.test(firstSegment))
        return true;
    if (/^fe[89ab][0-9a-f]$/.test(firstSegment))
        return true;
    if (/^ff[0-9a-f]{2}$/.test(firstSegment))
        return true;
    return false;
}
export async function assertPublicHttpUrl(rawUrl, lookupFn) {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
    }
    if (parsed.username || parsed.password) {
        throw new Error("URLs containing credentials are not permitted");
    }
    const hostname = parsed.hostname.replace(/^\[/, "").replace(/\]$/, "").replace(/\.$/, "").toLowerCase();
    if (!hostname) {
        throw new Error("URL hostname is empty");
    }
    if (BLOCKED_HOSTNAMES.has(hostname) || BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
        throw new Error(`Blocked internal hostname: ${hostname}`);
    }
    if (net.isIP(hostname) !== 0) {
        if (isPrivateOrReservedIp(hostname)) {
            throw new Error(`Blocked private or reserved IP address: ${hostname}`);
        }
        return parsed;
    }
    const resolve = lookupFn ?? ((host) => dns.lookup(host, { all: true }));
    const records = await resolve(hostname);
    if (!records || records.length === 0) {
        throw new Error(`DNS resolution returned no records for ${hostname}`);
    }
    for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
            throw new Error(`DNS resolved ${hostname} to private/reserved IP: ${rec.address}`);
        }
    }
    return parsed;
}
function isLoopbackHost(hostname) {
    const clean = hostname.replace(/^\[/, "").replace(/\]$/, "").replace(/\.$/, "").toLowerCase();
    if (!clean)
        return false;
    if (clean === "localhost" || clean === "ip6-localhost" || clean === "ip6-loopback" || clean === "::1") {
        return true;
    }
    if (net.isIP(clean) === 4) {
        return clean.startsWith("127.");
    }
    const v4Mapped = /^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(clean);
    if (v4Mapped?.[1]) {
        return v4Mapped[1].startsWith("127.");
    }
    return false;
}
export async function assertSafeBrowserCdpUrl(rawUrl, lookupFn) {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error(`Unsupported CDP URL protocol: ${parsed.protocol}`);
    }
    if (parsed.username || parsed.password) {
        throw new Error("CDP URLs containing credentials are not permitted");
    }
    if (isLoopbackHost(parsed.hostname)) {
        return parsed;
    }
    return assertPublicHttpUrl(rawUrl, lookupFn);
}
export async function readBoundedText(response, maxBytes) {
    if (!response.body) {
        const raw = await response.text();
        const buf = Buffer.from(raw, "utf8");
        return buf.byteLength <= maxBytes ? raw : buf.subarray(0, maxBytes).toString("utf8");
    }
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
        while (total < maxBytes) {
            const { done, value } = await reader.read();
            if (done)
                break;
            if (!value || value.byteLength === 0)
                continue;
            const remaining = maxBytes - total;
            if (value.byteLength <= remaining) {
                chunks.push(value);
                total += value.byteLength;
            }
            else {
                chunks.push(value.subarray(0, remaining));
                total += remaining;
                break;
            }
        }
    }
    finally {
        await reader.cancel().catch(() => undefined);
    }
    const combined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}
export function assertSafeGitRef(ref, label = "git ref") {
    const trimmed = ref.trim();
    if (!trimmed) {
        throw new Error(`Invalid ${label}: empty`);
    }
    if (trimmed.startsWith("-") ||
        trimmed.startsWith("/") ||
        trimmed.endsWith("/") ||
        trimmed.endsWith(".") ||
        trimmed.endsWith(".lock") ||
        /\s/.test(trimmed) ||
        CONTROL_CHARS_RE.test(trimmed) ||
        trimmed.includes("..") ||
        trimmed.includes("//") ||
        trimmed.includes("@{") ||
        /[~^:?*[\\]/.test(trimmed)) {
        throw new Error(`Invalid ${label}: ${trimmed}`);
    }
    return trimmed;
}
export function assertSafeGitPath(targetPath, label = "git path") {
    const trimmed = targetPath.trim();
    if (!trimmed || trimmed.startsWith("-") || CONTROL_CHARS_RE.test(trimmed)) {
        throw new Error(`Invalid ${label}: ${trimmed}`);
    }
    return trimmed;
}
export async function resolveSafeWorkspacePath(root, relPath) {
    if (!relPath || CONTROL_CHARS_RE.test(relPath)) {
        return null;
    }
    const resolvedRoot = path.resolve(root);
    const candidate = path.resolve(resolvedRoot, relPath);
    const rel = path.relative(resolvedRoot, candidate);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
        return null;
    }
    const realRoot = await fs.realpath(resolvedRoot).catch(() => resolvedRoot);
    let current = candidate;
    while (true) {
        try {
            const realCurrent = await fs.realpath(current);
            const realRel = path.relative(realRoot, realCurrent);
            if (realRel.startsWith("..") || path.isAbsolute(realRel)) {
                return null;
            }
            return candidate;
        }
        catch (error) {
            const code = error?.code;
            if (code !== "ENOENT") {
                return null;
            }
            const parent = path.dirname(current);
            if (parent === current) {
                return null;
            }
            current = parent;
        }
    }
}
registerDomainSecurityGuard({
    resolveSafeWorkspacePath,
    assertPublicHttpUrl,
    assertSafeBrowserCdpUrl,
    readBoundedText,
    assertSafeGitPath,
    assertSafeGitRef,
});
//# sourceMappingURL=security.js.map