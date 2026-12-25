import { afterEach, expect, it, vi } from 'vitest';
import { executePipeline } from '@jackwener/opencli/pipeline';
import { getRegistry } from '@jackwener/opencli/registry';
import './search.js';

afterEach(() => vi.unstubAllGlobals());

it('sends a query containing & and # as one URL value', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"actors":[]}'));
    vi.stubGlobal('fetch', fetchMock);

    await executePipeline(null, getRegistry().get('bluesky/search').pipeline, { args: { query: 'R&D C# devs', limit: 5 } });

    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe('R&D C# devs');
    expect(url.searchParams.get('limit')).toBe('5');
});
