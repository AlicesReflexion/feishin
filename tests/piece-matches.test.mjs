/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { pieceRank } = (
    await runnerImport('./src/renderer/features/search/piece-matches.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

const piece = (values) => ({
    name: 'Klaviersonate Nr. 14',
    nameEnglish: 'Sonata for Piano no. 14 in C-sharp minor, op. 27 no. 2 “Moonlight”',
    nickname: null,
    number: 14,
    recordingCount: 1,
    set: null,
    ...values,
});

test('a piece is found by its name, its nickname and its original name', () => {
    assert.equal(pieceRank(piece(), 'sonata for'), 0);
    assert.equal(pieceRank(piece(), 'moonlight'), 0);
    assert.equal(pieceRank(piece(), 'klaviersonate'), 0);
    assert.equal(pieceRank(piece(), 'piano'), 1);
    assert.equal(pieceRank(piece(), 'beethoven sonata'), 2);
});

test('pieces that are not in the library come last', () => {
    assert.equal(pieceRank(piece({ recordingCount: 0 }), 'moonlight'), 3);
});
