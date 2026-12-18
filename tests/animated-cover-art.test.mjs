import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { ssNormalize } = (
    await runnerImport('./src/shared/api/subsonic/subsonic-normalize.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

test('Subsonic albums and songs retain static art and select only advertised MP4 covers', () => {
    const item = { contentType: 'audio/flac', coverArt: 'still', id: '1' };
    const mp4 = { contentType: 'video/mp4', id: 'al-1-anim-version' };
    const webm = { contentType: 'video/webm', id: 'other' };
    for (const normalize of [ssNormalize.album, ssNormalize.song]) {
        assert.equal(normalize(item).animatedImageId, undefined);
        assert.equal(normalize({ ...item, animatedCoverArt: [webm] }).animatedImageId, undefined);
        const result = normalize({ ...item, animatedCoverArt: [webm, mp4] });
        assert.equal(result.animatedImageId, mp4.id);
        assert.equal(result.imageId, 'still');
    }
});
