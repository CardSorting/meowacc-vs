/** [LAYER: INFRASTRUCTURE] */
import * as fs from "node:fs";
import { Logger } from "@infrastructure/logger";
import { crc32Hex } from "./storage-coherence";
const STREAM_CHUNK_BYTES = 64 * 1024;
const MAX_WAL_LINE_BYTES = 4 * 1024 * 1024; // 4 MiB guard against corrupt newline-free files
const CRC_PREFIX = '{"crc":"';
const CRC_MID = '","body":';
export function encodeWalLine(record) {
    const body = JSON.stringify(record);
    const crc = crc32Hex(body);
    return `${CRC_PREFIX}${crc}${CRC_MID}${body}}\n`;
}
function decodeWalLine(rawLine) {
    if (rawLine.startsWith(CRC_PREFIX)) {
        const expectedCrc = rawLine.slice(CRC_PREFIX.length, CRC_PREFIX.length + 8);
        const midStart = CRC_PREFIX.length + 8;
        if (rawLine.slice(midStart, midStart + CRC_MID.length) !== CRC_MID ||
            !rawLine.endsWith("}")) {
            return { crcMismatch: true };
        }
        const bodyStr = rawLine.slice(midStart + CRC_MID.length, -1);
        if (crc32Hex(bodyStr) !== expectedCrc) {
            return { crcMismatch: true };
        }
        try {
            const parsed = JSON.parse(bodyStr);
            if (!parsed || typeof parsed !== "object" || typeof parsed.op !== "string" || typeof parsed.seq !== "number") {
                return { crcMismatch: true };
            }
            return { record: parsed };
        }
        catch {
            return { crcMismatch: true };
        }
    }
    // 100% backwards-compatible decoding for legacy unframed JSONL WAL lines
    try {
        const parsed = JSON.parse(rawLine);
        if (!parsed || typeof parsed !== "object" || typeof parsed.op !== "string" || typeof parsed.seq !== "number") {
            return {};
        }
        return { record: parsed };
    }
    catch {
        return {};
    }
}
export function streamReplayWalFileSync(filePath, countTowardActiveWal, allowTruncate, sink) {
    if (!fs.existsSync(filePath)) {
        return;
    }
    let fd;
    let fileSize = 0;
    let validOffset = 0;
    let truncated = false;
    let repairTrailingNewline = false;
    try {
        fd = fs.openSync(filePath, "r");
        fileSize = fs.fstatSync(fd).size;
        if (fileSize === 0) {
            return;
        }
        const chunk = Buffer.allocUnsafe(STREAM_CHUNK_BYTES);
        let carryover = Buffer.alloc(0);
        let carryoverFileOffset = 0;
        let fileCursor = 0;
        const processLine = (lineBuf, nextFileOffset) => {
            const rawLine = lineBuf.toString("utf8").trim();
            if (!rawLine) {
                validOffset = nextFileOffset;
                return true;
            }
            const decoded = decodeWalLine(rawLine);
            if (!decoded.record) {
                if (decoded.crcMismatch) {
                    sink.onCorruptRecord();
                }
                truncated = true;
                return false;
            }
            const record = decoded.record;
            if (record.seq > sink.getDurableSeq()) {
                sink.onRecord(record);
            }
            if (countTowardActiveWal) {
                sink.onActiveWalRecord();
            }
            validOffset = nextFileOffset;
            return true;
        };
        while (fileCursor < fileSize && !truncated) {
            const bytesRead = fs.readSync(fd, chunk, 0, STREAM_CHUNK_BYTES, fileCursor);
            if (bytesRead <= 0) {
                break;
            }
            const slice = chunk.subarray(0, bytesRead);
            const combined = carryover.length > 0 ? Buffer.concat([carryover, slice]) : slice;
            let pos = 0;
            while (pos < combined.length) {
                const nlIdx = combined.indexOf(0x0a, pos);
                if (nlIdx === -1) {
                    break;
                }
                const lineBuf = combined.subarray(pos, nlIdx);
                const nextFileOffset = carryoverFileOffset + nlIdx + 1;
                if (!processLine(lineBuf, nextFileOffset)) {
                    break;
                }
                pos = nlIdx + 1;
            }
            if (truncated) {
                break;
            }
            if (pos < combined.length) {
                const remaining = combined.subarray(pos);
                if (remaining.length > MAX_WAL_LINE_BYTES) {
                    sink.onCorruptRecord();
                    truncated = true;
                    break;
                }
                carryover = Buffer.from(remaining);
                carryoverFileOffset = carryoverFileOffset + pos;
            }
            else {
                carryover = Buffer.alloc(0);
                carryoverFileOffset = fileCursor + bytesRead;
            }
            fileCursor += bytesRead;
        }
        // Final unterminated line (EOF reached without trailing newline)
        if (!truncated && carryover.length > 0 && processLine(carryover, fileSize)) {
            repairTrailingNewline = true;
        }
    }
    finally {
        if (fd !== undefined) {
            try {
                fs.closeSync(fd);
            }
            catch {
                // Ignore
            }
        }
    }
    if (truncated && allowTruncate && validOffset < fileSize) {
        const lostBytes = fileSize - validOffset;
        try {
            fs.truncateSync(filePath, validOffset);
            sink.onTruncatedTail(lostBytes);
        }
        catch (error) {
            Logger.warn(`[ChatIndexWal] Failed to truncate torn WAL tail at ${filePath}:`, error);
        }
    }
    else if (repairTrailingNewline && allowTruncate) {
        try {
            fs.appendFileSync(filePath, "\n", "utf8");
        }
        catch (error) {
            Logger.warn(`[ChatIndexWal] Failed to repair missing trailing newline at ${filePath}:`, error);
        }
    }
}
//# sourceMappingURL=chat-wal-codec.js.map