import { randomUUID } from 'node:crypto';
import { CommandExecutionError } from '@jackwener/opencli/errors';
import { unwrapBrowserResult } from './search-adapter.js';

// The daemon refuses command bodies over 1 MB, and the value is JSON-escaped once more inside the command.
const INLINE_BYTES = 900 * 1024;
const PIECE_CHARS = 256 * 1024; // fits even at 3 bytes per character

/**
 * Hand a JSON value of any size, such as a base64 file, to an in-page script.
 * `use` receives a JavaScript expression that yields the value: a literal when it fits in one
 * command, otherwise pieces that were put on `window` first and are removed afterwards.
 */
export async function withPageValue(page, value, use) {
    const json = JSON.stringify(value);
    if (Buffer.byteLength(JSON.stringify(json)) <= INLINE_BYTES) return use(json);
    const key = JSON.stringify(`__opencli_value_${randomUUID()}`);
    try {
        for (let index = 0; index * PIECE_CHARS < json.length; index += 1) {
            const piece = json.slice(index * PIECE_CHARS, (index + 1) * PIECE_CHARS);
            // Written by index, so a resent command cannot add a piece twice.
            const count = unwrapBrowserResult(await page.evaluate(`(() => {
                const pieces = window[${key}] ??= [];
                pieces[${index}] = ${JSON.stringify(piece)};
                return Object.keys(pieces).length;
            })()`));
            if (count !== index + 1) {
                throw new CommandExecutionError('The page reloaded while the file was being sent to it.', 'Nothing was uploaded. Retry when the page has finished loading.');
            }
        }
        return await use(`JSON.parse((window[${key}] ?? (() => { throw new Error('The page reloaded while the file was being sent to it.'); })()).join(''))`);
    } finally {
        await page.evaluate(`(() => { delete window[${key}]; return true; })()`).catch(() => {});
    }
}
