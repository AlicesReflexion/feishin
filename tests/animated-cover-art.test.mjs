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
        assert.equal(
            normalize({ ...item, animatedCoverArt: [mp4, square] }).animatedImageId,
            'square',
        );
        const sized = { ...mp4, height: 640, id: 'sized', width: 640 };
        assert.equal(
            normalize({ ...item, animatedCoverArt: [mp4, sized] }).animatedImageId,
            'sized',
        );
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

class FakeVideo extends EventTarget {
    isConnected = true;
    paused = true;
    style = {};
    load() {}
    pause() {
        this.paused = true;
    }
    async play() {
        if (this.blocked) throw new Error('blocked');
        this.paused = false;
        this.dispatchEvent(new Event('playing'));
    }
    remove() {
        this.parent.video = undefined;
    }
    removeAttribute(name) {
        delete this[name];
    }
    setAttribute() {}
}

const createSlot = () => ({
    append(video) {
        this.moveBefore(video);
    },
    closest(selector) {
        return selector === '[inert]' ? this.page?.inert : this.tile;
    },
    dataset: {},
    isConnected: true,
    moveBefore(video) {
        if (video.parent) video.parent.video = undefined;
        video.parent = this;
        this.video = video;
    },
    tile: Object.assign(new EventTarget(), { matches: () => false }),
});

const setUpPlayback = async (t) => {
    globalThis.document = Object.assign(new EventTarget(), {
        body: { append() {} },
        createElement: () => new FakeVideo(),
    });
    globalThis.window = Object.assign(globalThis, { addEventListener() {} });
    globalThis.api = { utils: { isWindows: () => true } };
    globalThis.localStorage = { getItem: () => null, setItem: () => {} };
    process.type = 'renderer';
    t.after(() => {
        delete globalThis.document;
        delete globalThis.window;
        delete globalThis.api;
        delete globalThis.localStorage;
        delete process.type;
    });
    // The logger sets an interval that would keep the test running
    t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'] });
    const playback = (
        await runnerImport('./src/renderer/components/item-image/cover-playback.ts', config)
    ).module;
    return {
        ...playback,
        advance: (steps) => {
            for (let i = 0; i < steps; i++) t.mock.timers.tick(100);
        },
        setHidden: (hidden) => {
            document.hidden = hidden;
            document.dispatchEvent(new Event('visibilitychange'));
        },
    };
};

test('grid videos share slots, play twice before rotating and release their decoders', async (t) => {
    const { advance, mountCover, setHidden } = await setUpPlayback(t);
    const slots = Array.from({ length: 8 }, createSlot);
    const loaded = () => slots.flatMap((slot, index) => (slot.video ? [index] : []));
    const loop = (index) => slots[index].video.dispatchEvent(new Event('seeked'));
    const cleanup = slots.map((slot, index) => mountCover(slot, String(index), false));
    cleanup[7]();
    t.mock.timers.tick(150);
    assert.deepEqual(loaded(), [0]);
    assert.equal(slots[0].video.src, '0');
    assert.equal(slots[0].dataset.playing, 'true');
    loop(0);
    assert.deepEqual(loaded(), [0]);
    // The second waits until the pacemaker is up to speed
    t.mock.timers.tick(299);
    assert.deepEqual(loaded(), [0]);
    advance(6);
    assert.deepEqual(loaded(), [0, 1, 2, 3, 4, 5]);
    loop(1);
    assert.ok(slots[1].video);
    loop(0);
    assert.deepEqual(loaded(), [1, 2, 3, 4, 5, 6]);
    assert.equal(slots[0].dataset.playing, undefined);
    slots[0].tile.dispatchEvent(new Event('pointerenter'));
    slots[0].tile.dispatchEvent(new Event('pointerleave'));
    t.mock.timers.tick(120);
    assert.equal(slots[0].video, undefined);
    slots[0].tile.dispatchEvent(new Event('pointerenter'));
    t.mock.timers.tick(120);
    assert.deepEqual(loaded(), [0, 2, 3, 4, 5, 6]);
    slots[0].video.dispatchEvent(new Event('error'));
    await Promise.resolve();
    assert.deepEqual(loaded(), [1, 2, 3, 4, 5, 6]);
    advance(1);
    setHidden(true);
    assert.ok(slots[1].video.paused);
    slots[1].video.blocked = true;
    setHidden(false);
    // One at a time
    assert.equal(slots[2].video.paused, false);
    assert.equal(slots[3].video.paused, true);
    advance(6);
    await Promise.resolve();
    assert.equal(slots[1].video, undefined);
    assert.equal(slots[3].video.paused, false);
    setHidden(true);
    t.mock.timers.tick(15000);
    assert.deepEqual(loaded(), []);
    cleanup.forEach((release) => release());
    setHidden(false);
    advance(3);
    assert.deepEqual(loaded(), []);
});

