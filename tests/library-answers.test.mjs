/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const load = async (file) =>
    (await runnerImport(file, { resolve: { alias: { '/@': resolve('src') } } })).module;
const { LibraryData } = await load('./src/renderer/api/subsonic/library/library-data.ts');
const { answer } = await load('./src/renderer/api/subsonic/library/library-answers.ts');

const columns = (defaults, rows) =>
    Object.fromEntries(
        Object.keys(defaults).map((name) => [
            name,
            rows.map((row) => (name in row ? row[name] : defaults[name])),
        ]),
    );
const albums = (...rows) =>
    columns(
        {
            animatedCoverArt: null,
            artists: ['ar-1'],
            coverArt: null,
            created: 0,
            discTitles: [],
            duration: 1,
            genres: [],
            id: '',
            lastFmGenres: null,
            musicFolder: 0,
            name: '',
            nameLatin: null,
            path: '',
            recordLabels: [],
            releaseTypes: [],
            songCount: 1,
            version: null,
            year: null,
        },
        rows,
    );
const artists = (...rows) =>
    columns(
        {
            albumCount: 1,
            coverArt: null,
            id: '',
            name: '',
            nameLatin: null,
            roles: [],
            sortName: null,
            sortNameLatin: null,
        },
        rows,
    );
const songs = (...rows) =>
    columns(
        {
            albumGain: null,
            albumId: 'al-1',
            albumPeak: null,
            artists: [],
            bitRate: 1,
            contentType: 'audio/flac',
            contributors: [],
            created: 0,
            discNumber: null,
            duration: 1,
            filename: 'song.flac',
            genres: [],
            id: '',
            ownCoverArt: false,
            size: 1,
            title: '',
            titleLatin: null,
            track: null,
            trackGain: null,
            trackPeak: null,
            year: null,
        },
        rows,
    );
const user = (...rows) =>
    columns(
        { id: '', playCount: 0, playDuration: 0, played: null, rating: 0, starred: null },
        rows,
    );

const library = () =>
    new LibraryData({
        musicFolders: ['Music', 'Other'],
        revision: '1',
        tables: {
            albums: albums(
                { created: 3, id: 'al-9', name: 'Zebra', path: 'x/Zebra', year: 2001 },
                {
                    artists: [['ar-2', 'Credited']],
                    coverArt: 'al-10',
                    created: 5,
                    genres: ['Rock', 'Jazz', 'jazz'],
                    id: 'al-10',
                    lastFmGenres: ['post-rock', 'rock'],
                    name: 'Älg',
                    nameLatin: 'Alg',
                    path: 'a/Älg',
                    songCount: 3,
                    year: 2001,
                },
                { created: 4, id: 'al-1', musicFolder: 1, name: 'Mouse', path: 'b/Mouse' },
                { artists: [], created: 9, id: 'al-3', name: 'Nobody', path: 'c' },
            ),
            artists: artists(
                { id: 'ar-1', name: 'Zed', sortName: 'Aardvark' },
                { id: 'ar-2', name: 'The Middle', sortName: 'Middle, The' },
                { albumCount: 0, id: 'ar-3', name: 'Guest' },
            ),
            genres: {
                albumCount: [1, 1],
                id: ['g-2', 'g-1'],
                name: ['Rock', 'Jazz'],
                songCount: [1, 0],
            },
            songs: songs(
                { albumId: 'al-10', id: 'tr-1', title: 'Second', track: 2 },
                {
                    albumId: 'al-10',
                    artists: ['ar-3'],
                    contributors: [['composer', 'ar-1']],
                    genres: ['Rock'],
                    id: 'tr-2',
                    ownCoverArt: true,
                    title: 'First of May',
                    track: 1,
                },
                { albumId: 'al-10', discNumber: 2, id: 'tr-3', title: 'Next disc', track: 1 },
                { albumId: 'al-9', id: 'tr-4', title: 'May' },
                { albumId: 'al-9', id: 'tr-5', title: 'Dismay' },
                { albumId: 'al-1', id: 'tr-6', title: 'Mayor' },
            ),
            userAlbums: user({ id: 'al-9', starred: 10 }, { id: 'al-1', rating: 4, starred: 20 }),
            userArtists: user({ id: 'ar-1', starred: 1 }, { id: 'ar-3', starred: 2 }),
            userSongs: user(
                { id: 'tr-1', playCount: 0.4, playDuration: 60, played: 7 },
                { id: 'tr-2', playCount: 2, playDuration: 60, played: 5 },
                { id: 'tr-4', playCount: 1, playDuration: 100, played: 6 },
                { id: 'tr-99', playCount: 1, playDuration: 1, played: 1, starred: 1 },
            ),
        },
        version: 1,
    });

