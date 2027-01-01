/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const load = async (path) =>
    (
        await runnerImport(`./src/renderer/${path}.ts`, {
            resolve: { alias: { '/@': resolve('src') } },
        })
    ).module;
const utils = 'features/classical/utils';
const { getUsualMinutes, toVersions } = await load(`${utils}/piece-recordings`);
const { getNameWithOpus, getPeriods, getVoiceName } = await load(`${utils}/piece-facts`);
const { getSetName, toPlural } = await load(`${utils}/set-names`);
const { getPieceLabels, getPieceNames } = await load(`${utils}/piece-labels`);

const part = (values) => ({
    movementId: null,
    pieceId: 'wo-1',
    title: null,
    version: null,
    ...values,
});
const player = (role, name, artistId = name) => ({ artistId, name, plays: [], role, solo: false });
const song = (id, values) => ({
    parts: [part()],
    performers: [],
    recordedFrom: null,
    recordedTo: null,
    song: { duration: 60_000, id },
    ...values,
});
const album = { albumArtistName: 'Chopin', albumArtists: [], name: 'Album', releaseYear: 2020 };
const composer = { artist: { id: 'ar-c' }, name: 'Chopin' };
const versionOf = (songs, values) =>
    toVersions([{ album: { ...album, ...values }, songs }], 'wo-1', composer)[0];
const nameOf = ({ main }) => main.map(({ name }) => name).join(', ');

test('a version is known by its conductor, unless few people play it', () => {
    const orchestra = player('orchestra', 'Orchestra');
    const conductor = player('conductor', 'Conductor');
    const singers = ['A', 'B', 'C'].map((name) => player('voice', name));
    const main = (...performers) => nameOf(versionOf([song('1', { performers })]));
    assert.equal(main(orchestra, conductor), 'Conductor');
    assert.equal(main(orchestra, conductor, player('instrument', 'Pianist')), 'Pianist');
    assert.equal(main(...singers, orchestra, conductor), 'Conductor');
    assert.equal(main(...singers), 'A, B');
    assert.equal(main(player('instrument', 'Pianist'), player('instrument', 'C', 'ar-c')), 'C');
});

test('without performers, the album tells who plays', () => {
    const albumArtists = [
        { id: 'ar-c', name: 'Chopin' },
        { id: 'ar-1', name: 'Martha Argerich' },
    ];
    assert.equal(nameOf(versionOf([song('1')], { albumArtists })), 'Martha Argerich');
    assert.equal(nameOf(versionOf([song('1')], { albumArtists: [albumArtists[0]] })), 'Chopin');
});

test('a version knows its year, its length and what it is a part of', () => {
    const movement = part({ movementId: 'mo-1', title: 'Adagio' });
    const whole = versionOf([
        song('1', { parts: [movement], recordedFrom: '1981-05' }),
        song('2', { parts: [part({ movementId: 'mo-2' })], recordedTo: '1979' }),
    ]);
    assert.equal(whole.year, 1979);
    assert.equal(whole.duration, 120_000);
    assert.equal(whole.movement, null);
    assert.equal(versionOf([song('1')]).year, 2020);
    assert.equal(versionOf([song('1', { parts: [movement] })]).movement, 'Adagio');
});

test('arrangements tell by whom', () => {
    const arrangement = (version, performed) =>
        versionOf([song('1', { parts: [part({ performed, version })] })]).arrangement;
    assert.equal(arrangement(null, null), null);
    assert.equal(arrangement('arrangement', null), '');
    assert.equal(arrangement('arrangement', { arrangers: ['Busoni'], note: null }), 'Busoni');
    assert.equal(
        arrangement('version', { arrangers: [], note: 'Süßmayr Edition; soprano solo' }),
        'Süßmayr Edition',
    );
});

test('the usual length is that of whole versions', () => {
    const version = (minutes, values) => ({
        arrangement: null,
        duration: minutes * 60_000,
        movementIds: [null],
        ...values,
    });
    assert.equal(getUsualMinutes([]), null);
    assert.equal(getUsualMinutes([version(4, { movementIds: ['mo-1'] })]), null);
    assert.equal(getUsualMinutes([version(0.3)]), 1);
    assert.equal(getUsualMinutes([version(14, { arrangement: '' }), version(10)]), 10);
    assert.equal(getUsualMinutes([version(14, { arrangement: '' })]), 14);
    assert.equal(getUsualMinutes([version(128.5)]), 130);
});

