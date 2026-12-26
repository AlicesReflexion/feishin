import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

import { createImageQueue } from '../src/shared/components/image/create-image-queue.ts';

const setup = () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 });
    const loads = new Map();
    const shown = [];
    const queue = createImageQueue((url, done) => loads.set(url, done));
    const url = (n, host = 'pi') => `http://${host}/cover?id=${n}`;
    return {
        add: (n, host, isActive = () => true, isAhead = false) =>
            queue.request(url(n, host), { isActive, isAhead, onStart: () => shown.push(n) }),
        finish: (n, isLoaded = true, host = 'pi') => loads.get(url(n, host))(isLoaded),
        loads,
        queue,
        shown,
        tick: (ms) => mock.timers.tick(ms),
        url,
    };
};

test('four covers load at a time, in the order they came on screen', () => {
    const { add, finish, queue, shown, tick, url } = setup();
    for (let n = 0; n < 7; n++) add(n);
    tick(0);
    assert.deepEqual(shown, [0, 1, 2, 3]);
    finish(2);
    assert.deepEqual(shown, [0, 1, 2, 3, 4]);
    finish(0, false);
    assert.deepEqual(shown, [0, 1, 2, 3, 4, 5]);
    assert.equal(queue.isLoaded(url(2)), true);
    assert.equal(queue.isLoaded(url(0)), false);
});

test('covers that only pass by during a scroll are never asked for', () => {
    const { add, loads, queue, shown, tick } = setup();
    for (let n = 0; n < 20; n++) {
        queue.onScroll();
        const leave = add(n);
        tick(60);
        queue.onScroll();
        tick(50);
        leave();
    }
    assert.equal(loads.size, 0);
    add('last');
    tick(150);
    assert.deepEqual(shown, ['last']);
});

test('a cover that stays on screen loads in the middle of a slow scroll', () => {
    const { add, queue, shown, tick } = setup();
    queue.onScroll();
    add('slow');
    for (let ms = 0; ms < 290; ms += 10) {
        tick(10);
        queue.onScroll();
    }
    assert.deepEqual(shown, []);
    tick(10);
    assert.deepEqual(shown, ['slow']);
});

test('a cover that left keeps its turn until the server is done with it', () => {
    const { add, finish, shown, tick } = setup();
    const leave = [0, 1, 2, 3].map((n) => add(n));
    tick(0);
    leave.forEach((stop) => stop());
    add(4);
    tick(50);
    assert.deepEqual(shown, [0, 1, 2, 3]);
    finish(3);
    assert.deepEqual(shown, [0, 1, 2, 3, 4]);
});

test('the same cover in two places loads once, and leaving one place keeps the other', () => {
    const { loads, queue, shown, tick } = setup();
    const same = 'http://pi/same';
    const listen = (name) => ({ isActive: () => true, onStart: () => shown.push(name) });
    const leave = queue.request(same, listen('a'));
    queue.request(same, listen('b'));
    leave();
    tick(0);
    queue.request(same, listen('c'));
    assert.deepEqual(shown, ['b', 'c']);
    loads.get(same)(true);
    // Not on screen when the first one finished, but there before the queue looked again
    queue.request(same, listen('d'));
    assert.deepEqual(shown, ['b', 'c', 'd']);
    assert.equal(loads.size, 1);
});

test('a cover that was loaded elsewhere leaves the line', () => {
    const { add, loads, queue, shown, tick, url } = setup();
    for (let n = 0; n < 5; n++) add(n);
    tick(0);
    queue.remember(url(4));
    assert.deepEqual(shown, [0, 1, 2, 3, 4]);
    assert.equal(loads.size, 4);
});

test('in a scroll, the covers that came on screen last go first', () => {
    const { add, finish, queue, shown, tick } = setup();
    for (let n = 0; n < 7; n++) add(n);
    for (let ms = 0; ms < 300; ms += 50) {
        queue.onScroll();
        tick(50);
    }
    assert.deepEqual(shown, [6, 5, 4, 3]);
    finish(6);
    assert.equal(shown.at(-1), 2);
    // From top to bottom again once it stands still
    tick(150);
    finish(5);
    assert.equal(shown.at(-1), 0);
});