const ask = (data, endpoint, query = {}) =>
    answer(
        data,
        endpoint,
        Object.fromEntries(Object.entries(query).map(([name, value]) => [name, [String(value)]])),
    );
const list = (data, type, query = {}) => {
    const { body, totalCount } = ask(data, 'getAlbumList2', { type, ...query });
    return [...body.albumList2.album.map(({ id }) => id), totalCount];
};

test('album lists have the order of the server', () => {
    const data = library();
    assert.deepEqual(list(data, 'alphabeticalByName'), ['al-1', 'al-9', 'al-10', 3]);
    assert.deepEqual(list(data, 'alphabeticalByArtist'), ['al-1', 'al-9', 'al-10', 3]);
    assert.deepEqual(list(data, 'newest'), ['al-10', 'al-1', 'al-9', 3]);
    assert.deepEqual(list(data, 'recent'), ['al-10', 'al-9', 2]);
    assert.deepEqual(list(data, 'frequent'), ['al-10', 'al-9', 2]);
    assert.deepEqual(list(data, 'byYear', { fromYear: 2026, toYear: 1 }), ['al-10', 'al-9', 2]);
    assert.deepEqual(list(data, 'byYear', { fromYear: 0, toYear: 0 }), ['al-1', 1]);
    assert.deepEqual(list(data, 'byGenre', { genre: 'Jazz' }), ['al-10', 1]);
    assert.deepEqual(list(data, 'byGenre', { genre: 'Pop' }), [0]);
    assert.deepEqual(list(data, 'starred'), ['al-1', 'al-9', 2]);
    assert.deepEqual(list(data, 'newest', { offset: 1, size: 1 }), ['al-1', 3]);
    assert.deepEqual(list(data, 'newest', { offset: 1, size: -1 }), ['al-1', 'al-9', 3]);
    assert.deepEqual(list(data, 'newest', { musicFolderId: 1 }), ['al-1', 1]);
    assert.deepEqual(list(data, 'newest', { musicFolderId: 2 }), [0]);
    assert.equal(ask(data, 'getAlbumList2', { type: 'highest' }), null);
});

test('no album comes twice on the pages of a random list', () => {
    const data = library();
    for (let i = 0; i < 20; i++) {
        const pages = [0, 1, 2].map((offset) => list(data, 'random', { offset, size: 1 })[0]);
        assert.deepEqual(pages.sort(), ['al-1', 'al-10', 'al-9']);
    }
    data.apply({ more: false, removed: { albums: ['al-1'] }, revision: '2' });
    assert.deepEqual(list(data, 'random', { offset: 1 }).at(-1), 2);
});

test('an album has its songs in order, and the genres of Last.fm first', () => {
    const { album } = ask(library(), 'getAlbum', { id: 'al-10' }).body;
    assert.deepEqual(
        album.song.map(({ id }) => id),
        ['tr-2', 'tr-1', 'tr-3'],
    );
    assert.deepEqual(
        album.genres.map(({ name }) => name),
        ['post-rock', 'rock', 'Jazz'],
    );
    assert.equal(album.artist, 'Credited');
    const [first, second] = album.song;
    assert.deepEqual(first.artists, [{ id: 'ar-3', name: 'Guest' }]);
    assert.equal(first.coverArt, 'tr-2');
    assert.equal(first.path, 'a/Älg/song.flac');
    assert.equal(second.artist, 'Credited');
    assert.equal(second.coverArt, 'al-10');
    assert.equal(second.playCount, 1);
    assert.equal(ask(library(), 'getAlbum', { id: 'al-404' }), null);
});

test('the server answers what has only arrived in part', () => {
    const data = library();
    data.apply({
        more: false,
        removed: { songs: ['tr-1'] },
        revision: '2',
        tables: {
            songs: songs(
                { albumId: 'al-30', artists: ['ar-3'], id: 'tr-30', title: 'Lost' },
                { artists: ['ar-30'], id: 'tr-31', title: 'Stranger' },
            ),
        },
    });
    assert.equal(ask(data, 'getAlbum', { id: 'al-10' }), null);
    for (const id of ['tr-30', 'tr-31']) assert.equal(ask(data, 'getSong', { id }), null);
    for (const query of ['', 'lost', 'stranger']) {
        assert.equal(ask(data, 'search3', { query }), null);
    }
    assert.equal(ask(data, 'getRandomSongs', { size: -1 }), null);
    assert.equal(ask(data, 'getArtist', { id: 'ar-3' }), null);
    assert.equal(ask(data, 'getRandomSongs', { musicFolderId: 0, size: 1 }), null);
    assert.notEqual(ask(data, 'search3', { query: 'may' }), null);
    assert.equal(ask(data, 'getSong', { id: 'tr-2' }).body.song.album, 'Älg');
    data.apply({
        more: false,
        revision: '3',
        tables: { albums: albums({ artists: ['ar-30'], id: 'al-30', name: 'Lost', path: '.' }) },
    });
    assert.equal(ask(data, 'getArtists'), null);
    data.apply({
        more: false,
        revision: '4',
        tables: { artists: artists({ id: 'ar-30', name: 'Stranger' }) },
    });
    assert.notEqual(ask(data, 'getArtists'), null);
    assert.equal(ask(data, 'getSong', { id: 'tr-30' }).body.song.path, 'song.flac');
});

