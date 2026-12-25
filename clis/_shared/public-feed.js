import { ArgumentError, CommandExecutionError, TimeoutError } from '@jackwener/opencli/errors';

export async function readPublicFeed(url, { label, seconds, headers, json = false }) {
    const signal = AbortSignal.timeout(seconds * 1000);
    try {
        const response = await fetch(url, { signal, headers });
        if (!response.ok) throw new CommandExecutionError(`${label} returned HTTP ${response.status}`, 'Check the service and retry.');
        return await (json ? response.json() : response.text());
    } catch (error) {
        if (error instanceof CommandExecutionError) throw error;
        if (signal.aborted || error?.name === 'TimeoutError') throw new TimeoutError(label, seconds, 'Check connectivity and retry.');
        throw new CommandExecutionError(`Could not read ${label}`, 'Check connectivity and the response format.');
    }
}

// A truncated feed can contain complete items. Never return its prefix as a
// complete result or let a malformed item look like an empty feed.
export function atomEntries(xml, label) {
    const feed = typeof xml === 'string' && xml.match(/^\s*(?:<\?xml[^>]*>\s*)?<feed\b[^>]*>([\s\S]*)<\/feed>\s*$/);
    if (!feed) throw new CommandExecutionError(`${label} did not return an Atom feed`);
    const entries = Array.from(feed[1].matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/g), match => match[1]);
    if (entries.length * 2 !== (feed[1].match(/<\/?entry\b/g) ?? []).length) {
        throw new CommandExecutionError(`${label} returned incomplete entries`);
    }
    return entries;
}

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

// Text of an XML element. CDATA is literal; everything else is decoded in one
// pass, so an escaped entity such as `&amp;lt;` becomes `&lt;`, not `<`.
export function xmlText(raw) {
    const text = String(raw ?? '').trim();
    const cdata = text.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
    if (cdata) return cdata[1].trim();
    return text.replace(/&(?:#x([\da-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos));/g, (match, hex, dec, name) => {
        if (name) return XML_ENTITIES[name];
        const code = hex ? parseInt(hex, 16) : parseInt(dec, 10);
        return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    });
}

export function searchLimit(value) {
    const limit = Number(value ?? 20);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new ArgumentError('--limit must be an integer from 1 to 50');
    return limit;
}
