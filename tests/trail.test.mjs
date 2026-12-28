/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test, { afterEach, beforeEach, mock } from 'node:test';
import { runnerImport } from 'vite';

globalThis.window = new EventTarget();

// Both have to use the same store
const { pickFavorite, store, TrailPlayer } = (
    await runnerImport('trail', {
        plugins: [
            {
                enforce: 'pre',
                load: (id) =>
                    ({
                        '\0idb': `export const get = async () => null, del = get;
                            globalThis.trailWrites = [];
                            export const set = async (...write) => trailWrites.push(write);`,
                        '\0trail': `export * from '/@/renderer/features/songs/utils/trail-player';
                            export * as store from '/@/renderer/features/songs/store/trail.store';`,
                    })[id],
                name: 'stubs',
                resolveId: (id) => ({ 'idb-keyval': '\0idb', trail: '\0trail' })[id],
            },
        ],
        resolve: { alias: { '/@': resolve('src') }, noExternal: ['idb-keyval'] },
    })
).module;

const song = (id) => ({ id });
const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
};

// A queue that says when it changes
const start = async ({ blocked = [], next } = {}) => {
    let count = 1;
    const queue = { index: 0, songs: [] };
    const ids = new Map();
    const asked = [];
    const player = new TrailPlayer({
        append: (step) => change(() => queue.songs.push({ step: step.id })),
        fetchNext: async (trail) => {
            asked.push(trail);
            return next ? next(trail) : { link: 'samples', song: song(`tr-${++count}`) };
        },
        isPlayable: ({ id }) => !blocked.includes(id),
        look: () => ({
            currentStep: queue.songs[queue.index]?.step,
            ids: queue.songs.map((item) => ids.get(item) ?? ids.set(item, `${ids.size}`).get(item)),
            remaining: queue.songs.length - queue.index - 1,
            steps: queue.songs.flatMap(({ step }) => step ?? []),
        }),
        onError: () => undefined,
    });
    const change = (edit) => {
        edit();
        player.update();
    };
    const trail = store.createTrail('server', 'discover', { link: 'none', song: song('tr-1') });
    change(() => queue.songs.push({ step: trail.steps[0].id }));
    await settle();
    const now = () => store.getTrail('server', 'discover');
    return {
        asked,
        change: async (edit) => {
            change(() => edit(queue));
            await settle();
        },
        now,
        player,
        queue,
        queued: () =>
            queue.songs.map(
                ({ id, step }) => id ?? now().steps.find((item) => item.id === step)?.song.id,
            ),
        songs: () => now().steps.map((step) => step.song.id),
    };
};

beforeEach(() => mock.timers.enable({ apis: ['Date', 'setTimeout'] }));
afterEach(() => {
    // What waits to be written
    window.dispatchEvent(new Event('pagehide'));
    mock.timers.reset();
});

test('the queue is always one song ahead', async () => {
    const { change, now, queued, songs } = await start();
    assert.deepEqual(queued(), ['tr-1', 'tr-2']);
    await change((queue) => queue.index++);
    assert.deepEqual(queued(), ['tr-1', 'tr-2', 'tr-3']);
    assert.deepEqual(songs(), ['tr-1', 'tr-2', 'tr-3']);
    assert.deepEqual([now().at, now().reached], [1, 1]);
    await change((queue) => queue.index--);
    assert.deepEqual([now().at, now().reached], [0, 1]);
    assert.equal(queued().length, 3);
});

test('what the user adds plays before the trail goes on', async () => {
    const { change, now, queued } = await start();
    await change((queue) => queue.songs.push({ id: 'other' }));
    await change((queue) => (queue.index = 2));
    assert.deepEqual(queued(), ['tr-1', 'tr-2', 'other', 'tr-3']);
    assert.equal(now().at, 0);
});

test('a trail ends once something else plays instead', async () => {
    const { asked, change, queued } = await start();
    await change((queue) => (queue.songs = [{ id: 'other' }]));
    assert.deepEqual(queued(), ['other']);
    await change((queue) => (queue.songs = []));
    assert.equal(asked.length, 1);
});

