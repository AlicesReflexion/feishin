/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const load = async (file) =>
    (await runnerImport(file, { resolve: { alias: { '/@': resolve('src') } } })).module;
const { LibraryData } = await load('./src/renderer/api/subsonic/library/library-data.ts');
const { answer } = await load('./src/renderer/api/subsonic/library/library-answers.ts');

const columns = (defaults, rows) => ({
    id: [],
    ...Object.fromEntries(
        Object.keys(defaults).map((name) => [
            name,
            rows.map((row) => (name in row ? row[name] : defaults[name])),
        ]),
    ),
});
const albums = (rows) =>
    columns(
        {
            artists: ['ar-9'],
            created: 0,
            discTitles: [],
            genres: [],
            id: '',
            name: '',
            path: '',
            recordLabels: [],
            releaseTypes: [],
            year: null,
        },
        rows,
    );
const artists = (rows) =>
    columns({ albumCount: 1, coverArt: null, id: '', name: '', roles: [], sortName: null }, rows);
const composers = (rows) =>
    columns(
        {
            artists: [],
            born: null,
            died: '1849',
            firstYear: null,
            id: '',
            lastYear: null,
            name: '',
            periods: [],
            sortName: null,
        },
        rows,
    );
const pieces = (rows) =>
    columns(
        {
            catalogue: null,
            composerId: 'co-1',
            id: '',
            inLibrary: true,
            isCollection: false,
            listed: true,
            name: '',
            nameEnglish: null,
            nickname: null,
            number: null,
            opus: null,
            parentId: null,
            position: null,
            set: null,
            versionOf: null,
        },
        rows,
    );

// `albumSongs` has the songs of each album, and each is what it performs: [piece, movement, version]
const library = (albumSongs, tables = {}) => {
    const songs = Object.entries(albumSongs).flatMap(([albumId, all]) =>
        all.map((parts, i) => ({ albumId, id: `tr-${albumId}-${i + 1}`, parts, track: i + 1 })),
    );
    return new LibraryData({
        musicFolders: ['Music'],
        revision: '1',
        tables: {
            albums: albums(Object.keys(albumSongs).map((id) => ({ id, name: `Album ${id}` }))),
            artists: artists([
                { id: 'ar-1', name: 'Fryderyk Chopin' },
                { albumCount: 0, id: 'ar-2', name: 'Chopin, Liszt' },
                { id: 'ar-9', name: 'Pianist' },
            ]),
            composers: composers([
                { artists: ['ar-2', 'ar-1'], id: 'co-1', name: 'Fryderyk Chopin' },
            ]),
            genres: { id: [] },
            performances: columns(
                { id: '', performers: [], pieces: [], recordedFrom: null },
                songs
                    .filter(({ parts }) => parts.length)
                    .map(({ id, parts }) => ({
                        id,
                        performers: [
                            {
                                artist: 'ar-9',
                                name: 'Pianist',
                                plays: ['piano'],
                                role: 'instrument',
                                solo: false,
                            },
                        ],
                        pieces: parts.map(([piece, movement = null, version = null]) => ({
                            movement,
                            numeral: null,
                            performed: null,
                            piece,
                            place: [],
                            title: movement,
                            version,
                            within: [],
                        })),
                        recordedFrom: '1967-05',
                    })),
            ),
            pieces: pieces(
                [...new Set(songs.flatMap(({ parts }) => parts.map(([piece]) => piece)))].map(
                    (id) => ({ id, name: id }),
                ),
            ),
            relations: { id: [] },
            songs: columns(
                {
                    albumId: '',
                    artists: [],
                    contributors: [],
                    created: 0,
                    discNumber: null,
                    duration: 60,
                    genres: [],
                    id: '',
                    title: '',
                    track: null,
                },
                songs,
            ),
            userAlbums: { id: [] },
            userArtists: { id: [] },
            userSongs: { id: [] },
            ...tables,
        },
        version: 1,
    });
};
const ask = (data, endpoint, params) =>
    answer(
        data,
        endpoint,
        Object.fromEntries(Object.entries(params).map(([name, value]) => [name, [String(value)]])),
    )?.body.value;
const sections = (data, id) =>
    ask(data, 'programme', { id })?.sections.map(({ pieceId, songs }) => [
        pieceId,
        songs.map((song) => song.id.split('-').at(-1)).join(' '),
    ]);
