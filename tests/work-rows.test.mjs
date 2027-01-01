/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { getWorkRows } = (
    await runnerImport('./src/renderer/features/classical/utils/work-rows.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

const piece = (id, values) => ({
    catalogue: null,
    firstYear: null,
    form: null,
    id,
    isCollection: false,
    lastYear: null,
    name: id,
    nameEnglish: null,
    nickname: null,
    number: null,
    opus: null,
    parentId: null,
    position: null,
    premiered: null,
    published: null,
    recordingCount: 0,
    set: null,
    ...values,
});
const owned = { recordingCount: 1 };
const series = (set, count, values) =>
    Array.from({ length: count }, (_, i) =>
        piece(`${set} no. ${i + 1}`, { form: set.toLowerCase(), number: i + 1, set, ...values }),
    );
const rows = (pieces) =>
    getWorkRows(pieces).map(({ name, ownedCount, pieces }) => [name, ownedCount, pieces.length]);

test('a series is only what has a number', () => {
    const symphonies = series('Symphony', 9);
    symphonies[4].recordingCount = 2;
    const battle = piece('battle', { form: 'symphony', set: 'Symphony' });
    assert.deepEqual(rows([battle, ...symphonies.reverse()]), [
        ['Symphonies', 1, 9],
        [null, 0, 1],
    ]);
    assert.deepEqual(
        getWorkRows(symphonies)[0].pieces.map(({ number }) => number),
        [1, 2, 3, 4, 5, 6, 7, 8, 9],
    );
});

test('a collection is a row if the library has some of it, or else one thing', () => {
    const etudes = (id, opus, values) => [
        piece(id, { form: 'étude', isCollection: true, name: 'Études', opus }),
        ...[3, 1, 2].map((position) =>
            piece(`${id} ${position}`, { form: 'étude', parentId: id, position, ...values }),
        ),
    ];
    const all = [...etudes('a', 'op. 10', owned), ...etudes('b', 'op. 25')];
    assert.deepEqual(rows(all), [
        ['Études, Op. 10', 3, 3],
        [null, 0, 1],
    ]);
    const [{ collection, pieces }, rest] = getWorkRows(all);
    assert.equal(collection.id, 'a');
    assert.deepEqual(
        pieces.map(({ id }) => id),
        ['a 1', 'a 2', 'a 3'],
    );
    assert.deepEqual(
        rest.pieces.map(({ id }) => id),
        ['b'],
    );
});

test('a collection that is only there as a whole is not lost', () => {
    const op9 = piece('op9', { isCollection: true, ...owned });
    const nocturnes = series('Nocturne', 3, { parentId: 'op9' });
    assert.deepEqual(rows([op9, ...nocturnes]), [
        ['Nocturnes', 0, 3],
        [null, 1, 1],
    ]);
    assert.deepEqual(rows([op9, { ...nocturnes[0], ...owned }, ...nocturnes.slice(1)]), [
        ['Nocturnes', 1, 3],
    ]);
});

test('a collection of numbered pieces is not there twice', () => {
    const quartets = series('Quartet', 6, { parentId: 'op18' });
    const op18 = piece('op18', { form: 'quartet', isCollection: true });
    assert.deepEqual(rows([op18, ...quartets]), [['Quartets', 0, 6]]);
});

test('the rest goes by kind, and what is left is at the end', () => {
    const songs = [1900, 1890, 1880].map((firstYear) =>
        piece(`song ${firstYear}`, { firstYear, form: 'Song' }),
    );
    const operas = ['A', 'B', 'C'].map((id) => piece(id, { form: 'opera', ...owned }));
    const others = [1, 2, 3, 4].map((id) => piece(`other ${id}`, owned));
    const all = [...others, ...songs, ...operas];
    assert.deepEqual(rows(all), [
        ['Operas', 3, 3],
        ['Songs', 0, 3],
        [null, 4, 4],
    ]);
    assert.deepEqual(
        getWorkRows(all)[1].pieces.map(({ firstYear }) => firstYear),
        [1880, 1890, 1900],
    );
});
