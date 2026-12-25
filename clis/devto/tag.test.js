import { afterEach, expect, it, vi } from 'vitest';
import { executePipeline } from '@jackwener/opencli/pipeline';
import { getRegistry } from '@jackwener/opencli/registry';
import './tag.js';

afterEach(() => vi.unstubAllGlobals());

it('sends a tag containing # as one URL value', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('[]'));
    vi.stubGlobal('fetch', fetchMock);

    await executePipeline(null, getRegistry().get('devto/tag').pipeline, { args: { tag: 'c#', limit: 5 } });

    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('tag')).toBe('c#');
    expect(url.searchParams.get('per_page')).toBe('5');
});