test('an older song goes on with those that followed it', async () => {
    const { asked, change, now, queued } = await start();
    await change((queue) => (queue.index = 1));
    await change((queue) => (queue.index = 2));
    assert.equal(asked.length, 3);
    const [, old] = now().steps;
    await change((queue) => Object.assign(queue, { index: 0, songs: [{ step: old.id }] }));
    assert.deepEqual(queued(), ['tr-2', 'tr-3']);
    await change((queue) => (queue.index = 1));
    assert.deepEqual(queued(), ['tr-2', 'tr-3', 'tr-4']);
    assert.deepEqual([asked.length, now().reached], [3, 2]);
});

test('a song that is taken out of the queue does not come back', async () => {
    const { change, now, queued, songs } = await start();
    await change((queue) => queue.songs.pop());
    assert.deepEqual(queued(), ['tr-1', 'tr-3']);
    assert.deepEqual(songs(), ['tr-1', 'tr-3']);
    assert.deepEqual(now().skipped, ['tr-2']);
});

test('it does not come back either if another song was added before', async () => {
    const { change, now, queued } = await start();
    await change((queue) => queue.songs.splice(1, 0, { id: 'other' }));
    await change((queue) => queue.songs.pop());
    assert.equal(now().steps.length, 1);
    await change((queue) => (queue.index = 1));
    assert.deepEqual(queued(), ['tr-1', 'other', 'tr-3']);
});

test('the current song can be taken out together with the next one', async () => {
    const { change, now, queued } = await start();
    await change((queue) => queue.index++);
    await change((queue) => Object.assign(queue, { index: 0, songs: queue.songs.slice(0, 1) }));
    assert.deepEqual(queued(), ['tr-1', 'tr-4']);
    assert.deepEqual(now().skipped, ['tr-2', 'tr-3']);
});

test('a queue that is replaced leaves the trail as it is', async () => {
    const { change, now, queue, queued, songs } = await start();
    await change(() => queue.index++);
    // Even if songs of the old one stay
    const [, , last] = queue.songs;
    await change(() => Object.assign(queue, { index: 0, songs: [{ id: 'other' }, last] }));
    assert.deepEqual(songs(), ['tr-1', 'tr-2', 'tr-3']);
    await change(() => (queue.songs = []));
    await change(() => (queue.songs = [{ step: now().steps[0].id }]));
    assert.deepEqual(queued(), ['tr-1', 'tr-2']);
});

test('a new trail only replaces the old one once it plays', async () => {
    const { change, now, queued, songs } = await start();
    const first = { link: 'none', song: song('new') };
    const trail = store.createTrail('server', 'discover', first, true);
    await change(() => undefined);
    assert.deepEqual(songs(), ['tr-1', 'tr-2']);
    await change((queue) => (queue.songs = [{ step: trail.steps[0].id }]));
    assert.deepEqual(queued(), ['new', 'tr-3']);
    assert.equal(now().id, trail.id);
});

test('a song that is not to be played anymore is left out', async () => {
    const blocked = [];
    const { change, now, queued } = await start({ blocked });
    await change((queue) => (queue.index = 1));
    await change((queue) => (queue.index = 2));
    blocked.push('tr-2');
    const [old] = now().steps;
    await change((queue) => Object.assign(queue, { index: 0, songs: [{ step: old.id }] }));
    assert.deepEqual(queued(), ['tr-1', 'tr-3']);
    assert.equal(now().steps[1].link, 'none');
    assert.equal(now().reached, 1);
});

test('it tries again later if the next song cannot be found', async () => {
    let isDown = true;
    const { asked, queued } = await start({
        next: async () => {
            if (isDown) throw new Error('down');
            return { link: 'samples', song: song('tr-2') };
        },
    });
    assert.deepEqual(queued(), ['tr-1']);
    isDown = false;
    mock.timers.tick(10_000);
    await settle();
    assert.deepEqual(queued(), ['tr-1', 'tr-2']);
    assert.equal(asked.length, 2);
});

test('it does not ask on and on if nothing can follow', async () => {
    const { asked, queued } = await start({ next: () => null });
    mock.timers.tick(100_000);
    await settle();
    assert.deepEqual(queued(), ['tr-1']);
    assert.equal(asked.length, 1);
});

