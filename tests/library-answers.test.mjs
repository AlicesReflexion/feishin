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
const relations = (...rows) => ({
    from: rows.map(([from]) => from),
    id: rows.map((_, i) => `re-${i}`),
    to: rows.map(([, , to]) => to),
    type: rows.map(([, type]) => type),
});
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
            composers: { id: [] },
            genres: {
                albumCount: [1, 1],
                id: ['g-2', 'g-1'],
                name: ['Rock', 'Jazz'],
                songCount: [1, 0],
            },
            performances: { id: [] },
            pieces: { id: [] },
            relations: relations(),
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
        'composers',
        'genres',
        'performances',
        'pieces',
        'relations',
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

// Songs are [title, artist, album], and get the IDs tr-1, tr-2 and so on
const related = (rows, ...links) => {
    const data = library();
    const artistIds = [...new Set(rows.map(([, artist]) => artist))];
    const albumIds = [...new Set(rows.map(([, , album = 'al-9']) => album))];
    data.apply({
        more: false,
        removed: { songs: [...data.tables.songs.keys()] },
        revision: '2',
        tables: {
            albums: albums(...albumIds.map((id) => ({ id, name: id, path: id }))),
            artists: artists(...artistIds.map((id) => ({ id, name: id }))),
            relations: relations(...links),
        },
    });
    data.apply({
        more: false,
        revision: '3',
        tables: {
            songs: songs(
                ...rows.map(([title, artist, albumId = 'al-9'], i) => ({
                    albumId,
                    artists: [artist],
                    id: `tr-${i + 1}`,
                    title,
                })),
            ),
        },
    });
    return data;
};
// Every answer it can give
const nextSongs = (data, id, exclude = [], query = {}) => {
    const seen = new Set();
    for (let i = 0; i < 80; i++) {
        const next = answer(data, 'relatedSong', { exclude, id: id && [id], ...query });
        seen.add(next && `${next.body.link} ${next.body.song.id}`);
    }
    return [...seen].sort();
};

test('a related song follows, whichever of the two it was made from', () => {
    const data = related(
        [
            ['Old', 'ar-1'],
            ['New', 'ar-2'],
        ],
        ['tr-2', 'samples', 'tr-1'],
    );
    assert.deepEqual(nextSongs(data, 'tr-2'), ['samples tr-1']);
    assert.deepEqual(nextSongs(data, 'tr-1'), ['sampledBy tr-2']);
    // Both were there
    assert.deepEqual(nextSongs(data, 'tr-2', ['tr-1']), [null]);
    assert.deepEqual(nextSongs(data), ['none tr-1', 'none tr-2']);
});

test('without relations there is nothing to follow, and unknown ones are left out', () => {
    const rows = [
        ['Old', 'ar-1'],
        ['New', 'ar-2'],
    ];
    assert.deepEqual(nextSongs(related(rows), 'tr-1'), [null]);
    const links = [
        ['tr-2', 'karaoke_of', 'tr-1'],
        ['tr-2', 'something_new', 'tr-1'],
        ['tr-2', 'samples', 'tr-404'],
    ];
    assert.deepEqual(nextSongs(related(rows, ...links), 'tr-1'), [null]);
});

test('another version only follows if there is no other relation, and rather another artist', () => {
    const rows = [
        ['Song', 'ar-1'],
        ['Song live', 'ar-1'],
        ['Sampled at home', 'ar-1'],
        ['Sampled elsewhere', 'ar-2'],
    ];
    const live = ['tr-2', 'live_version_of', 'tr-1'];
    const home = ['tr-3', 'samples', 'tr-1'];
    const away = ['tr-4', 'samples', 'tr-1'];
    assert.deepEqual(nextSongs(related(rows, live, home, away), 'tr-1'), ['sampledBy tr-4']);
    assert.deepEqual(nextSongs(related(rows, live, home), 'tr-1'), ['sampledBy tr-3']);
    assert.deepEqual(nextSongs(related(rows, live), 'tr-1'), ['live tr-2']);
});

