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
        const sized = { ...mp4, height: 640, id: 'sized', width: 640 };
        assert.equal(normalize({ ...item, animatedCoverArt: [mp4, sized] }).animatedImageId, 'sized');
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

test('grid videos share slots, play twice before rotating and release their sources', async (t) => {
    const pacemaker = Object.assign(new EventTarget(), {
        pause() { this.paused = true; },
        async play() {
            this.paused = false;
            this.dispatchEvent(new Event('playing'));
        },
        setAttribute() {},
        style: {},
    });
    globalThis.document = Object.assign(new EventTarget(), {
        body: { append() {} },
        createElement: () => pacemaker,
    });
    globalThis.window = globalThis;
    globalThis.api = { utils: { isWindows: () => true } };
    process.type = 'renderer';
    t.after(() => {
        delete globalThis.document;
        delete globalThis.window;
        delete globalThis.api;
        delete process.type;
    });
    const { mountCover } = (
        await runnerImport('./src/renderer/components/item-image/cover-playback.ts', config)
    ).module;
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
    const videos = Array.from({ length: 8 }, () => Object.assign(new EventTarget(), {
        closest() { return this.tile; },
        dataset: {},
        hasAttribute(name) { return name in this; },
        load() {},
        pause() { this.paused = true; },
        async play() {
            if (this.blocked) throw new Error('blocked');
            this.paused = false;
        },
        removeAttribute(name) { delete this[name]; },
        tile: Object.assign(new EventTarget(), { matches: () => false }),
    }));
    const cleanup = videos.map((video, index) => mountCover(video, String(index), false));
    cleanup[7]();
    t.mock.timers.tick(150);
    assert.equal(videos.filter((video) => video.src).length, 1);
    videos[0].dispatchEvent(new Event('seeked'));
    assert.equal(videos[0].src, '0');
    // The second waits until the pacemaker is up to speed
    t.mock.timers.tick(299);
    assert.equal(videos.filter((video) => video.src).length, 1);
    for (let i = 0; i < 6; i++) t.mock.timers.tick(100);
    assert.equal(videos.filter((video) => video.src).length, 6);
    videos[1].dispatchEvent(new Event('seeked'));
    assert.equal(videos[1].src, '1');
    videos[0].dispatchEvent(new Event('seeked'));
    assert.equal(videos[0].src, undefined);
    assert.equal(videos[6].src, '6');
    assert.equal(videos[7].src, undefined);
    videos[0].tile.dispatchEvent(new Event('pointerenter'));
    videos[0].tile.dispatchEvent(new Event('pointerleave'));
    t.mock.timers.tick(120);
    assert.equal(videos[0].src, undefined);
    videos[0].tile.dispatchEvent(new Event('pointerenter'));
    t.mock.timers.tick(120);
    assert.equal(videos[0].src, '0');
    assert.equal(videos[1].src, undefined);
    videos[0].dispatchEvent(new Event('error'));
    await Promise.resolve();
    assert.equal(videos[0].src, undefined);
    assert.equal(videos[1].src, '1');
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    assert.ok(videos[1].paused);
    videos[1].blocked = true;
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    assert.equal(videos[1].src, undefined);
    assert.equal(videos[2].paused, false);
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    t.mock.timers.tick(15000);
    assert.ok(videos.every((video) => !video.src));
    cleanup.forEach((release) => release());
    await Promise.resolve();
    assert.ok(videos.every((video) => !video.src));
});