test('a cover asked for ahead of time goes after the ones on screen', () => {
    const { add, finish, shown, tick } = setup();
    for (let n = 0; n < 4; n++) add(n);
    add('ahead', 'pi', undefined, true);
    add(4);
    tick(0);
    finish(0);
    assert.deepEqual(shown, [0, 1, 2, 3, 4]);
    finish(1);
    assert.equal(shown.at(-1), 'ahead');
});

test('a cover asked for ahead of time waits for the end of a scroll', () => {
    const { add, finish, queue, shown, tick } = setup();
    for (let n = 0; n < 4; n++) add(n);
    tick(0);
    add('ahead', 'pi', undefined, true);
    tick(400);
    queue.onScroll();
    for (let n = 0; n < 4; n++) finish(n);
    tick(149);
    assert.deepEqual(shown, [0, 1, 2, 3]);
    tick(1);
    assert.deepEqual(shown, [0, 1, 2, 3, 'ahead']);
    finish('ahead');
    assert.equal(queue.isBusy(), false);
});

test('a cover that only a page in the back shows still counts as ahead of time', () => {
    const { add, queue, shown, tick } = setup();
    add('same', 'pi', () => false);
    add('same', 'pi', undefined, true);
    add(0);
    queue.onScroll();
    tick(149);
    assert.deepEqual(shown, []);
    tick(1);
    assert.deepEqual(shown, [0, 'same', 'same']);
});

test('a cover ahead of time does not make it busy, unless one on screen waits for its place', () => {
    const { add, finish, queue, tick } = setup();
    for (let n = 0; n < 4; n++) add(n, 'pi', undefined, true);
    assert.equal(queue.isBusy(), false);
    tick(0);
    assert.equal(queue.isBusy(), false);
    add('screen');
    assert.equal(queue.isBusy(), true);
    finish(0);
    assert.equal(queue.isBusy(), true);
    finish('screen');
    assert.equal(queue.isBusy(), false);
});

test('it is busy until everything has loaded or takes too long', () => {
    const { add, finish, queue, tick } = setup();
    assert.equal(queue.isBusy(), false);
    add('back', 'pi', () => false);
    assert.equal(queue.isBusy(), false);
    add(0);
    add(1);
    assert.equal(queue.isBusy(), true);
    tick(0);
    finish(0);
    assert.equal(queue.isBusy(), true);
    tick(10_000);
    assert.equal(queue.isBusy(), false);
    finish(1);
    assert.equal(queue.isBusy(), false);
});

test('a scroll ends a moment after its last step', () => {
    const { queue, tick } = setup();
    assert.equal(queue.isScrolling(), false);
    queue.onScroll();
    tick(149);
    assert.equal(queue.isScrolling(), true);
    tick(1);
    assert.equal(queue.isScrolling(), false);
});

test('covers of a page in the back wait until it is in front again', () => {
    const { add, queue, shown, tick } = setup();
    let front = 'grid';
    for (let n = 0; n < 6; n++) add(`grid ${n}`, 'pi', () => front === 'grid');
    front = 'album';
    add('album 0', 'pi', () => front === 'album');
    tick(0);
    assert.deepEqual(shown, ['album 0']);
    front = 'grid';
    queue.update();
    assert.deepEqual(shown, ['album 0', 'grid 0', 'grid 1', 'grid 2']);
});

test('covers without an answer hold up other servers never, and their own for a while', () => {
    const { add, finish, shown, tick } = setup();
    for (let n = 0; n < 8; n++) add(n, 'slow');
    add('other', 'pi');
    tick(0);
    assert.deepEqual(shown, [0, 1, 2, 3, 'other']);
    // One more, but never so many that nothing else gets a connection
    tick(10_000);
    assert.deepEqual(shown, [0, 1, 2, 3, 'other', 4]);
    tick(60_000);
    assert.equal(shown.length, 6);
    finish(4, true, 'slow');
    assert.equal(shown.at(-1), 5);
    // All late ones are back
    for (const n of [0, 1, 2, 3]) finish(n, true, 'slow');
    assert.deepEqual(shown.slice(-2), [6, 7]);
});
