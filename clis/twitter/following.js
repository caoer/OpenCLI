import { cli, Strategy } from '@jackwener/opencli/registry';
import { readAccountList } from './account-list.js';
cli({
    site: 'twitter',
    name: 'following',
    description: 'Get accounts a Twitter/X user is following',
    domain: 'x.com',
    strategy: Strategy.INTERCEPT,
    browser: true,
    timeoutSeconds: 3600,
    args: [
        { name: 'user', positional: true, type: 'string', required: false },
        { name: 'limit', type: 'int', default: 50 },
    ],
    columns: ['screen_name', 'name', 'bio', 'followers'],
    func: (page, kwargs) => readAccountList(page, {
        user: kwargs.user, limit: kwargs.limit, tab: 'following', operation: 'Following',
    }),
});
