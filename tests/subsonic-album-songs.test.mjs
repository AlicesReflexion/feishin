import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { ssNormalize } = (
    await runnerImport('./src/shared/api/subsonic/subsonic-normalize.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

test('songs know their album when the server only nests them in it', () => {
    const { songs } = ssNormalize.album({
        id: 'album',
        name: 'Album',
        song: [{ contentType: 'audio/flac', id: 'song', title: 'Song' }],
    });
    assert.deepEqual(
        songs.map((song) => song.albumId),
        ['album'],
    );
});
