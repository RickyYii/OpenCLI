/**
 * Google adapter utilities.
 * Shared RSS parser for news and trends commands.
 */
import { xmlText } from '../_shared/public-feed.js';
/**
 * Parse RSS XML by splitting into <item> blocks, then extracting fields per block.
 * Handles both plain text (entities decoded) and CDATA-wrapped content (kept literal).
 */
export function parseRssItems(xml, fields) {
    const items = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
    return items.map(block => {
        const record = {};
        for (const field of fields) {
            // Escape regex special characters in field name (e.g. ht:approx_traffic is safe, but defensive)
            const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            // Handle tags with attributes (e.g. <source url="...">text</source>)
            // (?:\s[^>]*)? ensures we don't match prefix tags (e.g. <sourceUrl> when looking for <source>)
            const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`));
            record[field] = match ? xmlText(match[1]) : '';
        }
        return record;
    });
}
