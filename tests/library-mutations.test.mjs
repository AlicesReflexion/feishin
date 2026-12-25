/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { MutationObserver, QueryClient, QueryObserver } from '@tanstack/react-query';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test, { beforeEach } from 'node:test';
import { runnerImport } from 'vite';

// The server refuses everything
const listeners = [];
globalThis.testMutations = {
    emit: (name, payload) => listeners.forEach((listen) => listen(name, payload)),
    refuse: async () => {
        throw new Error('Refused');
    },
};

// What needs a page
const STUBS = {
    '/event-emitter': 'export const eventEmitter = globalThis.testMutations',
    '/item-list-infinite-loader': `export const infiniteLoaderDataQueryKey = () => ['loader']`,
    '/renderer/api': `
        const { refuse } = globalThis.testMutations;
        export const api = {
            controller: { createFavorite: refuse, deleteFavorite: refuse, setRating: refuse },
        };`,
    '/toast/toast': 'export const toast = { show() {} }',
    '@tanstack/react-query': `
        export const useIsMutating = () => 0;
        export const useMutation = (options) => options;
        export const useQueryClient = () => globalThis.testMutations.queryClient;`,
    'is-electron': 'export default () => false',
    'react-i18next': 'export const useTranslation = () => ({ t: (key) => key })',
};
const stubs = {
    enforce: 'pre',
    load: (id) => (id.startsWith('\0stub:') ? STUBS[id.slice(6)] : undefined),
    name: 'stubs',
    resolveId: (id) => {
        const name = Object.keys(STUBS).find((path) => id.endsWith(path));
        return name && `\0stub:${name}`;
    },
};
const load = async (file) =>
    (
        await runnerImport(`./src/renderer/features/shared/mutations/${file}`, {
            plugins: [stubs],
            resolve: {
                alias: { '/@': resolve('src') },
                noExternal: ['@tanstack/react-query', 'is-electron', 'react-i18next'],
            },
        })
    ).module;
const { useCreateFavorite } = await load('create-favorite-mutation.ts');
const { useDeleteFavorite } = await load('delete-favorite-mutation.ts');
const { useSetRatingMutation } = await load('set-rating-mutation.ts');

const song = (id) => ({ id, userFavorite: false, userRating: 1 });
const list = (query) => ['id', 'songs', 'list', query];
const LISTS = {
    favorites: { items: [song('tr-3')], queryKey: list({ favorite: true }) },
    // Writes into its list by itself
    open: { items: [song('tr-1'), song('tr-2')], queryKey: list({ sortBy: 'name' }) },
    other: { items: [song('tr-1')], queryKey: list({ sortBy: 'year' }) },
    random: { items: [song('tr-4')], queryKey: list({ sortBy: 'random' }) },
};

let queryClient;
let requests;
const act = (use, id, query) =>
    new MutationObserver(queryClient, use({}))
        .mutate({ apiClientProps: { serverId: 'id' }, query: { id, type: 'song', ...query } })
        .catch(() => undefined);
const getOutdated = () =>
    Object.keys(LISTS).filter(
        (name) => queryClient.getQueryState(LISTS[name].queryKey).isInvalidated,
    );

beforeEach(() => {
    requests = 0;
    queryClient = new QueryClient();
    globalThis.testMutations.queryClient = queryClient;
    for (const { items, queryKey } of Object.values(LISTS)) {
        queryClient.setQueryData(queryKey, { items: structuredClone(items) });
    }
    const { queryKey } = LISTS.open;
    const queryFn = async () => ({ items: [], requests: ++requests });
    new QueryObserver(queryClient, { queryFn, queryKey, staleTime: Infinity }).subscribe(() => {});
    listeners.splice(0, Infinity, (name, { favorite, id, rating }) => {
        const change = name === 'USER_RATING' ? { userRating: rating } : { userFavorite: favorite };
        queryClient.setQueryData(queryKey, ({ items }) => ({
            items: items.map((item) => (id.includes(item.id) ? { ...item, ...change } : item)),
        }));
    });
});

test('after a failed star or rating, the lists that showed it are out of date', async () => {
    const actions = [
        [useSetRatingMutation, { rating: 4 }, ['open', 'other']],
        [useCreateFavorite, {}, ['favorites', 'open', 'other']],
    ];
    for (const [use, query, outdated] of actions) {
        const done = act(use, ['tr-1', 'tr-2'], query);
        await Promise.resolve();
        assert.notDeepEqual(queryClient.getQueryData(LISTS.open.queryKey).items, LISTS.open.items);
        await done;
        for (const { items, queryKey } of Object.values(LISTS)) {
            assert.deepEqual(queryClient.getQueryData(queryKey).items, items);
        }
        assert.deepEqual(getOutdated(), outdated);
    }
    // The page keeps what it has, as the server is probably gone
    assert.equal(requests, 0);
});

test('a list that is out of date stays that way after another star or rating', async () => {
    const { queryKey } = LISTS.other;
    for (const id of ['tr-1', 'tr-2']) {
        await queryClient.invalidateQueries({ exact: true, queryKey });
        const done = act(useSetRatingMutation, [id], { rating: 4 });
        await Promise.resolve();
        assert.deepEqual(getOutdated(), ['other']);
        await done;
        assert.ok(getOutdated().includes('other'));
    }
});

test('a star that could not be removed comes back', async () => {
    const { queryKey } = LISTS.other;
    const items = [{ ...song('tr-1'), userFavorite: true }];
    queryClient.setQueryData(queryKey, { items });
    await act(useDeleteFavorite, ['tr-1'], {});
    assert.deepEqual(queryClient.getQueryData(queryKey).items, items);
    assert.ok(getOutdated().includes('other'));
});
