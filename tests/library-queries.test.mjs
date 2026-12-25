/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { MutationObserver, onlineManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

// The one of the app needs its toasts, and those need a browser
globalThis.testQueryClient = new QueryClient();
const client = {
    enforce: 'pre',
    load: (id) =>
        id === '\0client' ? 'export const queryClient = globalThis.testQueryClient' : undefined,
    name: 'query-client',
    resolveId: (id) => (id.endsWith('/lib/react-query') ? '\0client' : undefined),
};
const { allowOffline, refreshQueries } = (
    await runnerImport('./src/renderer/api/subsonic/library/library-queries.ts', {
        plugins: [client],
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

// Only its key is needed, not the component
const loader = {
    enforce: 'pre',
    load: (id) =>
        id === '\0loader'
            ? "export const infiniteLoaderDataQueryKey = () => ['loader']"
            : undefined,
    name: 'loader',
    resolveId: (id) => (id.endsWith('/item-list-infinite-loader') ? '\0loader' : undefined),
};
const load = async (file) =>
    (
        await runnerImport(`./src/renderer/features/shared/mutations/${file}`, {
            plugins: [loader],
            resolve: { alias: { '/@': resolve('src') } },
        })
    ).module;
const { applyFavoriteOptimisticUpdates, restoreQueryData } = await load(
    'favorite-optimistic-updates.ts',
);
const { applyRatingOptimisticUpdates } = await load('rating-optimistic-updates.ts');

const QUERIES = {
    album: ['id', 'albums', 'detail', { id: 'al-1' }],
    albumInfo: ['id', 'albums', 'info', { id: 'al-1' }],
    albums: ['id', 'albums', 'list', { sortBy: 'name' }, { startIndex: 0 }],
    favoriteCount: ['id', 'songs', 'count', { favorite: true }],
    otherServer: ['id2', 'albums', 'list', { sortBy: 'name' }],
    playlist: ['id', 'playlists', 'songList', 'pl-1'],
    playlists: ['id', 'playlists', 'list'],
    randomAlbums: ['id', 'albums', 'list', { sortBy: 'random' }],
    songCount: ['id', 'songs', 'count', {}],
    songs: ['id', 'songs', 'list', {}],
};

const refresh = (names, isLate = true) => {
    const queryClient = globalThis.testQueryClient;
    for (const queryKey of Object.values(QUERIES)) queryClient.setQueryData(queryKey, 1);
    refreshQueries('id', names, isLate);
    return Object.keys(QUERIES).filter(
        (name) => queryClient.getQueryState(QUERIES[name]).isInvalidated,
    );
};

test('only what can have changed is loaded again', () => {
    assert.deepEqual(refresh(['songs']), [
        'album',
        'albums',
        'favoriteCount',
        'songCount',
        'songs',
    ]);
    // This happens at every start, and playlists come from the server
    assert.deepEqual(refresh(['order']), ['albums', 'songs']);
    assert.deepEqual(refresh(['actions']), ['playlist']);
    assert.deepEqual(refresh(['userAlbums'], false), ['album', 'albums']);
    assert.deepEqual(refresh(['userSongs'], false), ['album', 'favoriteCount', 'songs']);
});

test('without a network, what failed is asked for again, and stars keep their order', async () => {
    const queryClient = globalThis.testQueryClient;
    queryClient.clear();
    allowOffline('id');
    onlineManager.setOnline(false);
    let attempts = 0;
    const answer = await queryClient.fetchQuery({
        queryFn: async () => {
            // The copy has taken over by the second time
            if (++attempts === 1) throw new Error('No network');
            return 'copy';
        },
        queryKey: QUERIES.album,
        retry: true,
        retryDelay: 0,
    });
    assert.equal(answer, 'copy');

    const told = [];
    let hasFailed = false;
    const star = (starred) =>
        new MutationObserver(queryClient, {
            mutationFn: async () => {
                // Over HTTP. The copy takes the next one.
                if (!hasFailed) {
                    hasFailed = true;
                    throw new Error('No network');
                }
                told.push(starred);
            },
            mutationKey: ['set-favorite', starred],
            retry: 3,
            retryDelay: 0,
        }).mutate();
    const done = [star(true)];
    await new Promise((resolve) => setTimeout(resolve, 20));
    done.push(star(false));
    await new Promise((resolve) => setTimeout(resolve, 20));
    onlineManager.setOnline(true);
    await queryClient.resumePausedMutations();
    await Promise.all(done);
    assert.deepEqual(told, [true, false]);

    // Two at the same time, which the copy both takes
    onlineManager.setOnline(false);
    await Promise.all([star(true), star(false)]);
    assert.deepEqual(told, [true, false, true, false]);
    onlineManager.setOnline(true);
});

test('all who wait for the same thing get it once the copy takes over', async () => {
    const queryClient = globalThis.testQueryClient;
    queryClient.clear();
    queryClient.setQueryData(QUERIES.albums, 'old');
    const { promise, resolve: answer } = Promise.withResolvers();
    const options = { queryFn: () => promise, queryKey: QUERIES.albums, staleTime: 0 };
    const stop = new QueryObserver(queryClient, options).subscribe(() => undefined);
    const waiting = [queryClient.fetchQuery(options), queryClient.fetchQuery(options)];
    refreshQueries('id', ['order'], true);
    answer('copy');
    assert.deepEqual(await Promise.all(waiting), ['copy', 'copy']);
    stop();
});

test('after a failed star or rating, only the lists that showed it are loaded again', () => {
    const queryClient = new QueryClient();
    const lists = { al1: ['id', 'albums', 'list', { a: 1 }], al2: ['id', 'albums', 'list', {}] };
    let requests = 0;
    const queryFn = async () => ++requests;
    const observers = Object.values(lists).map(
        (queryKey) => new QueryObserver(queryClient, { queryFn, queryKey, staleTime: Infinity }),
    );
    const query = { id: ['al-1'], type: 'album' };
    const args = { apiClientProps: { serverId: 'id' }, query };
    let unsubscribe;
    for (const update of [
        () => applyFavoriteOptimisticUpdates(queryClient, args, true),
        () => applyRatingOptimisticUpdates(queryClient, args, 4),
    ]) {
        const before = { al1: { items: [{ id: 'al-1' }] }, al2: { items: [{ id: 'al-2' }] } };
        for (const name in lists) queryClient.setQueryData(lists[name], before[name]);
        unsubscribe ??= observers.map((observer) => observer.subscribe(() => {}));
        const context = update();
        assert.notDeepEqual(queryClient.getQueryData(lists.al1), before.al1);
        restoreQueryData(queryClient, context);
        const states = Object.values(lists).map((key) => queryClient.getQueryState(key));
        // The page that is open keeps its data, as the server is probably gone
        assert.equal(requests, 0);
        assert.deepEqual(
            states.map(({ data }) => data),
            Object.values(before),
        );
        assert.deepEqual(
            states.map(({ isInvalidated }) => isInvalidated),
            [true, false],
        );
    }
    unsubscribe.forEach((stop) => stop());
    observers.forEach((observer) => observer.subscribe(() => {}));
    assert.equal(requests, 1);
    queryClient.clear();
});
