import {
    AlbumRow,
    ArtistRef,
    ArtistRow,
    LibraryData,
    SongRow,
    UserRow,
} from '/@/renderer/api/subsonic/library/library-data';

// Rows of the library as the server would answer with them

export type Compare<T> = (a: T, b: T) => number;

export const compare = (a: null | number | string, b: null | number | string) =>
    a === b ? 0 : (a ?? '') < (b ?? '') ? -1 : 1;
// al-9 comes before al-10
export const byId: Compare<{ id: string }> = (a, b) =>
    a.id.length - b.id.length || compare(a.id, b.id);

export const sorted = <T extends { id: string }>(rows: Iterable<T>, ...by: Compare<T>[]) =>
    [...rows].sort((a, b) => {
        for (const compareRows of by) {
            const order = compareRows(a, b);
            if (order) return order;
        }
        return byId(a, b);
    });

const toIso = (time: null | number | undefined) =>
    time == null ? undefined : new Date(time).toISOString();

export const refId = (ref: ArtistRef) => (typeof ref === 'string' ? ref : ref[0]);

// During a scan, a song can be here before its album and artists. The server has the whole answer.
export class IncompleteError extends Error {}

export const getComplete = <T>(rows: Map<string, T>, id: string) => {
    const row = rows.get(id);
    if (!row) throw new IncompleteError();
    return row;
};

const toArtistRef = (data: LibraryData, ref: ArtistRef) =>
    typeof ref === 'string'
        ? { id: ref, name: getComplete(data.tables.artists, ref).name }
        : { id: ref[0], name: ref[1] };

export const toUserFields = (row: undefined | UserRow) => ({
    starred: toIso(row?.starred),
    userRating: row?.rating || undefined,
});

const toAnimatedCoverArt = (id: null | string | undefined) =>
    id ? [{ contentType: 'video/mp4', id }] : undefined;

export const toArtist = (data: LibraryData, row: ArtistRow) => ({
    albumCount: row.albumCount,
    coverArt: row.coverArt ?? undefined,
    id: row.id,
    name: row.name,
    roles: row.roles,
    sortName: row.sortName ?? undefined,
    ...toUserFields(data.tables.userArtists.get(row.id)),
});

export const toAlbum = (data: LibraryData, row: AlbumRow) => {
    const artists = row.artists.map((ref) => toArtistRef(data, ref));
    return {
        animatedCoverArt: toAnimatedCoverArt(row.animatedCoverArt),
        artist: artists[0]?.name,
        artistId: artists[0]?.id,
        artists,
        coverArt: row.coverArt ?? undefined,
        created: toIso(row.created),
        discTitles: row.discTitles.map(([disc, title]) => ({ disc, title })),
        duration: row.duration,
        genres: row.genres.map((name) => ({ name })),
        id: row.id,
        name: row.name,
        recordLabels: row.recordLabels.map((name) => ({ name })),
        releaseTypes: row.releaseTypes,
        songCount: row.songCount,
        version: row.version ?? undefined,
        year: row.year ?? undefined,
        ...toUserFields(data.tables.userAlbums.get(row.id)),
    };
};

export const toSong = (data: LibraryData, row: SongRow) => {
    const album = getComplete(data.tables.albums, row.albumId);
    const user = data.tables.userSongs.get(row.id);
    const artists = row.artists.map((ref) => toArtistRef(data, ref));
    const albumArtists = album.artists.map((ref) => toArtistRef(data, ref));
    const artist = artists[0] ?? albumArtists[0];
    return {
        album: album.name,
        albumArtists,
        albumId: row.albumId,
        animatedCoverArt: toAnimatedCoverArt(album.animatedCoverArt),
        artist: artist?.name,
        artistId: artist?.id,
        artists,
        bitRate: row.bitRate,
        contentType: row.contentType,
        contributors: row.contributors.map(([role, ref]) => ({
            artist: toArtistRef(data, ref),
            role,
        })),
        coverArt: row.ownCoverArt ? row.id : (album.coverArt ?? undefined),
        created: toIso(row.created),
        discNumber: row.discNumber ?? undefined,
        duration: row.duration,
        genres: row.genres.map((name) => ({ name })),
        id: row.id,
        isDir: false,
        parent: row.albumId,
        path: album.path === '.' ? row.filename : `${album.path}/${row.filename}`,
        playCount: Math.ceil(user?.playCount ?? 0),
        replayGain:
            row.trackGain === null && row.albumGain === null
                ? undefined
                : {
                      albumGain: row.albumGain,
                      albumPeak: row.albumPeak,
                      trackGain: row.trackGain,
                      trackPeak: row.trackPeak,
                  },
        size: row.size,
        title: row.title,
        track: row.track ?? undefined,
        type: 'music',
        year: row.year ?? undefined,
        ...toUserFields(user),
    };
};

export const songsByAlbum = (data: LibraryData) =>
    data.view('songsByAlbum', ['songs'], () => {
        const albums = Map.groupBy(data.tables.songs.values(), (song) => song.albumId);
        for (const songs of albums.values()) {
            songs.sort(
                (a, b) =>
                    (a.discNumber ?? 0) - (b.discNumber ?? 0) ||
                    (a.track ?? 0) - (b.track ?? 0) ||
                    byId(a, b),
            );
        }
        return albums;
    });
