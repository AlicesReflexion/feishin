/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { placePieces } = (
    await runnerImport('./src/renderer/features/classical/utils/room-pieces.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

// Every letter is half as wide as it is high
const measure = (text, fontSize) => (text.length * fontSize) / 2;
const piece = (id, fields) => ({
    piece: {
        catalogue: null,
        id,
        key: null,
        name: `Piece ${id}`,
        nameEnglish: null,
        nickname: null,
        number: null,
        opus: null,
        recordingCount: 1,
        seconds: 300,
        set: null,
        ...fields,
    },
});
const person = (id, entries) => ({
    entries,
    life: '1810 to 1849',
    person: { composer: { id }, name: `Person ${id}` },
});
const some = (owner, count) => Array.from({ length: count }, (_, i) => piece(`${owner}-${i}`));
const nocturnes = (numbers) =>
    numbers.map((number) =>
        piece(`n${number}`, { name: `Nocturne No. ${number}`, number, set: 'Nocturnes' }),
    );
const of = (texts, kind) => texts.filter((text) => text.kind === kind);

test('pieces are below their composers, and everything is inside the room', () => {
    const box = { height: 600, left: 100, top: 50, width: 300 };
    const { places, texts } = placePieces(
        [person('a', some('a', 4)), person('b', some('b', 2))],
        99,
        box,
        measure,
    );
    assert.deepEqual(
        places.map(({ id }) => id),
        ['a', 'b'],
    );
    assert.equal(of(texts, 'name').length, 6);
    for (const { composerId, height, kind, width, x, y } of texts) {
        // What is around a name may be beside it
        assert.ok(x >= 94 && x + width <= 400 && y + height <= 650);
        const { place } = places.find(({ id }) => id === composerId);
        if (kind === 'name') assert.ok(y >= place.y + place.size);
    }
    assert.equal(new Set(texts.map(({ key }) => key)).size, texts.length);
    const last = Math.max(
        ...of(texts, 'name')
            .filter((t) => t.composerId === 'a')
            .map((t) => t.y),
    );
    assert.ok(places[1].place.y > last);
});

test('without enough space, there are fewer pieces or none', () => {
    const all = [person('a', some('a', 20)), person('b', some('b', 2))];
    const box = { height: 400, left: 0, top: 0, width: 200 };
    assert.equal(placePieces(all, 99, box, measure), null);
    const { texts } = placePieces(all, 3, box, measure);
    const names = of(texts, 'name');
    assert.equal(names.length, 5);
    assert.deepEqual(
        of(texts, 'more').map(({ composerId, hiddenCount }) => [composerId, hiddenCount]),
        [['a', 17]],
    );
    const crowd = Array.from({ length: 9 }, (_, i) => person(`${i}`, some(i, 1)));
    assert.equal(placePieces(crowd, 1, box, measure), null);
});

test('a series is its name and the numbers', () => {
    const box = { height: 600, left: 0, top: 0, width: 300 };
    const entries = [...nocturnes([9, 2, 1, 20]), ...some('a', 1)];
    const { texts } = placePieces([person('a', entries)], 99, box, measure);
    assert.equal(of(texts, 'set').length, 1);
    assert.deepEqual(
        of(texts, 'number').map(({ text }) => text),
        ['1', '2', '9', '20'],
    );
    assert.equal(of(texts, 'name').length, 1);
    // Two numbers don't tell what they are
    const two = placePieces([person('a', nocturnes([1, 2]))], 99, box, measure);
    assert.deepEqual([of(two.texts, 'set').length, of(two.texts, 'name').length], [0, 2]);
});

test('a wide room has two columns', () => {
    const box = { height: 400, left: 0, top: 0, width: 600 };
    const all = ['a', 'b', 'c', 'd', 'e'].map((id) => person(id, some(id, 2)));
    const { places } = placePieces(all, 99, box, measure);
    assert.deepEqual(
        places.map(({ place }) => place.x),
        [0, 0, 0, 310, 310],
    );
    assert.equal(places[3].place.y, 0);
});

test('longer pieces are larger', () => {
    const box = { height: 600, left: 0, top: 0, width: 400 };
    const entries = [piece('short', { seconds: 120 }), piece('long', { seconds: 4000 })];
    const { texts } = placePieces([person('a', entries)], 99, box, measure);
    const [long, short] = of(texts, 'name');
    assert.deepEqual([long.pieceId, short.pieceId], ['long', 'short']);
    assert.ok(long.fontSize > short.fontSize * 1.5);
    // Of too many, the longest are there, in the order of their names
    const all = some('b', 9).map(({ piece }, i) => ({
        piece: { ...piece, seconds: (i + 1) * 60 },
    }));
    const capped = placePieces([person('b', all)], 3, box, measure);
    assert.deepEqual(
        of(capped.texts, 'name').map(({ pieceId }) => pieceId),
        ['b-6', 'b-7', 'b-8'],
    );
});

test('no word is broken, and a number stays with what it is of', () => {
    const box = { height: 600, left: 0, top: 0, width: 160 };
    const long = piece('long', { name: 'Resurrectionists No. 2', seconds: 5000 });
    const { texts } = placePieces([person('a', [long])], 99, box, measure);
    const [{ fontSize, text }] = of(texts, 'name');
    assert.equal(text, 'Resurrectionists No.\u00a02');
    assert.ok(measure('Resurrectionists', fontSize) <= 144);
});

test('columns are as even as they can be', () => {
    const counts = [1, 1, 1, 1, 1, 6];
    const all = counts.map((count, i) => person(`${i}`, some(i, count)));
    const box = { height: 2000, left: 0, top: 0, width: 440 };
    const { places } = placePieces(all, 99, box, measure);
    const heights = (first) =>
        [all.slice(0, first), all.slice(first)].map((column) => {
            const room = placePieces(column, 99, { ...box, width: 210 }, measure);
            return Math.max(0, ...room.texts.map(({ height, y }) => y + height));
        });
    const longest = [1, 2, 3, 4, 5].map((first) => Math.max(...heights(first)));
    const first = places.filter(({ place }) => place.x === 0).length;
    assert.equal(longest[first - 1], Math.min(...longest));
});

test('the name of a series that is wider than the room has more lines', () => {
    const entries = [1, 2, 3].map((number) =>
        piece(`b${number}`, {
            name: 'Concerto',
            number,
            set: 'Brandenburg Concertos for Everybody',
        }),
    );
    const box = { height: 600, left: 0, top: 0, width: 150 };
    const [set] = of(placePieces([person('a', entries)], 99, box, measure).texts, 'set');
    assert.ok(set.width <= 150 && set.height > 15 * 1.16 * 2);
});