const recordings = (data, id) =>
    ask(data, 'piece', { id }).recordings.map(({ album, songs }) => [
        album.id,
        songs.map((song) => song.id.split('-').at(-1)).join(' '),
    ]);

test('an album is divided into its pieces', () => {
    const data = library({
        'al-1': [
            [['sonata', 'I']],
            [['sonata', 'II']],
            // A movement that goes on
            [['sonata', 'II']],
            [],
            [],
            [['waltz']],
            // Another one that starts with the end of the sonata
            [['nocturne'], ['sonata', 'III']],
        ],
    });
    assert.deepEqual(sections(data, 'al-1'), [
        ['sonata', '1 2 3'],
        [null, '4 5'],
        ['waltz', '6'],
        ['nocturne', '7'],
    ]);
    assert.deepEqual(recordings(data, 'sonata'), [['al-1', '1 2 3 7']]);
    assert.deepEqual(recordings(data, 'nocturne'), [['al-1', '7']]);
    const { composers, pieces } = ask(data, 'programme', { id: 'al-1' });
    assert.deepEqual(
        pieces.map(({ id, recordingCount }) => [id, recordingCount]),
        [
            ['sonata', 1],
            ['waltz', 1],
            ['nocturne', 1],
        ],
    );
    // The one with albums, not "Chopin, Liszt"
    assert.equal(composers[0].artist.id, 'ar-1');
});

test('a piece that is there twice has two recordings', () => {
    const data = library({
        'al-1': [
            [['sonata', 'I']],
            [['sonata', 'II']],
            [['sonata', 'I']],
            [['sonata', 'II']],
            [['waltz']],
            [['waltz', null, 'arrangement']],
        ],
        'al-2': [[['sonata', 'I']]],
    });
    assert.deepEqual(sections(data, 'al-1'), [
        ['sonata', '1 2'],
        ['sonata', '3 4'],
        ['waltz', '5'],
        ['waltz', '6'],
    ]);
    assert.deepEqual(recordings(data, 'sonata'), [
        ['al-1', '1 2'],
        ['al-1', '3 4'],
        ['al-2', '1'],
    ]);
    assert.deepEqual(recordings(data, 'waltz'), [
        ['al-1', '5'],
        ['al-1', '6'],
    ]);
});

test('a song that is the original and an arrangement is the arrangement', () => {
    const data = library({
        'al-1': [
            [
                ['sonata', 'I'],
                ['sonata', 'I', 'arrangement'],
            ],
            [
                ['fugue', null, 'arrangement'],
                ['fugue', 'Prelude', 'arrangement'],
            ],
        ],
    });
    const { sections } = ask(data, 'programme', { id: 'al-1' });
    assert.deepEqual(
        sections.map(({ songs }) =>
            songs[0].parts.map(({ movementId, version }) => [movementId, version]),
        ),
        [[['I', 'arrangement']], [['Prelude', 'arrangement']]],
    );
});

test('albums without classical music have no programme', () => {
    const data = library({ 'al-1': [[], []], 'al-2': [[['waltz']]] });
    assert.equal(ask(data, 'programme', { id: 'al-1' }), null);
    assert.equal(ask(data, 'programme', { id: 'al-3' }), null);
    assert.equal(ask(data, 'piece', { id: 'wo-1' }), null);
    assert.equal(ask(data, 'composerWorks', { id: 'ar-9' }), null);
    assert.deepEqual(ask(data, 'songPieces', { id: 'tr-al-1-1' }), { composers: [], pieces: [] });
});

test('a whole piece over several songs is one recording, and by others it is another one', () => {
    const data = library({ 'al-1': [[['quartet']], [['quartet']], [['quartet']], [['quartet']]] });
    const change = (id, row) => {
        const before = data.tables.performances.get(id);
        data.tables.performances.set(id, { ...before, ...row });
    };
    const others = [{ artist: null, name: 'Others', plays: [], role: 'ensemble', solo: false }];
    change('tr-al-1-3', { performers: others });
    change('tr-al-1-4', { performers: others, recordedFrom: '1999' });
    assert.deepEqual(sections(data, 'al-1'), [
        ['quartet', '1 2'],
        ['quartet', '3'],
        ['quartet', '4'],
    ]);
    assert.equal(recordings(data, 'quartet').length, 3);
});

