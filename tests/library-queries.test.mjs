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

const QUERIES = {
    album: ['id', 'albums', 'detail', { id: 'al-1' }],
    albumInfo: ['id', 'albums', 'info', { id: 'al-1' }],
    albums: ['id', 'albums', 'list', { sortBy: 'name' }, { startIndex: 0 }],
    composer: ['id', 'classical', 'composer', 'ar-1'],
    favoriteCount: ['id', 'songs', 'count', { favorite: true }],
    ownedPieces: ['id', 'classical', 'owned'],
    otherServer: ['id2', 'albums', 'list', { sortBy: 'name' }],
    piece: ['id', 'classical', 'piece', 'wo-1'],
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
        'composer',
        'favoriteCount',
        'ownedPieces',
        'piece',
        'songCount',
        'songs',
    ]);
    // This happens at every start, and playlists come from the server
    assert.deepEqual(refresh(['order']), [
        'albums',
        'composer',
        'ownedPieces',
        'piece',
        'songs',
    ]);
    // New ones come in for days, and no list shows them
    assert.deepEqual(refresh(['relations']), []);
    // They come in for hours after a scan, and only some pages show them
    assert.deepEqual(refresh(['performances', 'pieces']), ['composer', 'ownedPieces', 'piece']);
    assert.deepEqual(refresh(['actions']), ['playlist']);
    assert.deepEqual(refresh(['userAlbums'], false), ['album', 'albums', 'composer', 'piece']);
    assert.deepEqual(refresh(['userSongs'], false), ['album', 'favoriteCount', 'piece', 'songs']);
});

test('a star shows at once on an open page, and lists stay as they are', async () => {
    const queryClient = globalThis.testQueryClient;
    queryClient.clear();
    const asked = [];
    const stops = ['albums', 'composer', 'piece'].map((name) => {
        const queryFn = () => asked.push(name);
        const options = { initialData: 0, queryFn, queryKey: QUERIES[name], staleTime: Infinity };
        return new QueryObserver(queryClient, options).subscribe(() => undefined);
    });
    refreshQueries('id', ['userAlbums', 'userArtists'], false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(asked, ['composer', 'piece']);
    stops.forEach((stop) => stop());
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
