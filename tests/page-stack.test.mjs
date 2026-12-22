import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { createPage, navigate: goTo } = (
    await runnerImport('./src/renderer/router/page-stack-state.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

const navigate = (stack, ...target) => goTo(stack, createPage(...target));
const at = (key) => ({ key, pathname: `/${key}` });
const open = () => {
    const current = createPage(0, at('grid'), 'POP');
    return { current, shown: current.id };
};
const ready = (stack) => ({ ...stack, leaving: undefined, shown: stack.current.id });

test('going back shows the same page again and lets the other one leave', () => {
    const grid = open();
    const album = navigate(grid, 1, at('album'), 'PUSH');
    assert.equal(album.previous, grid.current);
    assert.equal(album.shown, grid.current.id);
    assert.equal(album.leaving, undefined);

    const back = navigate(ready(album), 0, at('grid'), 'POP');
    assert.equal(back.current, grid.current);
    assert.equal(back.shown, grid.current.id);
    assert.equal(back.leaving, album.current);
    assert.equal(back.previous, undefined);

    // And forward again while the album is still fading out
    const forward = navigate(back, 1, at('album'), 'POP');
    assert.equal(forward.current, album.current);
    assert.equal(forward.previous, grid.current);
    assert.equal(forward.leaving, undefined);
});

test('replacing the location keeps the page, and it still counts as the one to go back to', () => {
    const sorted = navigate(open(), 0, { key: 'b', pathname: '/grid' }, 'REPLACE');
    assert.equal(sorted.current.id, sorted.shown);
    const album = navigate(sorted, 1, at('album'), 'PUSH');
    const back = navigate(ready(album), 0, { key: 'b', pathname: '/grid' }, 'POP');
    assert.equal(back.current, sorted.current);
});

test('the page on screen stays until the new one is ready, however fast the clicks', () => {
    const grid = open();
    const first = navigate(grid, 1, at('a'), 'PUSH');
    const second = navigate(first, 2, at('b'), 'PUSH');
    assert.equal(second.previous, first.current);
    assert.equal(second.leaving, grid.current);
    assert.equal(second.shown, grid.current.id);

    // Two steps back at once, to a page that is still on screen
    const back = navigate(second, 0, at('grid'), 'POP');
    assert.equal(back.current, grid.current);
    assert.equal(back.leaving, undefined);
});
