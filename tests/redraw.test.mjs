/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { redraw } = (await runnerImport('./src/shared/components/icon/redraw.ts')).module;

const points = (path) =>
    [...path.matchAll(/[ML](\S+) ([^ML]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
const isNear = ([x, y], [toX, toY], distance) => Math.hypot(x - toX, y - toY) <= distance;

test('a shape keeps its corners, more or less', () => {
    const drawn = points(redraw('M8 10H56V38H8Z', 1, 64));
    for (const corner of [
        [8, 10],
        [56, 10],
        [56, 38],
        [8, 38],
    ]) {
        assert.ok(drawn.some((point) => isNear(point, corner, 2.5)));
    }
});

test('a take is always the same, and each one is another', () => {
    const path = 'M20 40C6 46 2 52 8 53S44 40 54 24Q62 12 44 24';
    assert.equal(redraw(path, 1, 64), redraw(path, 1, 64));
    assert.notEqual(redraw(path, 1, 64), redraw(path, 2, 64));
});

test('curves end where they should', () => {
    const last = (path) => points(redraw(path, 0, 64, 0)).at(-1);
    assert.deepEqual(last('M0 0C10 0 20 10 20 20'), [20, 20]);
    assert.deepEqual(last('M0 0C10 0 20 10 20 20S30 40 40 40'), [40, 40]);
    assert.deepEqual(last('M0 0Q10 0 20 20 30 40 40 40'), [40, 40]);
});

test('numbers can be packed, and a closed line goes on past its start', () => {
    const drawn = points(redraw('M-30-.5L.3 30L30-.5Z', 0, 64, 0));
    assert.deepEqual(drawn[0], [-30, -0.5]);
    assert.ok(isNear(drawn.at(-1), [-30, -0.5], 1.5));
    assert.notDeepEqual(drawn.at(-1), [-30, -0.5]);
});