test('artists have the albums they only appear on, but are not listed for those', () => {
    const data = library();
    const albumIds = (id) => ask(data, 'getArtist', { id }).body.artist.album.map((a) => a.id);
    assert.deepEqual(albumIds('ar-1'), ['al-1', 'al-9', 'al-10']);
    assert.deepEqual(albumIds('ar-3'), ['al-10']);
    const names = (query) =>
        ask(data, 'getArtists', query).body.artists.index[0].artist.map((artist) => [
            artist.name,
            artist.albumCount,
        ]);
    assert.deepEqual(names(), [
        ['Zed', 2],
        ['The Middle', 1],
    ]);
    assert.deepEqual(names({ musicFolderId: 1 }), [['Zed', 1]]);
});

test('the best matches of a search come first', () => {
    const data = library();
    const find = (query, more) =>
        ask(data, 'search3', { query, ...more }).body.searchResult3.song.map(({ title }) => title);
    assert.deepEqual(find('may'), ['May', 'Mayor', 'First of May', 'Dismay']);
    assert.deepEqual(find('may', { songCount: 2, songOffset: 1 }), ['Mayor', 'First of May']);
    assert.deepEqual(find('first may'), ['First of May']);
    assert.deepEqual(find('may first'), []);
    assert.deepEqual(find('may', { songCount: 0 }), []);
    assert.deepEqual(find('may', { musicFolderId: 1 }), ['Mayor']);
    assert.equal(find('').length, 6);
    for (const query of ['may*', 'c5eecb8c-ba7a-43a8-a455-1b4f296509d9']) {
        assert.equal(ask(data, 'search3', { query }), null);
    }
    const { album, artist } = ask(data, 'search3', { query: 'alg' }).body.searchResult3;
    assert.deepEqual(
        [...album, ...artist].map(({ id }) => id),
        ['al-10'],
    );
});

test('favorites come newest first, without those that are gone', () => {
    const { album, artist, song } = ask(library(), 'getStarred2').body.starred2;
    assert.deepEqual(
        album.map(({ id, userRating }) => [id, userRating]),
        [
            ['al-1', 4],
            ['al-9', undefined],
        ],
    );
    assert.deepEqual(
        artist.map(({ id }) => id),
        ['ar-1'],
    );
    assert.deepEqual(song, []);
});

test('answers follow the changes', () => {
    const data = library();
    list(data, 'newest');
    list(data, 'recent');
    ask(data, 'search3', { query: 'may' });
    assert.deepEqual(data.apply({ more: false, revision: '2' }), []);
    assert.deepEqual(
        data.apply({
            more: false,
            removed: { albums: ['al-1', 'al-404'], songs: ['tr-404'] },
            revision: '3',
            tables: {
                albums: albums({ created: 11, id: 'al-20', name: 'New' }),
                somethingNew: { id: ['1'] },
                userSongs: user({ id: 'tr-4', playCount: 2, playDuration: 200, played: 8 }),
            },
        }),
        ['albums', 'userSongs'],
    );
    assert.equal(data.revision, '3');
    assert.deepEqual(list(data, 'newest'), ['al-20', 'al-10', 'al-9', 3]);
    assert.deepEqual(list(data, 'recent'), ['al-9', 'al-10', 2]);

    const again = new LibraryData(structuredClone(data.toFile()));
    assert.deepEqual(again.tables, data.tables);
    assert.equal(again.revision, '3');
});

test('an empty library has empty answers', () => {
    const names = [
        'albums',
        'artists',
        'genres',
        'songs',
        'userAlbums',
        'userArtists',
        'userSongs',
    ];
    const empty = new LibraryData({
        musicFolders: [],
        revision: '1',
        tables: Object.fromEntries(names.map((name) => [name, { id: [] }])),
        version: 1,
    });
    const data = new LibraryData(empty.toFile());
    assert.deepEqual(list(data, 'random'), [0]);
    assert.deepEqual(ask(data, 'getRandomSongs').body.randomSongs.song, []);
});
