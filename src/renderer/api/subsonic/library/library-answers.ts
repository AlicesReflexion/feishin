import {
    AlbumRow,
    ArtistRef,
    ArtistRow,
    LibraryData,
    SongRow,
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

const shuffled = <T>(items: T[], count = items.length) => {
    const result = [...items];
    for (let i = 0; i < Math.min(count, result.length); i++) {
        const other = i + Math.floor(Math.random() * (result.length - i));
        [result[i], result[other]] = [result[other], result[i]];
    }
    return result.slice(0, count);
};

const toIso = (time: null | number | undefined) =>
    time == null ? undefined : new Date(time).toISOString();

const refId = (ref: ArtistRef) => (typeof ref === 'string' ? ref : ref[0]);

const toArtistRef = (data: LibraryData, ref: ArtistRef) =>
    typeof ref === 'string'
        ? { id: ref, name: data.tables.artists.get(ref)?.name ?? '' }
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
    const album = data.tables.albums.get(row.albumId);
    const user = data.tables.userSongs.get(row.id);
    const artists = row.artists.map((ref) => toArtistRef(data, ref));
    const albumArtists = album?.artists.map((ref) => toArtistRef(data, ref)) ?? [];
    const artist = artists[0] ?? albumArtists[0];
    return {
        album: album?.name,
        albumArtists,
        albumId: row.albumId,
        animatedCoverArt: toAnimatedCoverArt(album?.animatedCoverArt),
        artist: artist?.name,
        artistId: artist?.id,
        artists,
        bitRate: row.bitRate,
        contentType: row.contentType,
        contributors: row.contributors.map(([role, ref]) => ({
            artist: toArtistRef(data, ref),
            role,
        })),
        coverArt: row.ownCoverArt ? row.id : (album?.coverArt ?? undefined),
        created: toIso(row.created),
        discNumber: row.discNumber ?? undefined,
        duration: row.duration,
        genres: row.genres.map((name) => ({ name })),
        id: row.id,
        isDir: false,
        parent: row.albumId,
        path: album ? `${album.path}/${row.filename}` : row.filename,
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
const mergeGenres = ({ genres, lastFmGenres }: AlbumRow) => {
    if (!lastFmGenres) return genres;
    const known = new Set(lastFmGenres.map((name) => name.toLowerCase()));
    return [...lastFmGenres, ...genres.filter((name) => !known.has(name.toLowerCase()))];
};

const songsByAlbum = (data: LibraryData) =>
    data.view('songsByAlbum', ['songs'], () =>
        Map.groupBy(
            sorted(
                data.tables.songs.values(),
                (a, b) => (a.discNumber ?? 0) - (b.discNumber ?? 0),
                (a, b) => (a.track ?? 0) - (b.track ?? 0),
            ),
            (song) => song.albumId,
        ),
    );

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

const inFolder = (folder: string) => (album: AlbumRow | undefined) =>
    folder === '' || album?.musicFolder === Number(folder);

const artistOrder = (artist: ArtistRow | undefined) =>
    (
        artist?.sortNameLatin ||
        artist?.sortName ||
        artist?.nameLatin ||
        artist?.name ||
        ''
    ).toLowerCase();

const albumArtists = (data: LibraryData, folder: string) =>
    data.view(`albumArtists ${folder}`, ['albums', 'artists'], () => {
        const ids = new Set(
            [...data.tables.albums.values()]
                .filter(inFolder(folder))
                .flatMap((album) => album.artists.map(refId)),
        );
        return sorted(
            [...data.tables.artists.values()].filter(({ id }) => ids.has(id)),
            (a, b) => compare(artistOrder(a), artistOrder(b)),
            (a, b) => compare(a.name.toLowerCase(), b.name.toLowerCase()),
        );
    });

const allAlbums = (data: LibraryData, folder: string) =>
    data.view(`albums ${folder}`, ['albums'], () =>
        // Those without an artist are only in searches
        sorted(data.tables.albums.values(), (a, b) => compare(a.name, b.name)).filter(
            (album) => album.artists.length > 0 && inFolder(folder)(album),
        ),
    );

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
            return data.view(`${type} ${folder} ${genre}`, ['albums'], () =>
                all().filter(({ genres }) => genres.includes(genre)),
            );
        }
        case 'byYear': {
            const years = [params.fromYear?.[0] ?? 1800, params.toYear?.[0] ?? 2200].map(Number);
            return data.view(`${type} ${folder} ${years}`, ['albums'], () =>
                sorted(
                    all().filter(
                        ({ year }) =>
                            (year ?? 0) >= Math.min(...years) && (year ?? 0) <= Math.max(...years),
                    ),
                    (a, b) => (b.year ?? 0) - (a.year ?? 0),
                    (a, b) => byId(b, a),
                ),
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
            // The pages after the first one are of the same order, so no album comes twice
            const order = data.view(`${type} ${folder}`, ['albums'], () => ({
                albums: shuffled(all()),
                used: false,
            }));
            if (order.used && !Number(params.offset?.[0] ?? 0)) order.albums = shuffled(all());
            order.used = true;
            return order.albums;
        }
        default:
            return null;
    }
};

