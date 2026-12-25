import { afterEach, describe, expect, it, vi } from 'vitest';
import { executePipeline } from '@jackwener/opencli/pipeline';
import { getRegistry } from '@jackwener/opencli/registry';
import './thread.js';

const view = (text, replies) => ({ post: { author: { handle: 'a.test' }, record: { text }, likeCount: 1, repostCount: 0, replyCount: 0 }, replies });

async function run(args) {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        thread: view('root', [
            view('first', [view('answer to first')]),
            { $type: 'app.bsky.feed.defs#blockedPost', blocked: true },
            view('second'),
        ]),
    })));
    vi.stubGlobal('fetch', fetchMock);
    const rows = await executePipeline(null, getRegistry().get('bluesky/thread').pipeline, { args });
    return { texts: rows.map((row) => row.text), uri: new URL(fetchMock.mock.calls[0][0]).searchParams.get('uri') };
}

afterEach(() => vi.unstubAllGlobals());

describe('bluesky thread', () => {
    const uri = 'at://did:plc:abc/app.bsky.feed.post/3kabc';

    it('returns the post and up to --limit replies in reading order', async () => {
        expect(await run({ uri, limit: 20 })).toEqual({ uri, texts: ['root', 'first', 'answer to first', 'second'] });
        expect((await run({ uri, limit: 1 })).texts).toEqual(['root', 'first']);
    });

    it.each([
        'https://bsky.app/profile/alice.bsky.social/post/3kabc?ref_src=embed',
        'https://bsky.app/profile/alice.bsky.social/post/3kabc/liked-by',
        'bsky.app/profile/alice.bsky.social/post/3kabc/',
    ])('sends %s as the AT URI of the post', async (url) => {
        const { uri: sent } = await run({ uri: url, limit: 1 });
        expect(sent).toBe('at://alice.bsky.social/app.bsky.feed.post/3kabc');
    });
});
