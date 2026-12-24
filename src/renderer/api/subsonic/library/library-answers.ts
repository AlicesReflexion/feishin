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
        path: `${album.path}/${row.filename}`,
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

// Last.fm's genres first, then those of the files that aren't among them
const mergeGenres = ({ genres, lastFmGenres }: AlbumRow) =>
    lastFmGenres ? uniqBy([...lastFmGenres, ...genres], (name) => name.toLowerCase()) : genres;

// Albums by them, and those they only appear on
const albumsByArtist = (data: LibraryData) =>
    data.view('albumsByArtist', ['albums', 'songs'], () => {
        const albums = new Map<string, Set<string>>();
        const add = (ref: ArtistRef, albumId: string) => {
            const id = refId(ref);
            if (!albums.has(id)) albums.set(id, new Set());
            albums.get(id)!.add(albumId);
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

const inFolder = (folder: string) => {
    const index = Number(folder);
    return (album: AlbumRow | undefined) => folder === '' || album?.musicFolder === index;
};

// The folder of a song is that of its album
const songTables = (folder: string): TableName[] => (folder ? ['albums', 'songs'] : ['songs']);

const allSongs = (data: LibraryData, folder = '') =>
    data.view(`songs ${folder}`, songTables(folder), () => {
        const { albums, songs } = data.tables;
        const isIn = inFolder(folder);
        return sorted(
            folder
                ? songs.values().filter((song) => isIn(albums.get(song.albumId)))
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

// Albums by them, and those they only appear on
const albumsByArtist = (data: LibraryData) =>
    data.view('albumsByArtist', ['albums', 'songs'], () => {
        const albums = new Map<string, Set<string>>();
        const add = (ref: ArtistRef, albumId: string) => {
            const id = refId(ref);
            if (!albums.has(id)) albums.set(id, new Set());
            albums.get(id)!.add(albumId);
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

const inFolder = (folder: string) => {
    const index = Number(folder);
    return (album: AlbumRow | undefined) => folder === '' || album?.musicFolder === index;
};

// The folder of a song is that of its album
const songTables = (folder: string): TableName[] => (folder ? ['albums', 'songs'] : ['songs']);

const allSongs = (data: LibraryData, folder = '') =>
    data.view(`songs ${folder}`, songTables(folder), () => {
        const { albums, songs } = data.tables;
        const isIn = inFolder(folder);
        return sorted(
            folder
                ? songs.values().filter((song) => isIn(albums.get(song.albumId)))
                : songs.values(),
        );
    });

const songsByAlbum = (data: LibraryData) =>
    data.view('songsByAlbum', ['songs'], () => {
        const albums = Map.groupBy(allSongs(data), (song) => song.albumId);
        for (const songs of albums.values()) {
            songs.sort(
                (a, b) =>
                    (a.discNumber ?? 0) - (b.discNumber ?? 0) || (a.track ?? 0) - (b.track ?? 0),
            );
        }
        return albums;
    });

const artistOrder = (artist: ArtistRow | undefined) =>
    (
        artist?.sortNameLatin ||
        artist?.sortName ||
        artist?.nameLatin ||
        artist?.name ||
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
            [...data.tables.artists.values()].flatMap((artist) => {
                const albumCount = counts.get(artist.id);
                return albumCount ? { ...artist, albumCount } : [];
            }),
            (a, b) => compare(artistOrder(a), artistOrder(b)),
            (a, b) => compare(a.name.toLowerCase(), b.name.toLowerCase()),
        );
    });

const allAlbums = (data: LibraryData, folder: string) =>
    data.view(`albums ${folder}`, ['albums'], () => {
        const isIn = inFolder(folder);
        return sorted(
            // Those without an artist are only in searches
            data.tables.albums.values().filter((album) => album.artists.length > 0 && isIn(album)),
            (a, b) => compare(a.name, b.name),
        );
    });

const listAlbums = (data: LibraryData, params: LibraryParams): AlbumRow[] | null => {
    const type = params.type?.[0];
    const folder = params.musicFolderId?.[0] ?? '';
    const all = () => allAlbums(data, folder);
    switch (type) {
        case 'alphabeticalByArtist':
            return data.view(`${type} ${folder}`, ['albums', 'artists'], () => {
                const orders = new Map(
                    all().map(({ artists, id }) => {
                        const artist = data.tables.artists.get(refId(artists[0]));
                        return [id, [artistOrder(artist), artist?.name.toLowerCase() ?? '']];
                    }),
                );
                return sorted(
                    all(),
                    (a, b) => compare(orders.get(a.id)![0], orders.get(b.id)![0]),
                    (a, b) => compare(orders.get(a.id)![1], orders.get(b.id)![1]),
                );
            });
        case 'alphabeticalByName':
            return all();
        case 'byGenre': {
            const genre = params.genre?.[0] ?? '';
            return data.view(
                `${type} ${folder}`,
                ['albums'],
                () => all().filter(({ genres }) => genres.includes(genre)),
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
        default:
            return null;
    }
};

const toSearchable = <T>(rows: T[], names: (row: T) => (null | string)[]) =>
    rows.map((row) => ({ names: names(row).flatMap((name) => name?.toLowerCase() || []), row }));

// Those that have all words in this order, best ones first
const search = <T>(searchable: { names: string[]; row: T }[], words: string[]): T[] => {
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
    for (const { names, row } of searchable) {
        let best = 4;
        for (const name of names) best = Math.min(best, rank(name));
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
        names: (row: T) => (null | string)[],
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
                query,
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
            .filter((song) => isIn(albums.get(song.albumId)))
            .map((song) => toSong(data, song)),
    };
};

const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

const answers: Record<string, (data: LibraryData, params: LibraryParams) => LibraryAnswer | null> =
    {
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
                [...(albumsByArtist(data).get(artist.id) ?? [])].flatMap(
                    (albumId) => data.tables.albums.get(albumId) ?? [],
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
                const year = data.tables.albums.get(song.albumId)?.year ?? 0;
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
        search3: (data, params) =>
            isSpecialSearch(params.query?.[0] ?? '')
                ? null
                : { body: { searchResult3: searchLibrary(data, params) } },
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
