import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const config = { resolve: { alias: { '/@': resolve('src') } } };
const { ssNormalize } = (
    await runnerImport('./src/shared/api/subsonic/subsonic-normalize.ts', config)
).module;
const { sortAlbumArtistList, sortAlbumList, sortSongList } = (
    await runnerImport('./src/shared/api/utils.ts', config)
).module;
const { ARTIST_LIMIT, artistMatches, nameRank } = (
    await runnerImport('./src/renderer/features/search/artist-matches.ts', config)
).module;

test('Subsonic Name uses sortName and keeps the original labels', () => {
    for (const [normalize, sort, tiedBy] of [
        [ssNormalize.albumArtist, sortAlbumArtistList, 'albumCount'],
        [ssNormalize.album, sortAlbumList, 'releaseDate'],
        [ssNormalize.song, sortSongList, 'rating'],
    ]) {
        const item = (name, sortName) =>
            normalize({ contentType: 'audio/flac', id: name, name, sortName, title: name });
        const items = [
            item('Tame Impala', '  '),
            item('相対性理論', ' Soutaiseiriron '),
            item('Rush'),
        ];
        const labels = ['Rush', '相対性理論', 'Tame Impala'];
        assert.deepEqual(
            sort(items, tiedBy, 'ASC').map((v) => v.name),
            labels,
        );
        assert.deepEqual(
            sort(items, 'name', 'ASC').map((v) => v.name),
            labels,
        );
        assert.deepEqual(
            sort(items, 'name', 'DESC').map((v) => v.name),
            labels.toReversed(),
        );
    }
});

test('other backends keep Name and Sort Name distinct', () => {
    for (const _serverType of ['jellyfin', 'navidrome']) {
        const a = { _serverType, name: 'Alpha', sortName: 'Zulu' };
        const b = { _serverType, name: 'Beta', sortName: 'Beta' };
        assert.equal(nameRank(a, 'zulu'), 2);
        assert.deepEqual(sortAlbumList([b, a], 'name', 'ASC'), [a, b]);
        assert.deepEqual(sortAlbumList([a, b], 'sortName', 'ASC'), [b, a]);
    }
});

test('OpenSubsonic albums fall back to the displayed name even without a title', () => {
    assert.equal(ssNormalize.album({ id: '1', name: 'Album' }).sortName, 'Album');
    assert.equal(
        ssNormalize.song({ contentType: 'audio/flac', id: '2', title: 'Song' }).sortName,
        'Song',
    );
});

test('search finds sort names missing from server results, without duplicate artists', () => {
    const artist = ssNormalize.albumArtist({
        id: '1',
        name: '相対性理論',
        sortName: 'Soutaiseiriron',
    });
    const remote = ssNormalize.albumArtist({ coverArt: 'image', id: '1', name: artist.name });
    assert.deepEqual(artistMatches([], [artist], 'soutaisei'), [artist]);
    assert.deepEqual(artistMatches([remote], [artist], 'taisei'), [
        { ...artist, imageId: 'image' },
    ]);
    assert.equal(nameRank(artist, 'soutaisei'), 0);
    assert.equal(nameRank(artist, '相対'), 0);
    assert.equal(nameRank(artist, 'taisei'), 1);
    const partial = Array.from({ length: ARTIST_LIMIT }, (_, i) =>
        ssNormalize.albumArtist({ id: 'p' + i, name: 'Other', sortName: 'A Soutaisei' }),
    );
    const hits = artistMatches(partial, [...partial, artist], 'soutaisei');
    assert.equal(hits.length, ARTIST_LIMIT);
    assert.equal(hits[0], artist);
});
