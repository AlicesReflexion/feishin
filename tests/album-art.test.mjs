import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { albumArtProps, hasAlbumArt } = (
    await runnerImport('./src/shared/components/image/album-art.ts', {
        resolve: { alias: { '/@': resolve('src') } },
        plugins: [{
            name: 'mock-cover-styles',
            enforce: 'pre',
            resolveId: (id) => id === './album-art.module.css' ? '\0art-styles' : null,
            load: (id) => id === '\0art-styles' ? 'export default {artwork:"artwork"}' : null,
        }],
    })
).module;

test('cover offsets are stable, varied and within the Natural limits', () => {
    const poses = new Set();
    for (let id = 1; id <= 100; id++) {
        const pose = albumArtProps(String(id)).style['--album-pose'];
        assert.equal(pose, albumArtProps(String(id)).style['--album-pose']);
        const values = pose.match(/-?\d+\.\d+/g).map(Number);
        assert.equal(values.length, 3);
        assert.ok(values.every((value) => Math.abs(value) <= 2));
        poses.add(pose);
    }
    assert.ok(poses.size > 90);
});

test('only album and track artwork receives the effect', () => {
    for (const type of ['album', 'song', 'queueSong', 'playlistSong']) assert.ok(hasAlbumArt(type));
    for (const type of ['artist', 'albumArtist', 'playlist', 'radioStation']) {
        assert.ok(!hasAlbumArt(type));
    }
    const frame = { className: 'cover', style: { width: 48 } };
    assert.deepEqual(albumArtProps(null, frame), frame);
    assert.equal(albumArtProps('1', frame).style.width, 48);
});