test('a song without a relation leads to one by the same artist that has some', () => {
    const rows = [
        ['Plain', 'ar-1', 'al-9'],
        ['Same record', 'ar-1', 'al-9'],
        ['Other record', 'ar-1', 'al-1'],
        ['Elsewhere', 'ar-2', 'al-10'],
        ['Nothing at all', 'ar-1', 'al-9'],
    ];
    const data = related(rows, ['tr-4', 'samples', 'tr-2'], ['tr-4', 'cover_of', 'tr-3']);
    assert.deepEqual(nextSongs(data, 'tr-1'), ['sameAlbum tr-2', 'sameArtist tr-3']);
    // It would be the fourth in a row
    assert.deepEqual(nextSongs(data, 'tr-1', ['tr-5', 'tr-2']), ['none tr-3', 'none tr-4']);
});

test('the same song is not played twice, even if the library has it twice', () => {
    const data = related(
        [
            ['Song', 'ar-1', 'al-9'],
            ['Song', 'ar-1', 'al-1'],
            ['Cover', 'ar-2', 'al-10'],
        ],
        ['tr-3', 'cover_of', 'tr-1'],
        ['tr-3', 'cover_of', 'tr-2'],
    );
    assert.deepEqual(nextSongs(data, 'tr-3'), ['coverOf tr-1', 'coverOf tr-2']);
    assert.deepEqual(nextSongs(data, 'tr-3', ['tr-1']), [null]);
});

test('a song without artists counts as one by those of its album', () => {
    const data = related(
        [
            ['Song', 'ar-1', 'al-9'],
            ['Song', 'ar-2', 'al-10'],
        ],
        ['tr-2', 'cover_of', 'tr-1'],
    );
    const credit = (albumArtists) => {
        for (const id of ['al-9', 'al-10']) {
            data.tables.albums.get(id).artists = albumArtists[id];
            for (const song of data.tables.songs.values()) song.artists = [];
        }
    };
    credit({ 'al-9': ['ar-1'], 'al-10': ['ar-2'] });
    assert.deepEqual(nextSongs(data, 'tr-2'), ['coverOf tr-1']);
    credit({ 'al-9': ['ar-1'], 'al-10': ['ar-1'] });
    assert.deepEqual(nextSongs(data, 'tr-2'), [null]);
});

test('the artist only changes after three songs that all have the same one', () => {
    const data = related(
        [
            ['First', 'ar-1', 'al-1'],
            ['Second', 'ar-2', 'al-2'],
            ['Both', 'ar-1', 'al-3'],
            ['Near', 'ar-1', 'al-4'],
            ['Far', 'ar-3', 'al-5'],
        ],
        ['tr-5', 'samples', 'tr-4'],
    );
    data.tables.songs.get('tr-3').artists = ['ar-1', 'ar-2'];
    assert.deepEqual(nextSongs(data, 'tr-3', ['tr-1', 'tr-2']), ['sameArtist tr-4']);
    data.tables.songs.get('tr-2').artists = ['ar-1'];
    assert.deepEqual(nextSongs(data, 'tr-3', ['tr-1', 'tr-2']), ['none tr-4', 'none tr-5']);
});

test('related songs stay in the chosen folder', () => {
    const data = related(
        [
            ['Old', 'ar-1', 'al-9'],
            ['New', 'ar-2', 'al-9'],
        ],
        ['tr-2', 'samples', 'tr-1'],
    );
    assert.deepEqual(nextSongs(data, 'tr-1', [], { musicFolderId: ['0'] }), ['sampledBy tr-2']);
    assert.deepEqual(nextSongs(data, 'tr-1', [], { musicFolderId: ['1'] }), [null]);
});

