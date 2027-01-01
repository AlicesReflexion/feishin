import sample from 'lodash/sample';
import shuffle from 'lodash/shuffle';
import uniqBy from 'lodash/uniqBy';

import {
    AlbumRow,
    ArtistRef,
    ArtistRow,
    LibraryData,
    SongRow,
    TableName,
    UserRow,
} from '/@/renderer/api/subsonic/library/library-data';
import { SongLink } from '/@/shared/types/domain-types';

// Answers Subsonic requests like the server would, from a copy of its library

export interface LibraryAnswer {
    body: Record<string, unknown>;
    totalCount?: number;
}
export type LibraryParams = Record<string, string[] | undefined>;

type Compare<T> = (a: T, b: T) => number;

const compare = (a: null | number | string, b: null | number | string) =>
    a === b ? 0 : (a ?? '') < (b ?? '') ? -1 : 1;
// al-9 comes before al-10
const byId: Compare<{ id: string }> = (a, b) => a.id.length - b.id.length || compare(a.id, b.id);

const sorted = <T extends { id: string }>(rows: Iterable<T>, ...by: Compare<T>[]) =>
    [...rows].sort((a, b) => {
        for (const compareRows of by) {
            const order = compareRows(a, b);
            if (order) return order;
        }
        return byId(a, b);
    });

// Everything if the count is negative
const getPage = <T>(items: T[], offset: string[] | undefined, count: number) => {
    const start = Number(offset?.[0] ?? 0);
    return items.slice(start, count < 0 ? undefined : start + count);
};

const toIso = (time: null | number | undefined) =>
    time == null ? undefined : new Date(time).toISOString();

const refId = (ref: ArtistRef) => (typeof ref === 'string' ? ref : ref[0]);

// During a scan, a song can be here before its album and artists. The server has the whole answer.
class IncompleteError extends Error {}

const getComplete = <T>(rows: Map<string, T>, id: string) => {
    const row = rows.get(id);
    if (!row) throw new IncompleteError();
    return row;
};

const toArtistRef = (data: LibraryData, ref: ArtistRef) =>
    typeof ref === 'string'
        ? { id: ref, name: getComplete(data.tables.artists, ref).name }
        : { id: ref[0], name: ref[1] };

const toUserFields = (row: undefined | UserRow) => ({
    starred: toIso(row?.starred),
    userRating: row?.rating || undefined,
});

const toAnimatedCoverArt = (id: null | string | undefined) =>
    id ? [{ contentType: 'video/mp4', id }] : undefined;

const toArtist = (data: LibraryData, row: ArtistRow) => ({
    albumCount: row.albumCount,
    coverArt: row.coverArt ?? undefined,
    id: row.id,
    name: row.name,
    roles: row.roles,
    sortName: row.sortName ?? undefined,
    ...toUserFields(data.tables.userArtists.get(row.id)),
});

