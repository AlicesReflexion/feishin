/* eslint-disable @typescript-eslint/explicit-function-return-type */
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

test('albums keep the date of their first release', () => {
    const remaster = (originalReleaseDate) => {
        const { originalDate, originalYear, releaseDate } = ssNormalize.album({
            id: 'album',
            name: 'Album',
            originalReleaseDate,
            releaseDate: { day: 26, month: 9, year: 2011 },
        });
        return [originalDate, originalYear, releaseDate];
    };
    assert.deepEqual(remaster({ day: 1, month: 3, year: 1973 }), [
        '1973-03-01',
        1973,
        '2011-09-26',
    ]);
    assert.deepEqual(remaster({ year: 1973 }), ['1973', 1973, '2011-09-26']);
    for (const missing of [undefined, {}, { year: 0 }]) {
        assert.deepEqual(remaster(missing), ['2011-09-26', 2011, '2011-09-26']);
    }
});
