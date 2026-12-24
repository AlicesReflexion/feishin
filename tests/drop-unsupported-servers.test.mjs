import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { dropUnsupportedServers } = (
    await runnerImport('./src/renderer/store/auth.store.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

test('keeps Subsonic servers and drops the rest', () => {
    const subsonic = { credential: 'c', id: 's', type: 'subsonic' };
    const serverList = {
        j: { ...subsonic, id: 'j', type: 'jellyfin' },
        n: { ...subsonic, id: 'n', type: 'navidrome' },
        s: subsonic,
    };

    assert.deepEqual(
        dropUnsupportedServers({ currentServer: subsonic, deviceId: 'd', serverList }),
        { currentServer: subsonic, deviceId: 'd', serverList: { s: subsonic } },
    );
    assert.equal(
        dropUnsupportedServers({ currentServer: serverList.n, serverList }).currentServer,
        null,
    );
});

test('accepts a store without any servers', () => {
    assert.deepEqual(dropUnsupportedServers({ currentServer: null }), {
        currentServer: null,
        serverList: {},
    });
});
