import assert from 'node:assert/strict';
import test from 'node:test';

import {
    gridItems,
    gridPages,
    gridRange,
    gridSlice,
    keepPages,
    pageStart,
} from '../src/renderer/features/shared/components/walnut/grid-window.ts';

test('a deep return includes both sides of a page break without loading the prefix', () => {
    const layout = { columns: 5, height: 750, rowHeight: 300.5, top: 120 };
    const offset = layout.top + 11999 * layout.rowHeight + 43;
    const { start, end } = gridRange(layout, offset);
    assert.deepEqual([start, end], [59985, 60030]);
    assert.equal(offset - layout.top - (start / layout.columns + 2) * layout.rowHeight, 43);
    assert.deepEqual(gridPages(start, end, 60, 1001, {}), { first: 998, last: 1000 });
    assert.equal(gridRange(layout, 0).start, 0);
    // Even when a tall header pushes the grid below the viewport, a row still mounts for measurement.
    assert.deepEqual(gridRange({ ...layout, top: 2000 }, 0), { end: 5, start: 0 });

    // Removing Various Artists on an earlier page shifts the display boundary by one.
    assert.equal(pageStart(1000, 60, { 2: 1 }), 59999);
    assert.equal(gridPages(59980, 59999, 60, 1001, { 2: 1 }).last, 999);
    assert.equal(gridPages(59980, 60020, 60, 1000, {}).last, 999);
});

test('three whole rows are ready below the last one on screen', () => {
    const layout = { columns: 5, height: 750, rowHeight: 300, top: 120 };
    // From row 10 flush with the top to only its last pixel left
    for (const [offset, lastRow] of [[3000, 12], [3170, 13], [3299, 13]]) {
        const { end } = gridRange(layout, layout.top + offset);
        assert.ok(end / layout.columns - 1 - lastRow >= 3);
    }
    // At the top of the page rows 0 to 2 are on screen, and it is not many more than three either
    assert.deepEqual(gridRange(layout, 0), { end: 30, start: 0 });
});

test('page boundaries account for hidden, repeated and missing items', () => {
    const page = (ids, totalRecordCount = null) => ({
        items: ids.map((id) => ({ id })),
        totalRecordCount,
    });
    const a = page(['a', 'hidden', 'b']);
    const b = page(['b', 'c', 'd']);
    const result = gridItems([a, b], 0, 2, 3, {}, (item) => item.id === 'hidden');
    assert.deepEqual(result.nextSkipped, { 0: 1, 1: 1 });
    assert.equal(result.count, 4);
    assert.equal(result.more, true);
    assert.equal(result.tiles.get(2).id, 'c');
    const last = gridItems([b, page(['e'])], 1, 3, 3, result.nextSkipped);
    assert.equal(last.more, false);
    assert.equal(last.count, 5);
    assert.equal(last.tiles.get(4).id, 'e');
    assert.equal(pageStart(3, 3, last.nextSkipped), 5);
    assert.equal(gridItems([a, a], 0, 2, 3, {}).more, false);
    assert.equal(gridItems([page(['a', 'b', 'c'], 3)], 0, 1, 3, {}).more, false);
});

test('exclusive boundaries and returns to a shortened list', () => {
    assert.equal(gridPages(40, 60, 60, 3, {}).last, 0);
    assert.equal(gridPages(40, 61, 60, 3, {}).last, 1);
    assert.equal(gridPages(40, 59, 60, 3, {0: 1}).last, 0);
    assert.deepEqual(gridSlice(900, 940, 11), {end: 11, start: 0});
    assert.deepEqual(gridSlice(900, 940, 151, 5), {end: 151, start: 115});
    assert.deepEqual(gridSlice(900, 940, 0), {end: 0, start: 0});
});

test('keepPages retains adjacent pages across jitter without expanding big jumps', () => {
    assert.deepEqual(keepPages({ first: 0, last: 1 }, { first: 0, last: 0 }), { first: 0, last: 1 });
    assert.deepEqual(keepPages({ first: 0, last: 1 }, { first: 1, last: 2 }), { first: 0, last: 2 });
    assert.deepEqual(keepPages({ first: 0, last: 2 }, { first: 2, last: 3 }), { first: 1, last: 3 });
    assert.deepEqual(keepPages({ first: 0, last: 1 }, { first: 49, last: 50 }), {
        first: 49,
        last: 50,
    });
});