const NOCTURNES = pieces([
    { id: 'op9', inLibrary: false, isCollection: true, name: 'Nocturnes, op. 9', opus: 'op. 9' },
    ...[1, 2, 3].map((number) => ({
        id: `n${number}`,
        inLibrary: number < 3,
        name: `Nocturne no. ${number}, op. 9 no. ${number}`,
        number,
        opus: `op. 9 no. ${number}`,
        parentId: 'op9',
        position: number,
        set: 'Nocturne',
    })),
    {
        id: 'n19',
        name: 'Nocturne no. 19 in E‐flat major',
        nameEnglish: 'The Ninth',
        number: 19,
        set: 'Nocturne',
    },
    { id: 'lost', inLibrary: false, listed: false, name: 'Nocturne', set: 'Nocturne' },
]);

test('a collection is recorded by who plays most of it', () => {
    const data = library(
        { 'al-1': [[['n1']], [['n2']], [['n19']]], 'al-2': [[['n2']]] },
        { pieces: NOCTURNES },
    );
    assert.deepEqual(recordings(data, 'op9'), [['al-1', '1 2']]);
    // In the order of the album, and a song with two of them only once
    const mixed = library(
        { 'al-1': [[['n2']], [['n19']], [['n1'], ['n3']]] },
        { pieces: NOCTURNES },
    );
    assert.deepEqual(recordings(mixed, 'op9'), [['al-1', '1 3']]);
    const related = (id) => ask(data, 'piece', { id }).related.map((piece) => piece.id);
    assert.deepEqual(related('op9'), ['n1', 'n2', 'n3']);
    assert.deepEqual(related('n1'), ['n1', 'n2', 'n3']);
    assert.deepEqual(related('n19'), ['n1', 'n2', 'n3', 'n19']);
    assert.equal(ask(data, 'piece', { id: 'n1' }).parent.recordingCount, 1);
    assert.deepEqual(
        ask(data, 'programme', { id: 'al-1' }).pieces.map(({ id }) => id),
        ['n1', 'n2', 'n19', 'op9'],
    );
});

test('a piece that only its name puts in a series is one of it', () => {
    const symphony = (number, values) => ({
        id: `s${number}`,
        name: `Symfonie č. ${number}`,
        nameEnglish: `Symphony no. ${number} in D major`,
        ...values,
    });
    const data = library(
        { 'al-1': [[['s9']]] },
        {
            pieces: pieces([
                symphony(8, { number: 8, set: 'Symphony' }),
                symphony(9),
                symphony(1, { composerId: 'co-2' }),
                { id: 'r1', name: 'Romance no. 1' },
            ]),
        },
    );
    const { piece, related } = ask(data, 'piece', { id: 's9' });
    assert.deepEqual([piece.set, piece.number], ['Symphony', 9]);
    assert.deepEqual(
        related.map(({ id }) => id),
        ['s8', 's9'],
    );
    assert.equal(ask(data, 'piece', { id: 's1' }).piece.set, null);
    assert.equal(ask(data, 'piece', { id: 'r1' }).piece.set, null);
});

