import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { createMotion, FLIGHT_MS } = (
    await runnerImport('./src/renderer/features/shared/cover-flight/flight-motion.ts')
).module;

const ways = [
    [-900, -600],
    [1500, 0],
    [0, -300],
    [0, 0],
];
const motions = ways.flatMap(([x, y]) =>
    Array.from({ length: 200 }, () => ({ ...createMotion(x, y), way: { x, y } })),
);
const times = Array.from({ length: FLIGHT_MS + 1 }, (_, ms) => ms);

test('every flight starts gently, strays only a little and rests exactly on its end', () => {
    for (const { easing, progress, style, way } of motions) {
        for (const axis of ['x', 'y']) {
            const values = times.map(progress[axis]);
            const strays = Math.max(-Math.min(...values), Math.max(...values) - 1);
            assert.ok(Math.abs(values[0]) < 1e-6);
            assert.ok(values[7] < 0.02, `${style}: ${axis} jumps to ${values[7]}`);
            assert.ok(strays < 0.09 && strays * Math.abs(way[axis]) < 35, `${style}: ${strays}`);
            assert.ok(Math.abs(values.at(-1) - 1) < 1e-6);
            const lastStep = Math.abs((values.at(-8) - 1) * way[axis]);
            assert.ok(lastStep < 0.5, `${style}: still moves by ${lastStep} px in the last frame`);
            assert.match(easing[axis], /^linear\(-?0\.00000,.*,1\)$/);
        }
    }
});

test('the size never turns back', () => {
    for (const { progress } of motions) {
        const values = times.map(progress.scale);
        assert.ok(values.every((value, ms) => value <= 1 && value >= (values[ms - 1] ?? 0) - 1e-9));
    }
});

test('something is well on its way after 100 ms', () => {
    for (const { progress, style, way } of motions) {
        const gone = Math.hypot(way.x * progress.x(100), way.y * progress.y(100));
        const share = gone / Math.max(1, Math.hypot(way.x, way.y));
        assert.ok(share > 0.1 || !(way.x || way.y), `${style}: only ${share}`);
    }
});

test('a style sits out the next three flights', () => {
    motions.forEach(({ style }, i) => {
        const recent = motions.slice(Math.max(0, i - 3), i);
        assert.ok(recent.every((motion) => motion.style !== style));
    });
});