test('a borrowed video moves between covers without a second one starting', async (t) => {
    const { advance, borrowCover, mountCover } = await setUpPlayback(t);
    const [source, other, target, host] = Array.from({ length: 4 }, createSlot);
    const empty = borrowCover(source, host);
    assert.equal(empty.video, undefined);
    empty.end();
    const leaveGrid = mountCover(source, 'a', false);
    mountCover(other, 'b', false);
    advance(6);
    const { video } = source;
    assert.ok(other.video);

    let loan = borrowCover(source, host);
    assert.equal(loan.video, video);
    assert.equal(host.video, video);
    assert.equal(video.paused, false);
    assert.equal(other.video.paused, true);
    mountCover(target, 'a', true);
    source.tile.dispatchEvent(new Event('pointerenter'));
    advance(6);
    assert.equal(target.video, undefined);
    assert.equal(source.video, undefined);
    video.dispatchEvent(new Event('seeked'));

    loan.end(target);
    loan.end(source);
    assert.equal(target.video, video);
    assert.equal(target.dataset.playing, 'true');
    // The rest leaves the landing frame alone
    assert.equal(other.video.paused, true);
    advance(1);
    assert.equal(other.video.paused, false);

    // Dropped when the cover it should land on is gone
    leaveGrid();
    loan = borrowCover(target, host);
    loan.end(source);
    assert.equal(video.src, undefined);
    advance(3);
    assert.equal(target.video.src, 'a');
});

test('overlapping loans keep both borrowed videos playing and the rest still', async (t) => {
    const { advance, borrowCover, mountCover } = await setUpPlayback(t);
    const [first, second, target, host] = Array.from({ length: 4 }, createSlot);
    mountCover(first, 'a', false);
    mountCover(second, 'b', false);
    advance(6);
    const one = borrowCover(first, host);
    const two = borrowCover(second, createSlot());
    assert.equal(two.video.paused, false);

    // Handed over before the new tile has asked for a video of its own
    mountCover(target, 'a', false);
    one.end(target);
    assert.equal(one.video.paused, true);
    two.end(second);
    advance(6);
    assert.equal(one.video.paused, false);
    assert.equal(target.video, one.video);
    assert.equal(second.video, two.video);
    assert.equal(first.video.src, 'a');
});

test('a video returned to a page in the background stands still', async (t) => {
    const { advance, borrowCover, mountCover } = await setUpPlayback(t);
    const [source, host] = [createSlot(), createSlot()];
    mountCover(source, 'a', false);
    advance(6);
    const loan = borrowCover(source, host);
    source.page = { inert: true };
    loan.end(source);
    assert.equal(source.video, loan.video);
    assert.equal(loan.video.paused, true);
});

test('a returned video replaces one that was loading and keeps to the limit', async (t) => {
    const { advance, borrowCover, mountCover } = await setUpPlayback(t);
    const slots = Array.from({ length: 7 }, createSlot);
    const [hero, host] = [createSlot(), createSlot()];
    const withVideo = () => slots.filter((slot) => slot.video).length;
    slots.forEach((slot, i) => mountCover(slot, String(i), false));
    advance(20);
    assert.equal(withVideo(), 6);
    // The seventh starts to play on its own page only
    const leavePage = mountCover(hero, '6', true);
    advance(2);
    let loan = borrowCover(hero, host);
    loan.end(slots[6]);
    assert.equal(slots[6].video, loan.video);
    assert.equal(withVideo(), 6);

    leavePage();

    // This one was opened while its video was loading
    const tile = slots.find((slot) => slot.video && slot !== slots[6]);
    delete tile.dataset.playing;
    const resident = tile.video;
    const second = createSlot();
    mountCover(second, String(slots.indexOf(tile)), true);
    advance(10);
    loan = borrowCover(second, host);
    loan.end(tile);
    assert.equal(tile.video, loan.video);
    assert.equal(resident.src, undefined);
});

test('covers of a page in the background pause and give up their slots', async (t) => {
    const { advance, mountCover, updateCovers } = await setUpPlayback(t);
    const slots = Array.from({ length: 13 }, createSlot);
    const page = { inert: false };
    slots.slice(0, 7).forEach((slot) => (slot.page = page));
    slots.slice(0, 7).forEach((slot, index) => mountCover(slot, String(index), false));
    advance(12);
    const { video } = slots[0];
    page.inert = true;
    updateCovers();
    slots.slice(7).forEach((slot, index) => mountCover(slot, String(index), false));
    advance(12);
    assert.ok(slots.slice(0, 6).every((slot) => slot.video.paused));
    assert.equal(slots[6].video, undefined);
    assert.ok(slots.slice(7).every((slot) => slot.video?.paused === false));
    // The one still waiting in the background does not make them take turns
    for (let i = 0; i < 2; i++) slots[7].video.dispatchEvent(new Event('seeked'));
    slots[6].tile.dispatchEvent(new Event('pointerenter'));
    advance(3);
    assert.ok(slots[7].video);
    assert.equal(slots[6].video, undefined);

    page.inert = false;
    slots.slice(7).forEach((slot) => (slot.page = { inert: true }));
    updateCovers();
    advance(12);
    assert.equal(slots[0].video, video);
    assert.ok(slots.slice(0, 6).every((slot) => !slot.video.paused));
    assert.ok(slots.slice(7).every((slot) => slot.video.paused));
});
