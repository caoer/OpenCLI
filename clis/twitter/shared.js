const QUERY_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
export function sanitizeQueryId(resolved, fallbackId) {
    return typeof resolved === 'string' && QUERY_ID_PATTERN.test(resolved) ? resolved : fallbackId;
}
export async function resolveTwitterQueryId(page, operationName, fallbackId) {
    const resolved = await page.evaluate(`async () => {
    const operationName = ${JSON.stringify(operationName)};
    try {
      const ghResp = await fetch('https://raw.githubusercontent.com/fa0311/twitter-openapi/refs/heads/main/src/config/placeholder.json');
      if (ghResp.ok) {
        const data = await ghResp.json();
        const entry = data?.[operationName];
        if (entry && entry.queryId) return entry.queryId;
      }
    } catch {}
    try {
      const scripts = performance.getEntriesByType('resource')
        .filter(r => r.name.includes('client-web') && r.name.endsWith('.js'))
        .map(r => r.name);
      for (const scriptUrl of scripts.slice(0, 15)) {
        try {
          const text = await (await fetch(scriptUrl)).text();
          const re = new RegExp('queryId:"([A-Za-z0-9_-]+)"[^}]{0,200}operationName:"' + operationName + '"');
          const match = text.match(re);
          if (match) return match[1];
        } catch {}
      }
    } catch {}
    return null;
  }`);
    return sanitizeQueryId(resolved, fallbackId);
}
export function pickBestVariant(variants) {
    const mp4s = (variants || []).filter(v => v.content_type === 'video/mp4' && typeof v.bitrate === 'number');
    if (!mp4s.length)
        return variants?.[0]?.url;
    return mp4s.reduce((a, b) => (a.bitrate > b.bitrate ? a : b)).url;
}
export function extractMedia(mediaArr) {
    return (mediaArr || []).map(m => ({
        type: m.type,
        url: m.media_url_https || m.media_url,
        video: m.video_info ? {
            duration_ms: m.video_info.duration_millis,
            best_variant: pickBestVariant(m.video_info.variants || [])
        } : undefined,
    }));
}
export function extractQuoted(quotedResult) {
    if (!quotedResult)
        return null;
    const legacy = quotedResult.legacy || {};
    const user = quotedResult.core?.user_results?.result;
    const isProtected = user?.legacy?.protected === true;
    return {
        tweet_id: quotedResult.rest_id,
        author: user?.legacy?.screen_name || user?.core?.screen_name || 'unknown',
        text: isProtected
            ? null
            : (legacy.full_text || quotedResult.note_tweet?.note_tweet_results?.result?.text || ''),
        protected: isProtected,
    };
}
export function extractAccountRow(item) {
    if (!item || item.__typename !== 'User')
        return null;
    const core = item.core || {};
    const legacy = item.legacy || {};
    const followersCount = legacy.followers_count ?? legacy.normal_followers_count ?? 0;
    return {
        screen_name: core.screen_name || legacy.screen_name || 'unknown',
        name: core.name || legacy.name || 'unknown',
        bio: legacy.description || item.profile_bio?.description || '',
        followers: followersCount,
        followers_count: followersCount,
        following_count: legacy.friends_count || 0,
        verified: item.is_blue_verified || legacy.verified || false,
        location: legacy.location || '',
        _raw: item,
    };
}
export function extractBottomCursor(instructions) {
    let nextCursor = null;
    for (const inst of instructions || []) {
        for (const entry of inst.entries || []) {
            if (entry.entryId?.startsWith('cursor-bottom-')) {
                nextCursor = entry.content?.value || nextCursor;
            }
            if (entry.content?.__typename === 'TimelineTimelineCursor'
                && entry.content?.cursorType === 'Bottom') {
                nextCursor = entry.content.value || nextCursor;
            }
        }
    }
    return { nextCursor };
}
export const __test__ = {
    sanitizeQueryId,
    extractMedia,
    extractQuoted,
    pickBestVariant,
    extractAccountRow,
    extractBottomCursor,
};
