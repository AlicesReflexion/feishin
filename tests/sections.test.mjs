/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { getDirection, getSection, SECTIONS } = (
    await runnerImport('./src/renderer/router/sections.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

const nameOf = (pathname) => SECTIONS[getSection(pathname)]?.label.split('.').pop();

test('every page finds its section', () => {
    assert.equal(nameOf('/'), 'home');
    assert.equal(nameOf('/library/album-artists'), 'artists');
    assert.equal(nameOf('/library/artists/1/discography'), 'artists');
    assert.equal(nameOf('/library/pieces'), 'pieces');
    assert.equal(nameOf('/library/pieces/wo-1'), 'pieces');
    assert.equal(nameOf('/library/albums/1'), 'albums');
    assert.equal(nameOf('/library/songs'), 'tracks');
    assert.equal(nameOf('/library/genres/1'), 'genres');
});

test('pages outside the sidebar have none', () => {
    assert.equal(getSection('/favorites'), -1);
    assert.equal(getSection('/library/albumsx'), -1);
});

test('pages move the way the selection does', () => {
    assert.equal(getDirection('/', '/library/albums'), 1);
    assert.equal(getDirection('/library/compilations', '/library/albums/1'), -1);
    assert.equal(getDirection('/library/albums', '/library/albums/1'), 0);
    assert.equal(getDirection('/library/album-artists/1', '/library/pieces/wo-1'), 1);
    assert.equal(getDirection('/library/pieces/wo-1', '/library/pieces/wo-2'), 0);
    assert.equal(getDirection('/', '/favorites'), 0);
    assert.equal(getDirection('/favorites', '/'), 0);
});
