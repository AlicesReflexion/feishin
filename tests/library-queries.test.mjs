/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { QueryClient, QueryObserver } from '@tanstack/react-query';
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
const { refreshQueries, reloadLoadingPlaylists } = (
    await runnerImport('./src/renderer/api/subsonic/library/library-queries.ts', {
        plugins: [client],
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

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

test('a playlist that was loading when the actions arrived is loaded again', async () => {
    const queryClient = globalThis.testQueryClient;
    const answers = [Promise.withResolvers(), Promise.withResolvers()];
    let asked = 0;
    const observer = new QueryObserver(queryClient, {
        queryFn: () => answers[asked++].promise,
        queryKey: ['id', 'playlists', 'songList', 'pl-2'],
        staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => undefined);
    refreshQueries('id', ['actions'], true);
    answers[0].resolve('without the star');
    answers[1].resolve('with the star');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(observer.getCurrentResult().data, 'with the star');
    assert.equal(asked, 2);
    unsubscribe();
});

test('a playlist that loads while a star is set is loaded again, even the second time', async () => {
    const queryClient = globalThis.testQueryClient;
    let answer = Promise.withResolvers();
    let asked = 0;
    const observer = new QueryObserver(queryClient, {
        queryFn: () => {
            asked++;
            return answer.promise;
        },
        queryKey: ['id', 'playlists', 'songList', 'pl-3'],
        staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => undefined);
    for (const count of [2, 4]) {
        reloadLoadingPlaylists('id');
        answer.resolve('old');
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.equal(asked, count);
        answer = Promise.withResolvers();
        void observer.refetch();
    }
    unsubscribe();
});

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
