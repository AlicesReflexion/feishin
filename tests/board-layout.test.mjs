/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { layOutBoard } = (
    await runnerImport('./src/renderer/features/classical/utils/board-layout.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

const person = (id, period) => ({ composer: { id }, name: id, period });
const entry = (id) => ({
    piece: {
        id,
        name: id,
        nameEnglish: null,
        nickname: null,
        number: null,
        seconds: 60,
        set: null,
    },
});
const people = [
    person('Bach', 'baroque'),
    person('Liszt', 'romantic'),
    person('Grieg', 'romantic'),
];
const layOut = (other) =>
    layOutBoard({
        chosen: new Map(people.map(({ composer: { id } }) => [id, [{ ...entry(id) }]])),
        getLife: () => '',
        getTitle: (period) => period,
        hasPieces: true,
        height: 700,
        measure: (text, fontSize) => text.length * fontSize * 0.5,
        people,
        width: 1400,
        ...other,
    });
const getIds = ({ texts }) => texts.flatMap(({ pieceId }) => pieceId ?? []);

test('an opened room has its pieces, and those who are in the others are gone', () => {
    const { places, rooms, texts } = layOut({ open: 'romantic' });
    assert.deepEqual(getIds({ texts }), ['Liszt', 'Grieg']);
    assert.deepEqual([...places.keys()], ['Liszt', 'Grieg']);
    const [baroque, classical] = rooms;
    assert.deepEqual([baroque.isSlim, baroque.isEmpty], [true, false]);
    assert.deepEqual([classical.isSlim, classical.isEmpty], [true, true]);
});

test('without space for the pieces there are only the people', () => {
    assert.deepEqual(getIds(layOut()), ['Bach', 'Liszt', 'Grieg']);
    const { places, texts } = layOut({ height: 160 });
    assert.equal(texts.length, 0);
    assert.equal(places.size, 3);
});