const toAlbum = (data: LibraryData, row: AlbumRow) => {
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

const toSong = (data: LibraryData, row: SongRow) => {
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

// How a song leads to another one that it is made from, and the other way around. Karaoke versions
// and edits are left out, as they sound like the same song twice in a row.
const LINKS: Record<string, [toOriginal: SongLink, fromOriginal: SongLink] | undefined> = {
    acapella_of: ['full', 'acapella'],
    based_on: ['basedOn', 'basisOf'],
    cover_of: ['coverOf', 'coveredBy'],
    instrumental_of: ['full', 'instrumental'],
    interpolates: ['interpolates', 'interpolatedBy'],
    live_version_of: ['studio', 'live'],
    mashes_up: ['mashesUp', 'mashedUpBy'],
    remix_of: ['remixOf', 'remixedBy'],
    samples: ['samples', 'sampledBy'],
};
// Another version of the same recording
const VERSIONS = new Set<SongLink>(['acapella', 'full', 'instrumental', 'live', 'studio']);
// After so many songs of one artist, a trail goes somewhere else
const MAX_SAME_ARTIST = 3;

interface LinkedSong {
    link: SongLink;
    song: SongRow;
}

const songLinks = (data: LibraryData) =>
    data.view('songLinks', ['relations', 'songs'], () => {
        const links = new Map<string, LinkedSong[]>();
        const add = (from: SongRow, link: SongLink, song: SongRow) => {
            const all = links.get(from.id);
            if (all) all.push({ link, song });
            else links.set(from.id, [{ link, song }]);
        };
        for (const { from, to, type } of data.tables.relations.values()) {
            const [version, original] = [data.tables.songs.get(from), data.tables.songs.get(to)];
            const kinds = LINKS[type];
            if (!version || !original || !kinds) continue;
            add(version, kinds[0], original);
            add(original, kinds[1], version);
        }
        return links;
    });

// Where a trail of related songs goes on, without those it had already. If the song has no relation
// left, the next one is by the same artist and does have one. Null if there are no relations at all.
const pickRelatedSong = (
    data: LibraryData,
    id: string | undefined,
    exclude: string[],
    folder: string,
): LinkedSong | null => {
    const { albums, songs } = data.tables;
    const links = songLinks(data);
    const isIn = inFolder(folder);
    // Those of the album if it has none of its own
    const artistsOf = (song: SongRow) =>
        song.artists.length ? song.artists : (albums.get(song.albumId)?.artists ?? []);
    // The library can have a song more than once
    const nameOf = (song: SongRow) =>
        `${song.title.toLowerCase()} ${artistsOf(song).slice(0, 1).map(refId)}`;
    const past = [...exclude, id ?? ''].flatMap((song) => songs.get(song) ?? []);
    const used = new Set(past.map(nameOf));
    const isFree = (song: SongRow) =>
        !used.has(nameOf(song)) && isIn(getComplete(albums, song.albumId));
    const isBy = (artists: ArtistRef[], song: SongRow) => {
        const ids = new Set(artists.map(refId));
        return artistsOf(song).some((ref) => ids.has(refId(ref)));
    };
    const leadsOn = (song: SongRow) =>
        links.get(song.id)!.some((next) => isFree(next.song) && nameOf(next.song) !== nameOf(song));
    // Rather to another artist, or one with many relations would keep the trail for itself
    const leadsAway = (song: SongRow) =>
        links.get(song.id)!.some((next) => isFree(next.song) && !isBy(artistsOf(song), next.song));
    const prefer = <T>(items: T[], isBetter: (item: T) => boolean) => {
        const better = items.filter(isBetter);
        return better.length ? better : items;
    };

    const current = songs.get(id ?? '');
    const artists = current ? artistsOf(current) : [];
    if (current) {
        const related = (links.get(current.id) ?? []).filter(({ song }) => isFree(song));
        const next = sample(
            prefer(
                prefer(related, ({ link }) => !VERSIONS.has(link)),
                ({ song }) => !isBy(artists, song),
            ),
        );
        if (next) return next;
    }

    const open = [...links.keys()]
        .map((song) => songs.get(song)!)
        .filter((song) => isFree(song) && leadsOn(song));
    const recent = past.slice(-MAX_SAME_ARTIST);
    const isStuck =
        recent.length === MAX_SAME_ARTIST &&
        artists.some((artist) => recent.every((song) => isBy([artist], song)));
    if (current && !isStuck) {
        const near = open.filter((song) => song.albumId === current.albumId || isBy(artists, song));
        const song = sample(prefer(near, leadsAway));
        if (song) {
            return { link: song.albumId === current.albumId ? 'sameAlbum' : 'sameArtist', song };
        }
    }
    const song = sample(open);
    return song ? { link: 'none', song } : null;
};

// Last.fm's genres first, then those of the files that aren't among them
const mergeGenres = ({ genres, lastFmGenres }: AlbumRow) =>
    lastFmGenres ? uniqBy([...lastFmGenres, ...genres], (name) => name.toLowerCase()) : genres;

// Albums by them, and those they only appear on
const albumsByArtist = (data: LibraryData) =>
    data.view('albumsByArtist', ['albums', 'songs'], () => {
        const albums = new Map<string, Set<string>>();
        const add = (ref: ArtistRef, albumId: string) => {
            const id = refId(ref);
            const ids = albums.get(id);
            if (ids) ids.add(albumId);
            else albums.set(id, new Set([albumId]));
        };
        for (const album of data.tables.albums.values()) {
            for (const ref of album.artists) add(ref, album.id);
        }
        for (const song of data.tables.songs.values()) {
            for (const ref of song.artists) add(ref, song.albumId);
            for (const [, ref] of song.contributors) add(ref, song.albumId);
        }
        return albums;
    });

const albumPlays = (data: LibraryData) =>
    data.view('albumPlays', ['songs', 'userSongs'], () => {
        const plays = new Map<string, { duration: number; played: null | number }>();
        for (const { id, playDuration, played } of data.tables.userSongs.values()) {
            const song = data.tables.songs.get(id);
            if (!song) continue;
            const album = plays.get(song.albumId);
            plays.set(song.albumId, {
                duration: (album?.duration ?? 0) + playDuration,
                played: Math.max(album?.played ?? 0, played ?? 0) || null,
            });
        }
        return plays;
    });

// More than any tile shows
const PILE_SIZE = 8;

const byPlays = (data: LibraryData): Compare<AlbumRow> => {
    const plays = albumPlays(data);
    return (a, b) =>
        (plays.get(b.id)?.duration ?? 0) - (plays.get(a.id)?.duration ?? 0) ||
        b.created - a.created;
};

// The most played albums of each genre that have a cover. None is in two piles, so small genres choose
// first. Made again only after the albums changed, as what is on a page shouldn't move after every song.
const genrePiles = (data: LibraryData, genres: string[], folder: string) =>
    data.view(
        `genrePiles ${folder}`,
        ['albums'],
        () => {
            const albums = new Map(genres.map((genre) => [genre, [] as AlbumRow[]]));
            for (const album of sorted(allAlbums(data, folder), byPlays(data))) {
                if (!album.coverArt) continue;
                for (const genre of new Set(album.genres)) albums.get(genre)?.push(album);
            }
            const used = new Set<AlbumRow>();
            const piles: Record<string, AlbumRow[]> = {};
            for (const [genre, all] of [...albums].sort(([, a], [, b]) => a.length - b.length)) {
                piles[genre] = all.filter((album) => !used.has(album)).slice(0, PILE_SIZE);
                piles[genre].forEach((album) => used.add(album));
            }
            return piles;
        },
        genres.join('\n'),
    );

const inFolder = (folder: string) => {
    const index = Number(folder);
    return (album: AlbumRow) => folder === '' || album.musicFolder === index;
};

// The folder of a song is that of its album
const songTables = (folder: string): TableName[] => (folder ? ['albums', 'songs'] : ['songs']);

const allSongs = (data: LibraryData, folder = '') =>
    data.view(`songs ${folder}`, songTables(folder), () => {
        const { albums, songs } = data.tables;
        const isIn = inFolder(folder);
        return sorted(
            folder
                ? songs.values().filter((song) => isIn(getComplete(albums, song.albumId)))
                : songs.values(),
        );
    });

const songsByAlbum = (data: LibraryData) =>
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

const artistOrder = (artist: ArtistRow) =>
    (
        artist.sortNameLatin ||
        artist.sortName ||
        artist.nameLatin ||
        artist.name ||
        ''
    ).toLowerCase();

// With the number of their albums in the folder
const albumArtists = (data: LibraryData, folder: string) =>
    data.view(`albumArtists ${folder}`, ['albums', 'artists'], () => {
        const counts = new Map<string, number>();
        for (const album of [...data.tables.albums.values()].filter(inFolder(folder))) {
            for (const id of new Set(album.artists.map(refId))) {
                counts.set(id, (counts.get(id) ?? 0) + 1);
            }
        }
        return sorted(
            [...counts].map(([id, albumCount]) => ({
                ...getComplete(data.tables.artists, id),
                albumCount,
            })),
            (a, b) => compare(artistOrder(a), artistOrder(b)),
            (a, b) => compare(a.name.toLowerCase(), b.name.toLowerCase()),
        );
    });

const allAlbums = (data: LibraryData, folder: string) =>
    data.view(`albums ${folder}`, ['albums'], () => {
        const isIn = inFolder(folder);
        // Those without an artist are only in searches
        return [...data.tables.albums.values()].filter(
            (album) => album.artists.length > 0 && isIn(album),
        );
    });

const listAlbums = (data: LibraryData, params: LibraryParams): AlbumRow[] | null => {
    const type = params.type?.[0];
    const folder = params.musicFolderId?.[0] ?? '';
    const all = () => allAlbums(data, folder);
    const byName = () =>
        data.view(`alphabeticalByName ${folder}`, ['albums'], () =>
            sorted(all(), (a, b) => compare(a.name, b.name)),
        );
    switch (type) {
        case 'alphabeticalByArtist':
            return data.view(`${type} ${folder}`, ['albums', 'artists'], () => {
                const orders = new Map(
                    all().map(({ artists, id }) => {
                        const artist = getComplete(data.tables.artists, refId(artists[0]));
                        return [id, [artistOrder(artist), artist.name.toLowerCase()]];
                    }),
                );
                return sorted(
                    all(),
                    (a, b) => compare(orders.get(a.id)![0], orders.get(b.id)![0]),
                    (a, b) => compare(orders.get(a.id)![1], orders.get(b.id)![1]),
                );
            });
        case 'alphabeticalByName':
            return byName();
        case 'byGenre': {
            const genre = params.genre?.[0] ?? '';
            return data.view(
                `${type} ${folder}`,
                ['albums'],
                () => byName().filter(({ genres }) => genres.includes(genre)),
                genre,
            );
        }
        case 'byYear': {
            const years = [params.fromYear?.[0] ?? 1800, params.toYear?.[0] ?? 2200].map(Number);
            const [from, to] = [Math.min(...years), Math.max(...years)];
            return data.view(
                `${type} ${folder}`,
                ['albums'],
                () =>
                    sorted(
                        all().filter(({ year }) => (year ?? 0) >= from && (year ?? 0) <= to),
                        (a, b) => (b.year ?? 0) - (a.year ?? 0),
                        (a, b) => byId(b, a),
                    ),
                `${from} ${to}`,
            );
        }
        case 'frequent':
        case 'recent':
            return data.view(`${type} ${folder}`, ['albums', 'songs', 'userSongs'], () => {
                const plays = albumPlays(data);
                const value = ({ id }: AlbumRow) =>
                    plays.get(id)?.[type === 'frequent' ? 'duration' : 'played'] ?? 0;
                return sorted(
                    all().filter((album) => value(album) > 0),
                    (a, b) => value(b) - value(a),
                );
            });
        case 'newest':
            return data.view(`${type} ${folder}`, ['albums'], () =>
                sorted(all(), (a, b) => b.created - a.created),
            );
        case 'random': {
            // The pages after the first one go on in the same order, so albums rarely come twice
            const order = data.view(`${type} ${folder}`, [], () => ({
                albums: shuffle(all()),
                used: false,
            }));
            if (order.used && !Number(params.offset?.[0] ?? 0)) order.albums = shuffle(all());
            order.used = true;
            // Some may have changed or be gone since then
            return order.albums.flatMap(({ id }) => data.tables.albums.get(id) ?? []);
        }
        case 'starred':
            return data.view(`${type} ${folder}`, ['albums', 'userAlbums'], () =>
                byName().filter(({ id }) => data.tables.userAlbums.get(id)?.starred),
            );
        default:
            return null;
    }
};

interface Searchable<T> {
    latin: string;
    name: string;
    row: T;
}

const toSearchable = <T>(
    rows: T[],
    names: (row: T) => [name: string, latin: null | string],
): Searchable<T>[] =>
    rows.map((row) => {
        const [name, latin] = names(row);
        return { latin: latin?.toLowerCase() ?? '', name: name.toLowerCase(), row };
    });

// Those that have all words in this order, best ones first
const search = <T>(searchable: Searchable<T>[], words: string[]): T[] => {
    const phrase = words.join(' ');
    const laterPhrase = ` ${phrase}`;
    const rank = (name: string) => {
        let from = 0;
        for (const word of words) {
            const at = name.indexOf(word, from);
            if (at < 0) return 4;
            from = at + word.length;
        }
        if (name === phrase) return 0;
        if (name.startsWith(phrase)) return 1;
        return name.includes(laterPhrase) ? 2 : 3;
    };
    const ranks: T[][] = [[], [], [], []];
    for (const { latin, name, row } of searchable) {
        const best = latin ? Math.min(rank(name), rank(latin)) : rank(name);
        if (best < 4) ranks[best].push(row);
    }
    return ranks.flat();
};

// Names that start with something, and MusicBrainz IDs. Only the server knows those.
const isSpecialSearch = (query: string) =>
    /\*$|^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i.test(query);

const searchLibrary = (data: LibraryData, params: LibraryParams) => {
    const query = params.query?.[0] ?? '';
    const folder = params.musicFolderId?.[0] ?? '';
    const words = query === '""' ? [] : query.toLowerCase().split(/\s+/).filter(Boolean);
    // `rows` are in the order of their IDs
    const find = <T>(
        kind: string,
        tables: TableName[],
        rows: () => T[],
        names: (row: T) => [name: string, latin: null | string],
    ) => {
        const count = Number(params[`${kind}Count`]?.[0] ?? 20);
        if (!count) return [];
        const matches = () =>
            data.view(
                `search ${kind} ${folder}`,
                tables,
                () => {
                    const searchable = data.view(`searchable ${kind} ${folder}`, tables, () =>
                        toSearchable(rows(), names),
                    );
                    return search(searchable, words);
                },
                words.join(' '),
            );
        return getPage(words.length ? matches() : rows(), params[`${kind}Offset`], count);
    };
    return {
        album: find(
            'album',
            ['albums'],
            () => sorted(data.tables.albums.values().filter(inFolder(folder))),
            (album) => [album.name, album.nameLatin],
        ).map((album) => toAlbum(data, album)),
        artist: find(
            'artist',
            ['albums', 'artists'],
            () => sorted(albumArtists(data, folder)),
            (artist) => [artist.name, artist.nameLatin],
        ).map((artist) => toArtist(data, artist)),
        song: find(
            'song',
            songTables(folder),
            () => allSongs(data, folder),
            (song) => [song.title, song.titleLatin],
        ).map((song) => toSong(data, song)),
    };
};

const getStarred = (data: LibraryData, params: LibraryParams) => {
    const folder = params.musicFolderId?.[0] ?? '';
    const isIn = inFolder(folder);
    const { albums, songs, userAlbums, userArtists, userSongs } = data.tables;
    const artists = new Map(
        albumArtists(data, folder)
            .filter(({ id }) => userArtists.has(id))
            .map((artist) => [artist.id, artist]),
    );
    // Newest star first. What is starred can be gone from the library.
    const starred = <T>(users: Map<string, UserRow>, rows: Map<string, T>) =>
        sorted(
            users.values().filter((user) => user.starred !== null),
            (a, b) => b.starred! - a.starred!,
        ).flatMap(({ id }) => rows.get(id) ?? []);
    return {
        album: starred(userAlbums, albums)
            .filter(isIn)
            .map((album) => toAlbum(data, album)),
        artist: starred(userArtists, artists).map((artist) => toArtist(data, artist)),
        song: starred(userSongs, songs)
            .filter((song) => isIn(getComplete(albums, song.albumId)))
            .map((song) => toSong(data, song)),
    };
};

const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

const answers: Record<string, (data: LibraryData, params: LibraryParams) => LibraryAnswer | null> =
    {
        // Not one of the server, which has them by name
        genreAlbums: (data, { first = [], genre, musicFolderId, offset, size }) => {
            const name = genre?.[0] ?? '';
            const folder = musicFolderId?.[0] ?? '';
            const albums = data.view(
                `genreAlbums ${folder}`,
                ['albums'],
                () => {
                    const all = allAlbums(data, folder).filter(({ genres }) =>
                        genres.includes(name),
                    );
                    const order = new Map(first.map((id, i) => [id, i]));
                    const place = ({ id }: AlbumRow) => order.get(id) ?? first.length;
                    return sorted(all, (a, b) => place(a) - place(b), byPlays(data));
                },
                [name, ...first].join('\n'),
            );
            return {
                body: {
                    album: getPage(albums, offset, Number(size?.[0] ?? 10)).map((album) =>
                        toAlbum(data, album),
                    ),
                },
                totalCount: albums.length,
            };
        },
        // Not one of the server either
        genrePiles: (data, { genre = [], musicFolderId }) => ({
            body: Object.fromEntries(
                Object.entries(genrePiles(data, genre, musicFolderId?.[0] ?? '')).map(
                    ([name, albums]) => [name, albums.map((album) => toAlbum(data, album))],
                ),
            ),
        }),
        getAlbum: (data, { id }) => {
            const album = data.tables.albums.get(id?.[0] ?? '');
            if (!album) return null;
            const songs = songsByAlbum(data).get(album.id) ?? [];
            // Some are not here yet
            if (album.songCount !== songs.length) return null;
            const song = songs.map((row) => toSong(data, row));
            return {
                body: {
                    album: { ...toAlbum(data, { ...album, genres: mergeGenres(album) }), song },
                },
            };
        },
        getAlbumList2: (data, params) => {
            const albums = listAlbums(data, params);
            if (!albums) return null;
            const page = getPage(albums, params.offset, Number(params.size?.[0] ?? 10));
            return {
                body: { albumList2: { album: page.map((album) => toAlbum(data, album)) } },
                totalCount: albums.length,
            };
        },
        getArtist: (data, { id }) => {
            const artist = data.tables.artists.get(id?.[0] ?? '');
            if (!artist) return null;
            const albums = sorted(
                [...(albumsByArtist(data).get(artist.id) ?? [])].map((albumId) =>
                    getComplete(data.tables.albums, albumId),
                ),
                (a, b) => compare(baseName(a.path), baseName(b.path)),
            );
            return {
                body: {
                    artist: {
                        ...toArtist(data, artist),
                        album: albums.map((album) => toAlbum(data, album)),
                        albumCount: albums.length,
                    },
                },
            };
        },
        getArtists: (data, { musicFolderId }) => ({
            body: {
                artists: {
                    index: [
                        {
                            artist: albumArtists(data, musicFolderId?.[0] ?? '').map((artist) =>
                                toArtist(data, artist),
                            ),
                            name: '',
                        },
                    ],
                },
            },
        }),
        getGenres: (data) => ({
            body: {
                genres: {
                    genre: sorted(data.tables.genres.values(), (a, b) =>
                        compare(a.name, b.name),
                    ).map(({ albumCount, name, songCount }) => ({
                        albumCount,
                        songCount,
                        value: name,
                    })),
                },
            },
        }),
        getRandomSongs: (data, { fromYear, genre, musicFolderId, size, toYear }) => {
            const [from, to] = [fromYear, toYear].map((year) => year && Number(year[0]));
            const songs = allSongs(data, musicFolderId?.[0]).filter((song) => {
                const year = getComplete(data.tables.albums, song.albumId).year ?? 0;
                return (
                    (from === undefined || year >= from) &&
                    (to === undefined || year <= to) &&
                    (!genre || song.genres.includes(genre[0]))
                );
            });
            return {
                body: {
                    randomSongs: {
                        song: getPage(shuffle(songs), undefined, Number(size?.[0] ?? 10)).map(
                            (song) => toSong(data, song),
                        ),
                    },
                },
            };
        },
        getSong: (data, { id }) => {
            const song = data.tables.songs.get(id?.[0] ?? '');
            return song ? { body: { song: toSong(data, song) } } : null;
        },
        getSongsByGenre: (data, { count, genre, musicFolderId, offset }) => {
            const name = genre?.[0] ?? '';
            const folder = musicFolderId?.[0] ?? '';
            const songs = data.view(
                `songsByGenre ${folder}`,
                songTables(folder),
                () => allSongs(data, folder).filter((song) => song.genres.includes(name)),
                name,
            );
            return {
                body: {
                    songsByGenre: {
                        song: getPage(songs, offset, Number(count?.[0] ?? 10)).map((song) =>
                            toSong(data, song),
                        ),
                    },
                },
            };
        },
        getStarred: (data, params) => ({ body: { starred: getStarred(data, params) } }),
        getStarred2: (data, params) => ({ body: { starred2: getStarred(data, params) } }),
        // Not one of the server
        relatedSong: (data, { exclude = [], id, musicFolderId }) => {
            const next = pickRelatedSong(data, id?.[0], exclude, musicFolderId?.[0] ?? '');
            return next && { body: { link: next.link, song: toSong(data, next.song) } };
        },
        search3: (data, params) =>
            isSpecialSearch(params.query?.[0] ?? '')
                ? null
                : { body: { searchResult3: searchLibrary(data, params) } },
        // Not one of the server, but for its answers about songs
        userSongs: ({ tables }, { id = [] }) => ({
            body: Object.fromEntries(
                id
                    .filter((song) => tables.songs.has(song))
                    .map((song) => [song, toUserFields(tables.userSongs.get(song))]),
            ),
        }),
    };

export const canAnswer = (endpoint: string) => Object.hasOwn(answers, endpoint);

// Null if the library doesn't have it. The server knows what to say then.
export const answer = (data: LibraryData, endpoint: string, params: LibraryParams) => {
    if (!canAnswer(endpoint)) return null;
    try {
        return answers[endpoint](data, params);
    } catch (error) {
        if (error instanceof IncompleteError) return null;
        throw error;
    }
};
