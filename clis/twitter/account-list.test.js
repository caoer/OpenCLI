import { describe, expect, it, vi } from 'vitest';
import { getRegistry } from '@jackwener/opencli/registry';
import { RateLimitError, TimeoutError } from '@jackwener/opencli/errors';
import './followers.js';
import './following.js';

const user = (name) => ({
    entryId: `user-${name}`,
    content: { itemContent: { user_results: { result: { __typename: 'User', core: { screen_name: name, name }, legacy: { followers_count: 1 } } } } },
});
const payload = (names, cursor) => ({
    data: { user: { result: { timeline: { timeline: { instructions: [{
        type: 'TimelineAddEntries',
        entries: [...names.map(user), { entryId: `cursor-bottom-${cursor}`, content: { value: cursor } }],
    }] } } } } },
});

/** A page that hands out one captured batch per wait; a null batch, or none left, is a wait that captures nothing. */
function fakePage(batches, { unreadable = 0, hidden = false } = {}) {
    return {
        goto: vi.fn(async () => {}),
        wait: vi.fn(async () => {}),
        installInterceptor: vi.fn(async () => {}),
        autoScroll: vi.fn(async () => {}),
        waitForCapture: vi.fn(async () => { if (!batches[0]) { batches.shift(); throw new Error('no capture'); } }),
        getInterceptedRequests: vi.fn(async () => batches.shift()),
        evaluate: vi.fn(async (js) => {
            if (js.includes('__opencli_xhr_errors')) return unreadable;
            if (js.includes('visibilityState')) return hidden;
            return js.includes('AppTabBar_Profile_Link') ? '/me' : undefined;
        }),
    };
}
const run = (name, page, kwargs) => getRegistry().get(`twitter/${name}`).func(page, kwargs);

describe.each([['following', '/Following?'], ['followers', '/Followers?']])('twitter %s', (name, pattern) => {
    it('walks past page 1 to the end of the list', async () => {
        const page = fakePage([[payload(['a', 'b'], '9|x')], [payload(['b', 'c'], '8|x')], [payload(['d'], '0|x')]]);
        const rows = await run(name, page, { limit: 1000 });
        expect(rows.map((r) => r.screen_name)).toEqual(['a', 'b', 'c', 'd']);
        expect(page.installInterceptor).toHaveBeenCalledWith(pattern);
        expect(page.evaluate.mock.calls.some(([js]) => js.includes(`"/me/${name}"`))).toBe(true);
    });

    it('scrolls again, one scroll per command, when a scroll brings no page', async () => {
        const page = fakePage([[payload(['a'], '9|x')], null, null, [payload(['b'], '0|x')]]);
        expect(await run(name, page, { limit: 50 })).toHaveLength(2);
        expect(page.autoScroll.mock.calls).toEqual(Array(3).fill([{ times: 1, delayMs: 1000 }]));
    });

    it('stops at the limit', async () => {
        const page = fakePage([[payload(['a', 'b'], '9|x')], [payload(['c', 'd'], '8|x')]]);
        expect(await run(name, page, { user: '@z', limit: 3 })).toHaveLength(3);
    });

    it('reports a rate limit instead of an empty or short list', async () => {
        const limited = { errors: [{ code: 88, message: 'Rate limit exceeded' }] };
        await expect(run(name, fakePage([[limited]]), { limit: 50 })).rejects.toBeInstanceOf(RateLimitError);
        await expect(run(name, fakePage([[payload(['a'], '9|x')], [limited]]), { limit: 50 })).rejects.toBeInstanceOf(RateLimitError);
        await expect(run(name, fakePage([[payload(['a'], '9|x')]], { unreadable: 1 }), { limit: 50 })).rejects.toBeInstanceOf(RateLimitError);
    });

    it('fails, and names a hidden window, when the next page never arrives', async () => {
        const failed = run(name, fakePage([[payload(['a'], '9|x')]], { hidden: true }), { limit: 50 });
        await expect(failed).rejects.toBeInstanceOf(TimeoutError);
        await expect(failed).rejects.toMatchObject({ hint: expect.stringContaining('hidden') });
    });
});
