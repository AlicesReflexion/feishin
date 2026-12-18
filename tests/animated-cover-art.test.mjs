import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const config = { resolve: { alias: { '/@': resolve('src') } } };
const { ssNormalize } = (
    await runnerImport('./src/shared/api/subsonic/subsonic-normalize.ts', config)
).module;
const { getSubsonicImageRequest } = (
    await runnerImport('./src/renderer/api/subsonic/subsonic-image-request.ts', config)
).module;

test('Subsonic albums and songs retain static art and select only advertised MP4 covers', () => {
    const item = { contentType: 'audio/flac', coverArt: 'still', id: '1' };
    const mp4 = { contentType: 'video/mp4', id: 'al-1-anim-version' };
    const webm = { contentType: 'video/webm', id: 'other' };
    for (const normalize of [ssNormalize.album, ssNormalize.song]) {
        assert.equal(normalize(item).animatedImageId, undefined);
        assert.equal(normalize({ ...item, animatedCoverArt: [webm] }).animatedImageId, undefined);
        const result = normalize({ ...item, animatedCoverArt: [webm, { ...mp4, id: ' ' }, mp4] });
        assert.equal(result.animatedImageId, mp4.id);
        assert.equal(result.imageId, 'still');
        const withCodec = { ...mp4, contentType: 'video/MP4; codecs="avc1"' };
        assert.equal(normalize({ ...item, animatedCoverArt: [withCodec] }).animatedImageId, mp4.id);
        const square = { ...mp4, aspectRatio: '1:1', id: 'square' };
        assert.equal(normalize({ ...item, animatedCoverArt: [mp4, square] }).animatedImageId, 'square');
    }
});

test('animated covers use an authenticated, unsized URL and a separate cache key', () => {
    const server = { credential: 'u=test&t=token', id: 'server', url: 'https://example.org/music' };
    const query = { id: 'al-1-anim-x&y', size: 200 };
    const args = { apiClientProps: { server }, query };
    const video = getSubsonicImageRequest({ ...args, query: { ...query, animated: true } });
    const url = new URL(video.url);
    assert.equal(url.pathname, '/music/rest/getAnimatedCoverArt.view');
    assert.equal(url.searchParams.get('id'), query.id);
    assert.equal(url.searchParams.get('t'), 'token');
    assert.equal(url.searchParams.has('size'), false);
    assert.equal(getSubsonicImageRequest({ ...args, query: { animated: true, id: ' ' } }), null);
    const full = getSubsonicImageRequest({ ...args, query: { animated: true, id: query.id } });
    assert.deepEqual(video, full);
    assert.notEqual(video.cacheKey, getSubsonicImageRequest(args).cacheKey);
    assert.ok(!video.cacheKey.includes('token'));
});