test('a composer has all of their works, and who plays them', () => {
    const data = library({ 'al-1': [[['n1']]], 'al-2': [[['n1']]] }, { pieces: NOCTURNES });
    const works = ask(data, 'composerWorks', { id: 'ar-1' });
    assert.deepEqual(
        works.pieces.map(({ id }) => id),
        ['op9', 'n1', 'n2', 'n3', 'n19'],
    );
    assert.deepEqual(works.recordings, {
        n1: [
            { albumId: 'al-1', performers: ['Pianist'], year: 1967 },
            { albumId: 'al-2', performers: ['Pianist'], year: 1967 },
        ],
    });
    assert.deepEqual(
        works.albums.map(({ id }) => id),
        ['al-1', 'al-2'],
    );
    assert.equal(works.hasOwnRecords, false);

    // "Chopin, Liszt" is a page of its own, and another spelling is the same composer
    assert.equal(ask(data, 'composerWorks', { id: 'ar-2' }), null);
    const joint = artists([
        { id: 'ar-1', name: 'Fryderyk Chopin' },
        { albumCount: 5, id: 'ar-2', name: 'Chopin, Liszt' },
        { id: 'ar-9', name: 'Pianist' },
    ]);
    const credited = library({ 'al-1': [[['n1']]] }, { artists: joint, pieces: NOCTURNES });
    assert.equal(ask(credited, 'composerWorks', { id: 'ar-2' }), null);
    assert.equal(ask(credited, 'composerWorks', { id: 'ar-1' }).composer.artist.id, 'ar-1');
    const spellings = artists([
        { albumCount: 2, id: 'ar-1', name: 'Fryderyk Chopin' },
        { id: 'ar-2', name: 'Frédéric Chopin' },
        { id: 'ar-9', name: 'Pianist' },
    ]);
    const spelled = library({ 'al-1': [[['n1']]] }, { artists: spellings, pieces: NOCTURNES });
    assert.equal(ask(spelled, 'composerWorks', { id: 'ar-2' }).composer.artist.id, 'ar-1');

    const own = (died) =>
        ask(
            library(
                {},
                {
                    albums: albums([{ artists: ['ar-1'], id: 'al-1' }]),
                    composers: composers([{ artists: ['ar-1'], died, id: 'co-1' }]),
                },
            ),
            'composerWorks',
            { id: 'ar-1' },
        ).hasOwnRecords;
    assert.equal(own(null), true);
    // A tag that only names the composer doesn't mean that they play
    assert.equal(own('1849-10-17'), false);
});

test('what the library has is there once, with its length and players', () => {
    const data = library(
        // The first song plays two nocturnes
        { 'al-1': [[['n1'], ['n2']]], 'al-2': [[['n1']]], 'al-3': [[['op27']]] },
        {
            pieces: pieces([
                { id: 'op9', isCollection: true, name: 'Nocturnes' },
                { id: 'n1', name: 'Nocturne 1', parentId: 'op9' },
                { id: 'n2', name: 'Nocturne 2', parentId: 'op9' },
                { id: 'n3', name: 'Nocturne 3', parentId: 'op9' },
                { id: 'op27', isCollection: true, name: 'Nocturnes' },
                { id: 'n7', name: 'Nocturne 7', parentId: 'op27' },
            ]),
        },
    );
    const owned = ask(data, 'ownedPieces', {});
    assert.deepEqual(
        owned.pieces.map(({ id, recordingCount, seconds }) => [id, recordingCount, seconds]),
        // Most of Op. 9 is there too, but as its nocturnes. Op. 27 is only there as a whole.
        [
            ['n1', 2, 60],
            ['n2', 1, 30],
            ['op27', 1, 60],
        ],
    );
    assert.deepEqual(owned.pieces[0].performers, [{ plays: ['piano'], role: 'instrument' }]);
    assert.deepEqual(
        owned.composers.map(({ artist, id }) => [id, artist.id]),
        [['co-1', 'ar-1']],
    );
    assert.equal(ask(library({ 'al-1': [[]] }), 'ownedPieces', {}), null);
});

test('a song with two movements of a piece and another piece counts half for each', () => {
    // In this order, the piece with the movements isn't the one that the song is listed under
    const songs = [[['b'], ['a', 'i'], ['a', 'ii']]];
    const data = library({ 'al-1': songs });
    assert.deepEqual(recordings(data, 'a'), [['al-1', '1']]);
    assert.deepEqual(
        ask(data, 'ownedPieces', {}).pieces.map(({ id, seconds }) => [id, seconds]),
        [
            ['b', 30],
            ['a', 30],
        ],
    );
});

test('pieces are found by all that they are called', () => {
    const data = library({ 'al-1': [[['n2']]], 'al-2': [[['n2']]] }, { pieces: NOCTURNES });
    const find = (query) =>
        ask(data, 'pieceSearch', { count: 3, query }).pieces.map(({ id }) => id);
    assert.deepEqual(find('nocturne'), ['n2', 'n1', 'n3']);
    assert.deepEqual(find('CHOPIN op.9 2'), ['n2']);
    // Not 19, and the hyphen is one that doesn't break
    assert.deepEqual(find('nocturne 1'), ['n1']);
    assert.deepEqual(find('e-flat'), ['n19']);
    assert.deepEqual(find('ninth'), ['n19']);
    assert.deepEqual(find(' '), []);
    // Not in the middle of a word
    assert.deepEqual(find('octurne'), []);
});