test('a long trail through many relations never repeats a song', () => {
    const rows = Array.from({ length: 300 }, (_, i) => [`Song ${i}`, `ar-${i % 40}`]);
    const links = rows.flatMap((_, i) =>
        [7, 31, 113].map((step) => [`tr-${i + 1}`, 'samples', `tr-${((i + step) % 300) + 1}`]),
    );
    const data = related(rows, ...links);
    const trail = [answer(data, 'relatedSong', {}).body.song.id];
    while (trail.length < 200) {
        const id = [trail.at(-1)];
        trail.push(answer(data, 'relatedSong', { exclude: trail.slice(0, -1), id }).body.song.id);
    }
    assert.equal(new Set(trail).size, 200);
});

const genreLibrary = () => {
    const row = (n, genres, more) => ({
        coverArt: `al-${n}`,
        genres,
        id: `al-${n}`,
        name: `${n}`,
        ...more,
    });
    const data = library();
    data.apply({
        more: false,
        removed: {
            albums: ['al-1', 'al-3', 'al-9', 'al-10'],
            songs: [...data.tables.songs.keys()],
        },
        revision: '4',
        tables: {
            albums: albums(
                row(11, ['Rock']),
                row(12, ['Rock', 'Punk'], { created: 2 }),
                row(13, ['Rock'], { created: 1 }),
                row(14, ['Rock'], { coverArt: null }),
                row(15, ['Rock'], { musicFolder: 1 }),
                row(16, ['Punk', 'Punk', 'Jazz']),
            ),
            songs: songs(
                ...[11, 12, 14, 15, 16].map((n) => ({ albumId: `al-${n}`, id: `tr-${n}` })),
            ),
            userSongs: user(
                { id: 'tr-11', playDuration: 10 },
                { id: 'tr-12', playDuration: 30 },
                { id: 'tr-14', playDuration: 50 },
                { id: 'tr-15', playDuration: 20 },
            ),
        },
    });
    return data;
};

test('the albums of a genre come in the order of their plays', () => {
    const data = genreLibrary();
    const list = (query) => {
        const { body, totalCount } = answer(data, 'genreAlbums', query);
        return [...body.album.map(({ id }) => id), totalCount];
    };
    const genre = ['Rock'];
    assert.deepEqual(list({ genre }), ['al-14', 'al-12', 'al-15', 'al-11', 'al-13', 5]);
    assert.deepEqual(list({ genre, offset: ['1'], size: ['2'] }), ['al-12', 'al-15', 5]);
    assert.deepEqual(list({ genre, musicFolderId: ['1'] }), ['al-15', 1]);
    assert.deepEqual(list({ first: ['al-13', 'al-16', 'al-11'], genre }), [
        'al-13',
        'al-11',
        'al-14',
        'al-12',
        'al-15',
        5,
    ]);
    assert.deepEqual(list({ genre: ['Polka'] }), [0]);

    // The next page follows the one before, even after other genres and another song
    data.apply({
        more: false,
        revision: '5',
        tables: { userSongs: user({ id: 'tr-11', playDuration: 99 }) },
    });
    assert.deepEqual(list({ genre, offset: ['3'] }), ['al-11', 'al-13', 5]);
});

test('no album is in the piles of two genres, and the small ones choose first', () => {
    const data = genreLibrary();
    const piles = (query) =>
        Object.entries(answer(data, 'genrePiles', query).body).map(
            ([genre, pile]) => `${genre}: ${pile.map(({ id }) => id).join(' ')}`,
        );
    const genre = ['Rock', 'Punk', 'Jazz', 'Polka'];
    const all = ['Polka: ', 'Jazz: al-16', 'Punk: al-12', 'Rock: al-15 al-11 al-13'];
    assert.deepEqual(piles({ genre }), all);
    assert.deepEqual(piles({ genre, musicFolderId: ['1'] }).at(-1), 'Rock: al-15');
    // They stay where they are while music plays
    data.apply({
        more: false,
        revision: '5',
        tables: { userSongs: user({ id: 'tr-11', playDuration: 99 }) },
    });
    assert.deepEqual(piles({ genre }), all);
});
