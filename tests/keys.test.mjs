/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const load = async (name) =>
    (
        await runnerImport(`./src/renderer/features/classical/utils/${name}.ts`, {
            resolve: { alias: { '/@': resolve('src') } },
        })
    ).module;
const [{ getKeyId, KEYS }, { isChosen }] = await Promise.all([load('keys'), load('piece-kinds')]);

test('every key is on the circle once, each a fifth above the one before it', () => {
    assert.equal(new Set(KEYS.map(({ id }) => id)).size, 24);
    const steps = { A: 9, B: 11, C: 0, D: 2, E: 4, F: 5, G: 7 };
    const pitches = KEYS.map(({ tonic }) => {
        const [letter, sign] = tonic.split('-');
        return steps[letter] + { flat: -1, sharp: 1 }[sign] || steps[letter];
    });
    for (const start of [0, 12]) {
        for (let i = 1; i < 12; i++) {
            assert.equal((pitches[start + i] - pitches[start + i - 1] + 24) % 12, 7);
        }
    }
    // The minor key a third below has the same notes
    for (let i = 0; i < 12; i++) assert.equal((pitches[i] - pitches[i + 12] + 24) % 12, 3);
});

test('a key has the name of its chord', () => {
    const labels = new Map(KEYS.map(({ id, label }) => [id, label]));
    assert.equal(labels.get('C major'), 'C');
    assert.equal(labels.get('C-sharp minor'), 'C\u266fm');
    assert.equal(labels.get('B-flat major'), 'B\u266d');
});

test('a key with two names is one, and what is not a key is none', () => {
    assert.equal(getKeyId('C-sharp minor'), 'C-sharp minor');
    assert.equal(getKeyId('D-sharp minor'), 'E-flat minor');
    assert.equal(getKeyId('G-flat major'), 'F-sharp major');
    assert.equal(getKeyId('D dorian'), null);
    assert.equal(getKeyId(null), null);
});

test('a chosen key only leaves the pieces in it', () => {
    const entry = (key) => ({ form: 'sonatas', piece: { key }, players: 'piano' });
    assert.equal(isChosen(entry('D-sharp minor'), { key: 'E-flat minor' }), true);
    assert.equal(isChosen(entry(null), { key: 'E-flat minor' }), false);
    assert.equal(isChosen(entry(null), { form: 'sonatas' }), true);
});
