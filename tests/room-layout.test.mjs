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
const { centerWords, fitWords, getRoomWidths, placeSeats, seatPeople, SLIM_WIDTH } =
    await load('room-layout');
const { getShortNames } = await load('composer-names');
const { layOutBoard } = await load('board-layout');

// Every letter is half as wide as it is high
const measure = (text, fontSize) => (text.length * fontSize) / 2;
const people = (count) =>
    Array.from({ length: count }, (_, i) => ({ count: 1 + ((i * 7) % 20), name: `Person ${i}` }));
const heightOf = ({ fontSize, gap, hidden, rows }) =>
    rows.reduce(
        (sum, row) => sum + Math.max(...row.map(({ size }) => size)) + 4 + fontSize * 1.1,
        gap * (rows.length - 1) + (hidden.length ? 40 : 0),
    );

test('rooms fill the page, and empty ones are slim', () => {
    const widths = getRoomWidths([9, 0, 20, 1, 0, 3], 1400);
    assert.equal(Math.round(widths.reduce((sum, width) => sum + width)), 1400);
    assert.deepEqual([widths[1], widths[4]], [SLIM_WIDTH, SLIM_WIDTH]);
    assert.ok(widths[2] > widths[0] && widths[0] > widths[5] && widths[3] >= 140);
    // Too narrow for what a room should have at least
    const narrow = getRoomWidths([1, 1, 1, 1, 1, 1], 600);
    assert.deepEqual(narrow, [100, 100, 100, 100, 100, 100]);
});

test('everybody has a seat in their order, as large as it can be', () => {
    const room = { height: 560, width: 320 };
    const [few, many] = [4, 14].map((count) => seatPeople(people(count), room, measure));
    for (const seating of [few, many]) {
        assert.deepEqual(seating.hidden, []);
        assert.ok(heightOf(seating) <= room.height);
        for (const row of seating.rows) {
            assert.ok(row.reduce((sum, { width }) => sum + width, 0) <= room.width);
        }
    }
    assert.deepEqual(
        many.rows.flat().map(({ person }) => person.name),
        people(14).map(({ name }) => name),
    );
    assert.ok(few.rows[0][0].size > many.rows[0][0].size);
});

test('of too many people, those with the most pieces are there', () => {
    const room = { height: 400, width: 200 };
    const all = people(60);
    const { hidden, rows } = seatPeople(all, room, measure);
    const shown = rows.flat().map(({ person }) => person.count);
    assert.equal(shown.length + hidden.length, 60);
    assert.ok(shown.length > 3);
    assert.ok(Math.min(...shown) >= Math.max(...hidden.map(({ count }) => count)));
});

test('a name that is wider than the room is smaller, and nobody has to leave for it', () => {
    const room = { height: 400, width: 200 };
    const wide = [{ count: 30, name: 'x'.repeat(40) }, ...people(5)];
    const { hidden, rows } = seatPeople(wide, room, measure);
    assert.deepEqual(hidden, []);
    const [{ fontSize, person, width }] = rows[0];
    assert.ok(measure(person.name, fontSize) <= 192 && width <= 200);
    // Neither is a face wider, where there are few people and much height
    const [[alone]] = seatPeople(
        [{ count: 1, name: 'Bach' }],
        { height: 600, width: 110 },
        measure,
    ).rows;
    assert.ok(alone.size <= 110 && alone.width <= 110);
});

test('words that do not fit are counted', () => {
    const lines = { first: 100, lines: 2, more: 60, width: 300 };
    assert.equal(fitWords([100, 100, 100, 100], lines), 4);
    assert.equal(fitWords([100, 100, 100, 100, 100, 100, 100], lines), 4);
});

test('faces stand next to each other inside their room', () => {
    const room = { height: 560, width: 320 };
    const seating = seatPeople(people(14), room, measure);
    const { bottom, places } = placeSeats(seating, { left: 100, top: 50, width: 320 }, measure);
    assert.equal(places.length, 14);
    assert.ok(Math.abs(bottom - 50 - heightOf(seating)) < 1);
    for (const { person, place } of places) {
        const name = [place.x + place.nameX, measure(person.name, place.fontSize)];
        assert.ok(place.x >= 100 && place.x + place.size <= 420);
        assert.ok(name[0] >= 100 && name[0] + name[1] <= 420);
        assert.ok(place.y >= 50 && place.y + place.size < bottom);
    }
});

test('words are in centred lines', () => {
    assert.deepEqual(centerWords([60, 60, 40], 140), [
        { line: 0, x: 10 },
        { line: 0, x: 70 },
        { line: 1, x: 50 },
    ]);
    assert.deepEqual(centerWords([200], 100), [{ line: 0, x: -50 }]);
});

test('only those who share a name need more than that', () => {
    const composer = (id, name, sortName) => ({ id, name, sortName });
    const names = getShortNames([
        composer('1', 'Johann Sebastian Bach', 'Bach, Johann Sebastian'),
        composer('2', 'Carl Philipp Emanuel Bach', 'Bach, Carl Philipp Emanuel'),
        composer('3', 'Robert Schumann', 'Schumann, Robert'),
        composer('4', 'Clara Schumann', 'Schumann, Clara'),
        composer('5', 'Дмитрий Шостакович', 'Shostakovich, Dmitri'),
        composer('6', 'Mozart, Süßmayr', null),
        composer('7', 'Moondog', 'Moondog'),
    ]);
    assert.deepEqual(
        [...names.values()].sort(),
        [
            'Bach',
            'C. P. E. Bach',
            'Clara Schumann',
            'Moondog',
            'Mozart, Süßmayr',
            'Schumann',
        ].concat('Shostakovich'),
    );
});

test('an opened room has everybody, and is as high as that takes', () => {
    const everybody = Array.from({ length: 90 }, (_, i) => ({
        composer: { id: `${i}` },
        name: `Person ${i}`,
        period: i < 80 ? 'romantic' : 'modern',
    }));
    const board = (open, height) =>
        layOutBoard({
            chosen: new Map(everybody.map(({ composer }) => [composer.id, [{}]])),
            getLife: () => '',
            getTitle: (period) => period,
            hasPieces: false,
            height,
            measure,
            open,
            people: everybody,
            width: 900,
        });
    const overview = board(undefined, 500);
    assert.ok(overview.bottom <= 500 && overview.places.size < 90);
    const { bottom, places, rooms } = board('romantic', 500);
    assert.equal(places.size, 80);
    assert.ok(rooms.every(({ hiddenCount }) => hiddenCount === 0));
    assert.ok(bottom > 500);
    for (const { fontSize, nameY, y } of places.values()) assert.ok(y + nameY + fontSize < bottom);
    assert.ok(board('modern', 500).bottom <= 500);
});