test('a song that was looked for before a new trail does not get into it', async () => {
    const waiting = [];
    const { change, queued, songs } = await start({
        next: () => new Promise((resolve) => waiting.push(resolve)),
    });
    const trail = store.createTrail('server', 'discover', { link: 'none', song: song('new') });
    await change((queue) => (queue.songs = [{ step: trail.steps[0].id }]));
    waiting[0]({ link: 'samples', song: song('late') });
    await settle();
    assert.deepEqual(songs(), ['new']);
    waiting[1]({ link: 'samples', song: song('next') });
    await settle();
    assert.deepEqual(queued(), ['new', 'next']);
});

test('a trail goes on if its last song becomes a favorite in the meantime', async () => {
    const waiting = [];
    const { now, queued } = await start({
        next: () => new Promise((resolve) => waiting.push(resolve)),
    });
    const before = now();
    store.updateFavorites('elsewhere', () => true);
    assert.equal(now(), before);
    store.updateFavorites('server', ({ id }) => id === 'tr-1');
    assert.equal(now().steps[0].song.userFavorite, true);
    waiting[0]({ link: 'samples', song: song('next') });
    await settle();
    assert.deepEqual(queued(), ['tr-1', 'next']);
    const { steps } = now();
    store.updateFavorites('server', () => false);
    assert.equal(now().steps[0].id, steps[0].id);
    assert.equal(now().steps[0].song.userFavorite, false);
});

test('another trail does not wait for a song that is still looked for', async () => {
    const waiting = [];
    const { change, now, songs } = await start({
        next: () => new Promise((resolve, reject) => waiting.push({ reject, resolve })),
    });
    const first = { link: 'none', song: song('favorite') };
    const favorites = store.createTrail('server', 'favorites', first);
    await change((queue) => (queue.songs = [{ step: favorites.steps[0].id }]));
    assert.equal(waiting.length, 2);
    waiting[0].reject(new Error('down'));
    waiting[1].resolve({ link: 'none', song: song('next') });
    await settle();
    assert.equal(store.getTrail('server', 'favorites').steps.length, 2);
    assert.deepEqual(songs(), ['tr-1']);
    // It is looked for again after a return
    await change((queue) => (queue.songs = [{ step: now().steps[0].id }]));
    waiting[2].resolve({ link: 'samples', song: song('tr-2') });
    await settle();
    assert.deepEqual(songs(), ['tr-1', 'tr-2']);
});

test('the trails are written once after a few changes', async () => {
    const writes = globalThis.trailWrites;
    const { change } = await start();
    await change((queue) => queue.index++);
    await change((queue) => queue.index++);
    writes.length = 0;
    mock.timers.tick(1000);
    assert.equal(writes.length, 1);
    store.useTrailStore.setState({ isLoaded: true });
    mock.timers.tick(1000);
    assert.equal(writes.length, 1);
    await change((queue) => queue.index--);
    window.dispatchEvent(new Event('pagehide'));
    assert.equal(writes.length, 2);
});

test('the start of a long trail is forgotten', async () => {
    const { change, now, songs } = await start();
    for (let i = 1; i < 599; i++) await change((queue) => (queue.index = i));
    assert.equal(now().steps.length, 600);
    await change((queue) => queue.index++);
    assert.equal(now().steps.length, 500);
    assert.deepEqual([songs().at(-1), now().at, now().reached], ['tr-601', 498, 498]);
});

test('every favorite plays before one comes again, and none comes again soon', () => {
    const favorites = Array.from({ length: 200 }, (_, i) => song(`tr-${i}`));
    let past = [];
    for (let i = 0; i < 1500; i++) {
        const { id } = pickFavorite(favorites, past, ['tr-7']);
        assert.notEqual(id, 'tr-7');
        assert(!past.slice(-99).includes(id));
        // As much as a trail remembers
        past = [...past, id].slice(-500);
        if (i === 198) assert.equal(new Set(past).size, 199);
    }
    // The only one there is
    assert.equal(pickFavorite([song('a')], ['a'], []).id, 'a');
    assert.equal(pickFavorite([], [], []), undefined);
});
