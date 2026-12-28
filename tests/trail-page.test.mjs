/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const load = async (name) =>
    (
        await runnerImport(resolve('src/renderer/features/songs/components/trail', name), {
            resolve: { alias: { '/@': resolve('src') } },
        })
    ).module;
const [{ getTrailNotes }, layout] = await Promise.all([
    load('trail-notes.ts'),
    load('trail-layout.ts'),
]);
const { notes: wordings } = JSON.parse(readFileSync('src/i18n/locales/en.json', 'utf8')).page
    .trackTrail;

const LINKS = Object.keys(wordings);
const step = (id, link, year, artists = ['Nas']) => ({
    id: String(id),
    link,
    song: {
        artistName: artists.join(' & '),
        artists: artists.map((name) => ({ id: name, name })),
        originalYear: year ?? null,
        releaseYear: null,
    },
});
const wordingOf = ({ key }) => {
    const [, , , link, number] = key.split('.');
    return wordings[link][number] ?? wordings[link][`${number}_other`];
};

test('all wordings of each link are used, and never the same one twice in a row', () => {
    for (const link of LINKS) {
        // Older and newer in turns
        const steps = Array.from({ length: 800 }, (_, i) => step(i, link, 1980 + (i % 3) * 10));
        const notes = [...getTrailNotes(steps).values()].map(({ key }) => key);
        assert.equal(notes.length, 799);
        assert(notes.every((key, i) => key !== notes[i - 1]));
        const wanted = new Set(Object.keys(wordings[link]).map((key) => key.split('_')[0]));
        assert.equal(new Set(notes).size, wanted.size, link);
    }
});

test('no note names a year that is missing, or an order that does not fit', () => {
    for (const [from, to] of [
        [undefined, undefined],
        [1990, undefined],
        [undefined, 1990],
        [1990, 1990],
        [1990, 1980],
        [1980, 1990],
    ]) {
        for (const link of LINKS) {
            for (let i = 0; i < 100; i++) {
                const steps = [step('a', 'none', from), step(i, link, to)];
                const note = getTrailNotes(steps).get(String(i));
                const wording = wordingOf(note);
                if (wording.includes('{{year}}')) assert(note.values.year, wording);
                if (wording.includes('{{count}}')) assert(note.values.count > 0, wording);
                if (wording === wordings.sampledBy[6]) assert(to > from);
                if (wording === wordings.coverOf[3] && from) assert(to <= from);
            }
        }
    }
});

test('a note stays the same while the trail goes on', () => {
    const steps = Array.from({ length: 30 }, (_, i) => step(i, LINKS[i % LINKS.length], 1990 + i));
    const notes = getTrailNotes(steps);
    getTrailNotes(steps.slice(0, 10)).forEach((note, id) => assert.deepEqual(note, notes.get(id)));
});

test('a note is about the artist that both songs have', () => {
    const steps = [
        step(1, 'none', 1990, ['Jay', 'Nas']),
        step(2, 'sameArtist', 1991, ['Q', 'Nas']),
    ];
    assert.equal(getTrailNotes(steps).get('2').values.artist, 'Nas');
});

test('songs are at their years, and those without one below the song before', () => {
    const axis = layout.createAxis(700, 2027);
    const years = [undefined, 1990, undefined, 2020, 1930, 2090];
    const places = layout.placeSteps(
        years.map((year, i) => step(i, 'none', year)),
        axis,
    );
    assert.equal(places[0], axis.xOf(1990));
    assert.equal(places[2], places[1]);
    assert(places[3] > places[2]);
    assert.deepEqual([places[4], places[5]], [54, 646]);
    assert.deepEqual(
        axis.decades.map(({ year }) => year),
        [1960, 1970, 1980, 1990, 2000, 2010, 2020],
    );
    // Too narrow for each decade
    assert.equal(layout.createAxis(320, 2027).decades[1].year, 1980);
});

test('a note is inside of the page, and beside the sleeves', () => {
    const axis = layout.createAxis(500);
    for (let x1 = 54; x1 <= 446; x1 += 28) {
        for (let x2 = 54; x2 <= 446; x2 += 28) {
            const place = layout.placeNote(x1, x2, axis, 180, true);
            const note = { height: 40, width: Math.min(180, place.room) };
            const { x, y } = layout.positionNote(place, x2, axis, note);
            assert(x >= 0 && x + note.width <= 500);
            // Not on the sleeve below
            assert(y + 40 < layout.ROW - 42 || x > x2 + 42 || x + note.width < x2 - 42);
        }
    }
});
