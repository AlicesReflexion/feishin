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
        add: (n, host) =>
            queue.request({ cacheKey: `key-${n}`, url: url(n, host) }, () => shown.push(n)),
        finish: (n, isLoaded = true, host = 'pi') => loads.get(url(n, host))(isLoaded),
        loads,
        queue,
        shown,
        tick: (ms) => mock.timers.tick(ms),
    };
};

test('four covers load at a time, in the order they came on screen', () => {
    const { add, finish, queue, shown, tick } = setup();
    for (let n = 0; n < 7; n++) add(n);
    tick(0);
    assert.deepEqual(shown, [0, 1, 2, 3]);
    finish(2);
    assert.deepEqual(shown, [0, 1, 2, 3, 4]);
    finish(0, false);
    assert.deepEqual(shown, [0, 1, 2, 3, 4, 5]);
    assert.equal(queue.isLoaded('key-2'), true);
    assert.equal(queue.isLoaded('key-0'), false);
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
    tick(100);
    assert.deepEqual(shown, ['last']);
});

test('a cover that stays on screen loads in the middle of a slow scroll', () => {
    const { add, queue, shown, tick } = setup();
    queue.onScroll();
    add('slow');
    for (let ms = 0; ms < 110; ms += 10) {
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
    const request = { cacheKey: 'same', url: 'http://pi/same' };
    const leave = queue.request(request, () => shown.push('a'));
    queue.request(request, () => shown.push('b'));
    leave();
    tick(0);
    queue.request(request, () => shown.push('c'));
    assert.deepEqual(shown, ['b', 'c']);
    assert.equal(loads.size, 1);
});

test('covers without an answer hold up neither other servers nor their own for long', () => {
    const { add, shown, tick } = setup();
    for (let n = 0; n < 5; n++) add(n, 'dead');
    add('other', 'pi');
    tick(0);
    assert.deepEqual(shown, [0, 1, 2, 3, 'other']);
    tick(10_000);
    assert.deepEqual(shown, [0, 1, 2, 3, 'other', 4]);
});
