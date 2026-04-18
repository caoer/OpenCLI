/**
 * Rate-limit helpers shared by paginated Twitter adapters.
 *
 * Decision #24 — envelope option: when a rate limit hits mid-stream we
 * preserve already-collected rows and surface a resume cursor instead of
 * failing the whole invocation. First-page 429s throw RateLimitError
 * upstream (see errors.ts).
 */
export function parseRetryAfter(status, _headers) {
    if (status !== 429)
        return null;
    // page.evaluate cannot expose x-rate-limit-reset; default to epoch 15min from now.
    return Math.floor(Date.now() / 1000) + 15 * 60;
}
export function buildRateLimitedEnvelope(rows, nextCursor, retryAfter) {
    return {
        rows,
        next_cursor: nextCursor,
        rate_limited: true,
        retry_after: retryAfter,
    };
}
