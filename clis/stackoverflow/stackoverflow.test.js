import { afterEach, describe, expect, it, vi } from 'vitest';
import { executePipeline } from '@jackwener/opencli/pipeline';
import { getRegistry } from '@jackwener/opencli/registry';

import './hot.js';
import './search.js';
import './unanswered.js';
import './bounties.js';
import './read.js';
import './tag.js';
import './user.js';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('stackoverflow listing adapters surface question_id/tags/views/owner', () => {
    it('stackoverflow/tag exposes id so rows round-trip into read <id>', async () => {
        const cmd = getRegistry().get('stackoverflow/tag');
        expect(cmd?.columns).toEqual([
            'rank', 'id', 'title', 'score', 'answers', 'views',
            'isAnswered', 'tags', 'author', 'createdAt', 'lastActivityAt', 'url',
        ]);

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
            new Response(JSON.stringify({
                items: [{
                    question_id: 123,
                    title: 'Rust &amp; async',
                    score: 5,
                    answer_count: 2,
                    view_count: 100,
                    is_answered: true,
                    tags: ['rust', 'async'],
                    owner: { display_name: 'Ferris&#39;s friend' },
                    creation_date: 1700000000,
                    last_activity_date: 1700003600,
                    link: 'https://stackoverflow.com/questions/123/rust-async',
                }],
            }), { status: 200 }),
        ));

        const rows = await cmd.func({ tag: 'rust', sort: 'activity', limit: 1 });

        expect(rows).toEqual([expect.objectContaining({
            id: 123,
            title: 'Rust & async',
            author: "Ferris's friend",
            url: 'https://stackoverflow.com/questions/123/rust-async',
        })]);
        expect(rows[0]).not.toHaveProperty('questionId');
    });

    it.each(['search', 'hot', 'unanswered', 'bounties'])('stackoverflow/%s decodes HTML entities in titles and authors', async (name) => {
        vi.stubGlobal('fetch', vi.fn(async () => Response.json({
            items: [
                { question_id: 1, title: 'I&#39;m stuck: &quot;a &amp;&amp; b&quot; in List&lt;T&gt;', owner: { display_name: 'J&#252;rgen' } },
                { question_id: 2, title: 'Why is &amp;lt; shown?', owner: {} },
            ],
        })));

        const cmd = getRegistry().get(`stackoverflow/${name}`);
        const rows = await executePipeline(null, cmd.pipeline, { args: { query: 'x', limit: 2 } });

        expect(rows).toMatchObject([
            { title: 'I\'m stuck: "a && b" in List<T>', author: 'Jürgen' },
            { title: 'Why is &lt; shown?' },
        ]);
    });

    it('stackoverflow/read decodes HTML entities in the question title', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url) => Response.json({
            items: /\/(?:answers|comments)\?/.test(url) ? [] : [{ question_id: 1, title: 'What does &quot;R&amp;D&quot; mean?', owner: {} }],
        })));

        const rows = await getRegistry().get('stackoverflow/read').func({ id: '1' });

        expect(rows[0].text).toBe('What does "R&D" mean?');
    });
});
