import { describe, expect, it } from 'vitest';
import { __test__ } from './own-tweets.js';

describe('twitter own-tweets helpers', () => {
    it('builds UserTweets url with provided queryId and encodes userId + cursor', () => {
        const url = __test__.buildUserTweetsUrl('query123', '42', 20, 'cursor-1');
        expect(url).toContain('/i/api/graphql/query123/UserTweets');
        const decoded = decodeURIComponent(url);
        expect(decoded).toContain('"userId":"42"');
        expect(decoded).toContain('"count":20');
        expect(decoded).toContain('"cursor":"cursor-1"');
    });

    it('omits cursor when not supplied', () => {
        const url = __test__.buildUserTweetsUrl('query123', '42', 20);
        expect(decodeURIComponent(url)).not.toContain('"cursor"');
    });

    it('parses UserTweets timeline entries and bottom cursor', () => {
        const payload = {
            data: {
                user: {
                    result: {
                        timeline_v2: {
                            timeline: {
                                instructions: [
                                    {
                                        entries: [
                                            {
                                                entryId: 'tweet-1',
                                                content: {
                                                    itemContent: {
                                                        tweet_results: {
                                                            result: {
                                                                rest_id: '1',
                                                                legacy: {
                                                                    full_text: 'my tweet',
                                                                    favorite_count: 4,
                                                                    retweet_count: 1,
                                                                    reply_count: 2,
                                                                    bookmark_count: 3,
                                                                    conversation_id_str: '1',
                                                                    created_at: 'now',
                                                                    lang: 'en',
                                                                    entities: {
                                                                        hashtags: [{ text: 'foo' }],
                                                                        user_mentions: [{ screen_name: 'bob' }],
                                                                    },
                                                                },
                                                                core: {
                                                                    user_results: {
                                                                        result: {
                                                                            legacy: {
                                                                                screen_name: 'alice',
                                                                                name: 'Alice',
                                                                            },
                                                                        },
                                                                    },
                                                                },
                                                                views: { count: '88' },
                                                            },
                                                        },
                                                    },
                                                },
                                            },
                                            {
                                                entryId: 'cursor-bottom-1',
                                                content: {
                                                    entryType: 'TimelineTimelineCursor',
                                                    cursorType: 'Bottom',
                                                    value: 'cursor-next',
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    },
                },
            },
        };
        const { tweets, nextCursor } = __test__.parseOwnTweets(payload, new Set());
        expect(nextCursor).toBe('cursor-next');
        expect(tweets).toHaveLength(1);
        expect(tweets[0]).toMatchObject({
            id: '1',
            author: 'alice',
            name: 'Alice',
            text: 'my tweet',
            likes: 4,
            retweets: 1,
            replies: 2,
            bookmarks: 3,
            views: 88,
            lang: 'en',
            hashtags: ['foo'],
            mentions: ['bob'],
            url: 'https://x.com/alice/status/1',
        });
        expect(tweets[0]._raw).toBeTruthy();
    });

    it('deduplicates tweets across parseOwnTweets calls via seen set', () => {
        const seen = new Set();
        const payload = {
            data: {
                user: {
                    result: {
                        timeline_v2: {
                            timeline: {
                                instructions: [
                                    {
                                        entries: [
                                            {
                                                entryId: 'tweet-1',
                                                content: {
                                                    itemContent: {
                                                        tweet_results: {
                                                            result: {
                                                                rest_id: 'dup',
                                                                legacy: { full_text: 'x' },
                                                                core: {
                                                                    user_results: {
                                                                        result: { legacy: { screen_name: 'alice' } },
                                                                    },
                                                                },
                                                            },
                                                        },
                                                    },
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    },
                },
            },
        };
        const first = __test__.parseOwnTweets(payload, seen);
        expect(first.tweets).toHaveLength(1);
        const second = __test__.parseOwnTweets(payload, seen);
        expect(second.tweets).toHaveLength(0);
    });
});
