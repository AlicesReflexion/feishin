/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { QueryClient } from '@tanstack/react-query';
import axios from 'axios';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test, { beforeEach, mock } from 'node:test';
import { runnerImport } from 'vite';

// The server and the copy of its library, as each test needs them
const fake = { copy: () => null, requests: 0, server: () => new Promise(() => {}) };
let takeOver;
const server = { credential: 'u=a&s=b&t=c', id: 'id', url: 'http://localhost', username: 'a' };
globalThis.test = {
    askLibrary: async (_, endpoint) => fake.copy(endpoint),
    getTakeOver: () => takeOver.signal,
    queryClient: new QueryClient(),
    store: { getState: () => ({ currentServer: server, serverList: { id: server } }) },
};
axios.defaults.adapter = (config) => {
    fake.requests++;
    return new Promise((resolve, reject) => {
        const cancel = () => reject(new axios.CanceledError());
        if (config.signal?.aborted) cancel();
        config.signal?.addEventListener('abort', cancel);
        fake.server(config).then((data) => resolve({ config, data, headers: {}, status: 200 }));
    });
};

// What needs a browser, or is tested elsewhere
const STUBS = {
    '/i18n/i18n': 'export default { t: (key) => key }',
    '/lib/react-query': 'export const { queryClient } = globalThis.test',
    '/library/local-library': `
        export const { askLibrary, getTakeOver } = globalThis.test;
        export const countLibraryChanges = () => 0;
        export const startLibraries = () => undefined;`,
    '/player/components/audio-players': `
        export const getDefaultTranscodingProfiles = () => [];
        export const getDirectPlayProfiles = () => [];`,
    '/renderer/api/utils': 'export const authenticationFailure = () => undefined',
    '/renderer/store': 'export const useAuthStore = globalThis.test.store',
    '/renderer/store/auth.store': 'export const useAuthStore = globalThis.test.store',
    '/renderer/utils': 'export const randomString = () => "r"',
    '/toast/toast': 'export const toast = { error: () => undefined }',
    '/utils/logger': 'export const logger = { error() {}, warn() {} }',
};
const stubs = {
    enforce: 'pre',
    load: (id) => (id.startsWith('\0stub') ? STUBS[id.slice(5)] : undefined),
    name: 'stubs',
    resolveId: (id) => {
        const name = Object.keys(STUBS).find((path) => id.endsWith(path));
        return name && `\0stub${name}`;
    },
};
const { SubsonicController } = (
    await runnerImport('./src/renderer/api/subsonic/subsonic-controller.ts', {
        plugins: [stubs],
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

const ask = (name, query) => SubsonicController[name]({ apiClientProps: { server }, query });
const reply = (body) => ({ 'subsonic-response': { status: 'ok', ...body } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const GENRES = { genres: { genre: [{ albumCount: 1, songCount: 1, value: 'Rock' }] } };
const getNames = async (list) => (await list).items.map(({ name }) => name);
const ACTIONS = {
    createFavorite: { id: ['tr-1'], type: 'song' },
    deleteFavorite: { id: ['tr-1'], type: 'song' },
    setRating: { id: ['tr-1'], rating: 4, type: 'song' },
};

beforeEach(() => {
    takeOver = new AbortController();
    Object.assign(fake, { copy: () => null, requests: 0, server: () => new Promise(() => {}) });
});

test('stars and ratings fail if the server does not answer, so they are tried again', async () => {
    const limit = new AbortController();
    const timeout = mock.method(AbortSignal, 'timeout', () => limit.signal);
    const done = Object.entries(ACTIONS).map(([name, query]) => ask(name, query));
    const results = Promise.allSettled(done);
    await settle();
    limit.abort();
    assert.deepEqual(
        (await results).map(({ status }) => status),
        ['rejected', 'rejected', 'rejected'],
    );
    timeout.mock.restore();
});

test('Gonic has no error code for what it could not store', async () => {
    const error = { code: 0, message: 'database is locked' };
    fake.server = async () => ({ 'subsonic-response': { error, status: 'failed' } });
    for (const [name, query] of Object.entries(ACTIONS)) await assert.rejects(ask(name, query));
});

test('a song the server refuses does not keep the others from their rating', async () => {
    const rated = [];
    fake.server = async ({ params }) => {
        rated.push(String(params.id));
        return String(params.id) === 'tr-1'
            ? { 'subsonic-response': { error: { code: 70, message: '' }, status: 'failed' } }
            : reply({});
    };
    await assert.rejects(ask('setRating', { id: ['tr-1', 'tr-2'], rating: 4, type: 'song' }));
    assert.deepEqual(rated, ['tr-1', 'tr-2']);
});

test('songs are not rated one after the other by a server that does not answer', async () => {
    const limit = new AbortController();
    const timeout = mock.method(AbortSignal, 'timeout', () => limit.signal);
    const done = assert.rejects(
        ask('setRating', { id: ['tr-1', 'tr-2'], rating: 4, type: 'song' }),
    );
    await settle();
    limit.abort();
    await done;
    assert.equal(timeout.mock.callCount(), 1);
    timeout.mock.restore();
});

test('the copy gets what the server has not answered once it takes over', async () => {
    const taken = [];
    const names = getNames(ask('getGenreList', { startIndex: 0 }));
    const done = Object.entries(ACTIONS).map(([name, query]) => ask(name, query));
    await settle();
    assert.equal(fake.requests, 4);
    fake.copy = (endpoint) => {
        taken.push(endpoint);
        return { body: endpoint === 'getGenres' ? GENRES : {} };
    };
    takeOver.abort();
    assert.deepEqual(await names, ['Rock']);
    await Promise.all(done);
    assert.deepEqual(taken.toSorted(), ['getGenres', 'setRating', 'star', 'unstar']);
    assert.equal(fake.requests, 4);
});

test('the server is asked again for what the copy does not have', async () => {
    const names = getNames(ask('getGenreList', { startIndex: 0 }));
    await settle();
    fake.server = async () => reply(GENRES);
    takeOver.abort();
    assert.deepEqual(await names, ['Rock']);
    assert.equal(fake.requests, 2);
});