// Artists, albums and songs that have all words in this order, best ones first
const search = <T extends { id: string }>(
    rows: Iterable<T>,
    query: string,
    names: (row: T) => (null | string)[],
): T[] => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length || query === '""') return sorted(rows);
    const phrase = words.join(' ');
    const rank = (name: null | string) => {
        if (!name) return Infinity;
        const lower = name.toLowerCase();
        let from = 0;
        for (const word of words) {
            const at = lower.indexOf(word, from);
            if (at < 0) return Infinity;
            from = at + word.length;
        }
        if (lower === phrase) return 0;
        if (lower.startsWith(phrase)) return 1;
        return lower.includes(` ${phrase}`) ? 2 : 3;
    };
    const ranks = new Map<string, number>();
    const matches: T[] = [];
    for (const row of rows) {
        const best = Math.min(...names(row).map(rank));
        if (best === Infinity) continue;
        ranks.set(row.id, best);
        matches.push(row);
    }
    return sorted(matches, (a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
};

const searchLibrary = (data: LibraryData, params: LibraryParams) => {
    const query = params.query?.[0] ?? '';
    const folder = params.musicFolderId?.[0] ?? '';
    const isIn = inFolder(folder);
    const page = <T>(kind: string, find: () => T[]) => {
        const count = Number(params[`${kind}Count`]?.[0] ?? 20);
        const offset = Number(params[`${kind}Offset`]?.[0] ?? 0);
        return count ? find().slice(offset, offset + count) : [];
    };
    const { albums, songs } = data.tables;
    return {
        album: page('album', () =>
            data.view(`search albums ${folder} ${query}`, ['albums'], () =>
                search([...albums.values()].filter(isIn), query, (album) => [
                    album.name,
                    album.nameLatin,
                ]),
            ),
        ).map((album) => toAlbum(data, album)),
        artist: page('artist', () =>
            data.view(`search artists ${folder} ${query}`, ['albums', 'artists'], () =>
                search(albumArtists(data, folder), query, (artist) => [
                    artist.name,
                    artist.nameLatin,
                ]),
            ),
        ).map((artist) => toArtist(data, artist)),
        song: page('song', () =>
            data.view(`search songs ${folder} ${query}`, ['albums', 'songs'], () =>
                search(
                    [...songs.values()].filter((song) => isIn(albums.get(song.albumId))),
                    query,
                    (song) => [song.title, song.titleLatin],
                ),
            ),
        ).map((song) => toSong(data, song)),
    };
};

const getStarred = (data: LibraryData, params: LibraryParams) => {
    const isIn = inFolder(params.musicFolderId?.[0] ?? '');
    const { albums, artists, songs, userAlbums, userArtists, userSongs } = data.tables;
    // Newest star first. What is starred can be gone from the library.
    const starred = <T>(users: Map<string, UserRow>, rows: Map<string, T>) =>
        sorted(
            [...users.values()].filter((user) => user.starred !== null),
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
            const song = (songsByAlbum(data).get(album.id) ?? []).map((row) => toSong(data, row));
            return {
                body: {
                    album: { ...toAlbum(data, { ...album, genres: mergeGenres(album) }), song },
                },
            };
        },
        getAlbumList2: (data, params) => {
            const albums = listAlbums(data, params);
            if (!albums) return null;
            const offset = Number(params.offset?.[0] ?? 0);
            const page = albums.slice(offset, offset + Number(params.size?.[0] ?? 10));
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
            const isIn = inFolder(musicFolderId?.[0] ?? '');
            const songs = [...data.tables.songs.values()].filter((song) => {
                const album = data.tables.albums.get(song.albumId);
                const year = album?.year ?? 0;
                return (
                    (!fromYear || year >= Number(fromYear[0])) &&
                    (!toYear || year <= Number(toYear[0])) &&
                    (!genre || song.genres.includes(genre[0])) &&
                    isIn(album)
                );
            });
            return {
                body: {
                    randomSongs: {
                        song: shuffled(songs, Number(size?.[0] ?? 10)).map((song) =>
                            toSong(data, song),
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
            const isIn = inFolder(folder);
            const songs = data.view(`songsByGenre ${folder} ${name}`, ['albums', 'songs'], () =>
                sorted(
                    [...data.tables.songs.values()].filter(
                        (song) =>
                            song.genres.includes(name) &&
                            isIn(data.tables.albums.get(song.albumId)),
                    ),
                ),
            );
            const start = Number(offset?.[0] ?? 0);
            return {
                body: {
                    songsByGenre: {
                        song: songs
                            .slice(start, start + Number(count?.[0] ?? 10))
                            .map((song) => toSong(data, song)),
                    },
                },
            };
        },
        getStarred: (data, params) => ({ body: { starred: getStarred(data, params) } }),
        getStarred2: (data, params) => ({ body: { starred2: getStarred(data, params) } }),
        search3: (data, params) => ({ body: { searchResult3: searchLibrary(data, params) } }),
    };

export const canAnswer = (endpoint: string) => Object.hasOwn(answers, endpoint);

// Null if the library doesn't have it. The server knows what to say then.
export const answer = (data: LibraryData, endpoint: string, params: LibraryParams) =>
    canAnswer(endpoint) ? answers[endpoint](data, params) : null;
