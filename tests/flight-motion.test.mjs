import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { easing, FLIGHT_MS, progress } = (
    await runnerImport('./src/renderer/features/shared/cover-flight/flight-motion.ts')
).module;

test('every channel starts gently, never turns back and rests exactly on its end', () => {
    for (const channel of ['scale', 'x', 'y']) {
        const values = Array.from({ length: FLIGHT_MS + 1 }, (_, ms) => progress(channel, ms));
        assert.ok(values[0] < 1e-6);
        assert.ok(values[7] < 0.02, `${channel} jumps to ${values[7]} in the first frame`);
        assert.ok(values.every((value, ms) => value <= 1 && value >= (values[ms - 1] ?? 0) - 1e-9));
        assert.ok(values.at(-1) > 1 - 1e-6);
        assert.match(easing[channel], /^linear\(0\.00000,.*,1\)$/);
    }
    assert.ok(progress('y', 480) > 1 - 1e-6);
    assert.ok(progress('x', 528) > 1 - 1e-6);
});
