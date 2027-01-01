/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { getAncestors, getGenrePath, getSubgenres, hasTile, isGenrePath } = (
    await runnerImport('./src/renderer/features/genres/utils/genre-tree.ts')
).module;

const SCENES = 'Scenes & Movements';

const counts = (all) => new Map(Object.entries(all));

test('main genres are at the top', () => {
    const main = getSubgenres();
    for (const genre of ['Rock', 'Hip Hop', 'Country', 'Krautrock', SCENES]) {
        assert.ok(main.includes(genre), genre);
    }
    assert.ok(!main.includes('Shoegaze'));
    assert.ok(!main.includes('Uncategorised'));
});

test('main genres with more than one album have a tile, except for scenes and places', () => {
    for (const name of ['Rock', 'Hip Hop', 'Punk']) {
        assert.ok(hasTile({ albumCount: 2, name }), name);
        assert.ok(!hasTile({ albumCount: 1, name }), name);
    }
    for (const name of [SCENES, 'Regional Music', 'Shoegaze', 'Uncategorised']) {
        assert.ok(!hasTile({ albumCount: 100, name }), name);
    }
});

test('a path goes through the bigger genre', () => {
    assert.deepEqual(getSubgenres('Alternative Rock').includes('Dream Pop'), true);
    assert.deepEqual(getSubgenres('Neo-Psychedelia').includes('Dream Pop'), true);
    const rock = counts({ 'Alternative Rock': 5, 'Neo-Psychedelia': 3 });
    assert.deepEqual(getGenrePath('Dream Pop', rock), ['Rock', 'Alternative Rock', 'Dream Pop']);
    const psychedelia = counts({ 'Alternative Rock': 3, 'Neo-Psychedelia': 5 });
    assert.deepEqual(getGenrePath('Dream Pop', psychedelia), [
        'Psychedelia',
        'Neo-Psychedelia',
        'Dream Pop',
    ]);
});

test('a path goes through a scene only if it has to', () => {
    const many = counts({ [SCENES]: 100 });
    assert.deepEqual(getGenrePath('J-Pop', many), ['Pop', 'J-Pop']);
    assert.deepEqual(getGenrePath('East Coast Hip Hop', many), ['Hip Hop', 'East Coast Hip Hop']);
    assert.deepEqual(getGenrePath('ABC No Rio Scene', many), [SCENES, 'ABC No Rio Scene']);
});

test('a main genre is the start of its path, even if it is below another one', () => {
    assert.ok(getSubgenres('Northern American Music').includes('Country'));
    assert.deepEqual(getGenrePath('Country', counts({})), ['Country']);
});

test('genres that are not in the tree', () => {
    for (const genre of ['Rap, Hip Hop', 'constructor', '']) {
        assert.deepEqual(getGenrePath(genre, counts({})), [genre]);
        assert.equal(hasTile({ albumCount: 100, name: genre }), false);
        assert.equal(getAncestors(genre).size, 0);
    }
    assert.deepEqual(getSubgenres('Rap, Hip Hop'), []);
});

test('every genre can be reached from the top', () => {
    const reached = new Set(getSubgenres());
    for (const genre of reached) for (const name of getSubgenres(genre)) reached.add(name);
    assert.ok(reached.size > 2500);
    for (const genre of reached) {
        assert.ok(isGenrePath(getGenrePath(genre, counts({}))), genre);
        assert.ok(!getAncestors(genre).has(genre), genre);
    }
});

test('a path has to be one', () => {
    assert.ok(isGenrePath(['Psychedelia', 'Neo-Psychedelia', 'Dream Pop']));
    assert.ok(!isGenrePath(['Alternative Rock', 'Dream Pop']));
    assert.ok(!isGenrePath(['Rock', 'Dream Pop']));
    assert.ok(!isGenrePath([]));
    assert.ok(!isGenrePath(undefined));
});
