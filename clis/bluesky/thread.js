import { cli, Strategy } from '@jackwener/opencli/registry';
cli({
    site: 'bluesky',
    name: 'thread',
    access: 'read',
    description: 'Get a Bluesky post thread with replies',
    domain: 'public.api.bsky.app',
    strategy: Strategy.PUBLIC,
    browser: false,
    args: [
        {
            name: 'uri',
            required: true,
            positional: true,
            help: 'Post AT URI (at://did:.../app.bsky.feed.post/...) or bsky.app URL',
        },
        { name: 'limit', type: 'int', default: 20, help: 'Maximum number of replies after the post itself' },
    ],
    columns: ['author', 'text', 'likes', 'reposts', 'replies_count'],
    pipeline: [
        // The API only takes AT URIs. at://<handle>/... works as well as at://<did>/...
        { fetch: { url: "https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${{ args.uri.replace(/^(https?:\\/\\/)?bsky\\.app\\/profile\\/([^/?#]+)\\/post\\/([^/?#]+).*$/, 'at://$2/app.bsky.feed.post/$3') }}&depth=2" } },
        // The post itself, then each reply followed by its own replies (depth=2).
        { map: { select: 'thread', posts: '${{ [item, ...(item.replies ?? []).flatMap((reply) => [reply, ...(reply.replies ?? [])])] }}' } },
        { select: '0.posts' },
        // Blocked and deleted replies carry no post.
        { filter: 'item.post' },
        { limit: '${{ Math.max(0, args.limit) + 1 }}' },
        { map: {
                author: '${{ item.post.author.handle }}',
                text: '${{ item.post.record.text }}',
                likes: '${{ item.post.likeCount }}',
                reposts: '${{ item.post.repostCount }}',
                replies_count: '${{ item.post.replyCount }}',
            } },
    ],
});