test('excerpts tell nothing about the usual length', () => {
    const movement = (id, depth = 0) => ({ depth, id });
    const minutes = (movements, ...versions) =>
        getUsualMinutes(
            versions.map(([length, ...movementIds]) => ({
                arrangement: null,
                duration: length * 60_000,
                movementIds,
            })),
            movements,
        );
    const sonata = ['1', '2', '3'].map((id) => movement(id));
    assert.equal(minutes(sonata, [10, '1', '2'], [15, '1', '2', '3'], [4, '1']), 10);
    assert.equal(minutes([...sonata, movement('4')], [10, '1', '2'], [28, null]), 28);
    const opera = [
        movement('I'),
        movement('1', 1),
        movement('2', 1),
        movement('II'),
        movement('3', 1),
        movement('4', 1),
        movement('5', 1),
        movement('6', 1),
    ];
    assert.equal(minutes(opera, [12, '1', '3']), null);
    assert.equal(minutes(opera, [25, 'I', '3', '4']), 25);
    assert.equal(minutes(undefined, [25, '1', '2']), null);
    // Of a collection, its pieces are played, and not its movements
    const nocturnes = ['1', '2'].map((id) => song(id, { parts: [part({ pieceId: `wo-${id}a` })] }));
    assert.equal(getUsualMinutes([versionOf(nocturnes)], []), 2);
    // Those of another version
    assert.equal(minutes(sonata, [50, 'a', 'b', 'c'], [20, 'a']), 50);
});

test('periods have short names', () => {
    const periods = ['Romantic music', 'classicism', 'classical music', 'Classical period'];
    assert.deepEqual(getPeriods({ periods }), ['Romantic', 'Classical']);
});

test('instruments of an opening are spelled out', () => {
    assert.equal(getVoiceName('vl 1'), 'violin');
    assert.equal(getVoiceName('melody'), 'melody');
    assert.equal(getVoiceName('pf'), null);
    assert.equal(getVoiceName(null), null);
});

const piece = (name, number, values) => ({
    catalogue: null,
    name,
    nameEnglish: null,
    nickname: null,
    number,
    opus: null,
    parentId: null,
    position: null,
    set: null,
    ...values,
});

test('pieces are numbers where their names tell nothing else', () => {
    const labels = (pieces) => getPieceLabels(pieces).map(({ text }) => text);
    const symphonies = [1, 2].map((n) => piece(`Symphony no. ${n} in D major`, n));
    assert.deepEqual(labels(symphonies), ['1', '2']);
    const sonatas = [4, 5, 6].map((n) =>
        piece(`Sonata no. ${n}`, n, {
            parentId: n > 4 ? 'wo-1' : null,
            position: n > 4 ? n - 4 : null,
        }),
    );
    assert.deepEqual(labels(sonatas), ['4', '5', '6']);
    const songs = ['Gute Nacht', 'Der Lindenbaum'].map((name, i) =>
        piece(name, null, { parentId: 'wo-1', position: i + 1 }),
    );
    assert.deepEqual(labels(songs), ['Gute Nacht', 'Der Lindenbaum']);
    const inventions = [1, 1, 2, 3, 4].map((n, i) =>
        piece(i === 1 ? 'Invention no. 1 (variante)' : `Invention no. ${n}`, n),
    );
    assert.deepEqual(labels(inventions), ['1', 'Invention No. 1 (variante)', '2', '3', '4']);
    const books = [1, 2, 1, 2].map((n, i) =>
        piece(`Prelude and Fugue no. ${n}`, n, { catalogue: `BWV ${846 + i}` }),
    );
    assert.equal(labels(books)[2], 'Prelude and Fugue No. 1, BWV 848');
    assert.deepEqual(getPieceNames(books.slice(1, 3)), [
        'Prelude and Fugue No. 2',
        'Prelude and Fugue No. 1',
    ]);
    assert.equal(getPieceNames(books)[0], 'Prelude and Fugue No. 1, BWV 846');
});

test('a collection is named with its opus', () => {
    assert.equal(
        getNameWithOpus(piece('Nocturnes, op. 15', null, { opus: 'op. 15' })),
        'Nocturnes, Op. 15',
    );
    assert.equal(getNameWithOpus(piece('Gymnopédies', null)), 'Gymnopédies');
});

test('kinds of work are many', () => {
    for (const [kind, expected] of [
        ['Symphony', 'Symphonies'],
        ['song-cycle', 'Song Cycles'],
        ['Waltz', 'Waltzes'],
        ['mass', 'Masses'],
        ['variations', 'Variations'],
        ['incidental music', 'Incidental Music'],
        ['Prelude and Fugue', 'Preludes and Fugues'],
        ['Trio for Baryton, Viola, and Cello', 'Trios for Baryton, Viola, and Cello'],
        ['Стихи', 'Стихи'],
    ]) {
        assert.equal(toPlural(kind), expected);
    }
});

test('a series in another language has its name in English', () => {
    const suite = piece('Französische Suite Nr. 6', 6, {
        nameEnglish: 'French Suite No. 6 in E major, BWV 817',
        set: 'Französische Suite',
    });
    assert.equal(getSetName([suite]), 'French Suites');
});
