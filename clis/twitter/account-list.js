import { AuthRequiredError, CommandExecutionError, RateLimitError, TimeoutError } from '@jackwener/opencli/errors';
import { extractAccountRow, extractBottomCursor } from './shared.js';
import { parseRetryAfter } from './rate-limit.js';

const FIRST_PAGE_SECONDS = 10;
const SCROLL_TRIES = 8;
const SCROLL_SECONDS = 3;

/** One captured GraphQL page: its accounts, and the cursor of the next page (null at the end of the list). */
export function parseAccountPage(payload, label) {
    const errors = Array.isArray(payload?.errors) ? payload.errors : [];
    // X also sends a rate limit as HTTP 200 with GraphQL error 88.
    if (errors.some((e) => e?.code === 88))
        throw new RateLimitError(`Twitter rate limit hit while fetching ${label}`, parseRetryAfter(429));
    const result = payload?.data?.user?.result;
    const instructions = (result?.timeline_v2 ?? result?.timeline)?.timeline?.instructions;
    if (!instructions) {
        const detail = errors[0] ? `: ${errors[0].code ?? ''} ${errors[0].message ?? ''}` : ' (the list may be private)';
        throw new CommandExecutionError(`Twitter returned no ${label} timeline${detail}`);
    }
    const rows = instructions
        .flatMap((i) => i.entries || [])
        .filter((e) => e.entryId?.startsWith('user-'))
        .map((e) => extractAccountRow(e.content?.itemContent?.user_results?.result))
        .filter(Boolean);
    const ended = instructions.some((i) => i.type === 'TimelineTerminateTimeline' && i.direction === 'Bottom');
    const { nextCursor } = extractBottomCursor(instructions);
    return { rows, nextCursor: ended || nextCursor?.startsWith('0|') ? null : nextCursor };
}

/**
 * Wait for the next captured page. A scroll can land before the last page is
 * drawn and then asks X for nothing, so scroll again until a page arrives.
 */
async function nextPage(page, scroll) {
    for (let i = 0; i < (scroll ? SCROLL_TRIES : 1); i++) {
        if (scroll)
            await page.autoScroll({ times: 1, delayMs: 1000 });
        try {
            await page.waitForCapture(scroll ? SCROLL_SECONDS : FIRST_PAGE_SECONDS);
            return true;
        }
        catch { /* nothing captured in this window */ }
    }
    return false;
}

/**
 * Open x.com/<user>/<tab> and scroll it until `limit` accounts are read or the
 * list ends, reading the pages x.com itself fetches: X accepts the header id of
 * a Followers request once, so the request cannot be repeated from here.
 * x.com pages a list only in a visible tab, so the automation window opens in
 * front. Each scroll is its own browser command, so a long list never outlasts
 * one command's window. A failure on any page fails the whole call: a list that
 * comes back is complete up to `limit`.
 */
export async function readAccountList(page, { user, limit, tab, operation }) {
    process.env.OPENCLI_WINDOW_FOCUSED ??= '1';
    let targetUser = user?.replace(/^@/, '');
    await page.goto('https://x.com/home');
    await page.wait({ selector: '[data-testid="primaryColumn"]' });
    if (!targetUser) {
        const href = await page.evaluate(`() => {
            const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
            return link ? link.getAttribute('href') : null;
        }`);
        if (!href)
            throw new AuthRequiredError('x.com', 'Could not find logged-in user profile link. Are you logged in?');
        targetUser = href.replace('/', '');
    }
    // An exact operation name: "Followers" alone also matches BlueVerifiedFollowers.
    await page.installInterceptor(`/${operation}?`);
    // In-app navigation keeps the interceptor; goto() would reset it.
    await page.evaluate(`() => {
        window.history.pushState({}, '', ${JSON.stringify(`/${targetUser}/${tab}`)});
        window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    }`);

    const accounts = new Map();
    for (let scroll = false;; scroll = true) {
        if (!await nextPage(page, scroll)) {
            // The interceptor files a body that is not JSON, such as a plain HTTP 429, under errors.
            const unreadable = await page.evaluate('() => (window.__opencli_xhr_errors || []).length');
            if (unreadable)
                throw new RateLimitError(`Twitter answered the ${tab} request without JSON, as it does on a rate limit, after ${accounts.size} accounts`, parseRetryAfter(429));
            const hidden = await page.evaluate('() => document.visibilityState !== "visible"');
            throw new TimeoutError(`twitter ${tab} page after ${accounts.size} accounts`, scroll ? SCROLL_TRIES * SCROLL_SECONDS : FIRST_PAGE_SECONDS,
                hidden ? 'The automation window is hidden, and x.com does not page a list there. Wait 30 seconds for it to close, then run this again.' : undefined);
        }
        const before = accounts.size;
        let cursor = null;
        for (const payload of await page.getInterceptedRequests()) {
            const parsed = parseAccountPage(payload, tab);
            for (const row of parsed.rows)
                accounts.set(row.screen_name, row);
            cursor = parsed.nextCursor;
        }
        if (accounts.size >= limit || !cursor || accounts.size === before)
            return [...accounts.values()].slice(0, limit);
    }
}
