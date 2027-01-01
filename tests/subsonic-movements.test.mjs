import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { toMovements } = (
    await runnerImport('./src/renderer/api/subsonic/subsonic-movements.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

test('movements are as deep as what they are in, and not there twice', () => {
    const rows = {
        id: ['a1', 's1b', 's1', 's1c', 'a2'],
        key: [null, null, null, null, null],
        numeral: ['I', null, null, null, 'II'],
        parentId: [null, 'a1', 'a1', 'a1', null],
        position: [1, null, 1, null, 2],
        title: ['Act I', 'Scene 1', 'Scene 1', 'Scene 1', 'Act II'],
    };
    assert.deepEqual(
        toMovements(rows).map(({ depth, id }) => [id, depth]),
        [
            ['a1', 0],
            ['s1', 1],
            ['a2', 0],
        ],
    );
});
