import maxBy from 'lodash/maxBy';
import sum from 'lodash/sum';
import uniqBy from 'lodash/uniqBy';

import {
    ComposerRow,
    LibraryData,
    PerformanceRow,
    PieceRow,
    SongRow,
} from '/@/renderer/api/subsonic/library/library-data';
import {
    byId,
    getComplete,
    refId,
    songsByAlbum,
    sorted,
    toAlbum,
    toArtist,
    toSong,
} from '/@/renderer/api/subsonic/library/library-items';
import { Performance, Piece, PiecePart, RecordingSummary } from '/@/shared/types/classical-types';

// What the songs of the library have to do with classical pieces. Gonic doesn't answer any of this, it
// only has the rows.

interface Recording {
    albumId: string;
    songs: SongRow[];
}
interface Section extends Recording {
    pieceId: null | string;
}

// More than a page has room for
const MAX_NAMES = 3;
// Composers could make records from then on
const FIRST_RECORDS = 1930;

const SOLOISTS = ['instrument', 'voice', 'performer'];
const LEADERS = ['ensemble', 'conductor'];

// One part for each movement. If a song is there as the original and as an arrangement of it, it is the
// arrangement, and the whole piece isn't there next to one of its movements.
const getParts = (data: LibraryData, songId: string): PerformanceRow['pieces'] => {
    const all = (data.tables.performances.get(songId)?.pieces ?? []).filter(({ piece }) =>
        data.tables.pieces.has(piece),
    );
    if (all.length < 2) return all;
    const parts = uniqBy(
        all.toSorted((a, b) => Number(!a.version) - Number(!b.version)),
        ({ movement, piece }) => `${piece} ${movement}`,
    );
    return all.filter(
        (part) =>
            parts.includes(part) &&
            (part.movement ||
                !parts.some(({ movement, piece }) => movement && piece === part.piece)),
    );
};

const toPerformance = (data: LibraryData, song: SongRow): Performance => {
    const row = data.tables.performances.get(song.id);
    const parts = getParts(data, song.id);
    return {
        id: song.id,
        parts: parts.map(
            ({ movement, numeral, performed, piece, title, version, within }): PiecePart => ({
                movementId: movement,
                numeral,
                performed,
                pieceId: piece,
                title,
                version,
                within,
            }),
        ),
        performers: (row?.performers ?? []).map(({ artist, name, plays, role, solo }) => ({
            artistId: artist,
            name,
            plays,
            role,
            solo,
        })),
        recordedAt: row?.recordedAt ?? null,
        recordedFrom: row?.recordedFrom ?? null,
        recordedTo: row?.recordedTo ?? null,
    };
};

const getPart = (data: LibraryData, song: SongRow, pieceId: null | string) =>
    getParts(data, song.id).find(({ piece }) => piece === pieceId);

// Without movements, a piece that is there again can be its next part or another recording
const isSameRecording = (data: LibraryData, a: SongRow, b: SongRow) => {
    const [before, after] = [a, b].map(({ id }) => data.tables.performances.get(id));
    const names = new Set(before?.performers.map(({ name }) => name));
    return (
        before?.recordedFrom === after?.recordedFrom &&
        (!names.size ||
            !after?.performers.length ||
            after.performers.some(({ name }) => names.has(name)))
    );
};

// Whether the piece starts from the beginning again, or in another version
const isAnotherTake = (data: LibraryData, { pieceId, songs }: Section, song: SongRow) => {
    const part = getPart(data, song, pieceId);
    const before = songs.map((other) => getPart(data, other, pieceId));
    const last = before.at(-1);
    if (last?.movement === part?.movement) {
        if (last?.version !== part?.version) return true;
        // One movement can go on over several songs
        return !part?.movement && !isSameRecording(data, songs.at(-1)!, song);
    }
    return before.some((other) => other?.movement === part?.movement);
};

const getSections = (data: LibraryData, albumId: string): Section[] => {
    const sections: Section[] = [];
    for (const song of songsByAlbum(data).get(albumId) ?? []) {
        const last = sections.at(-1);
        const parts = getParts(data, song.id);
        const goesOn = last && parts.some(({ piece }) => piece === last.pieceId);
        const pieceId = goesOn ? last.pieceId : (parts[0]?.piece ?? null);
        const isSame = last?.pieceId === pieceId;
        if (isSame && (pieceId === null || !isAnotherTake(data, last, song))) last.songs.push(song);
        else sections.push({ albumId, pieceId, songs: [song] });
    }
    return sections;
};

const childrenOf = (data: LibraryData) =>
    data.view('piecesByParent', ['pieces'], () => {
        const children = Map.groupBy(
            data.tables.pieces.values().filter(({ parentId }) => parentId),
            ({ parentId }) => parentId!,
        );
        for (const pieces of children.values()) {
            pieces.sort(
                (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || byId(a, b),
            );
        }
        return children;
    });

// By piece. An album can have more than one. A collection has those of the albums that play at least
// half of it, and more than one piece, as one nocturne is no recording of all of them.
const recordings = (data: LibraryData) =>
    data.view('recordings', ['performances', 'pieces', 'songs'], () => {
        const { performances, pieces, songs } = data.tables;
        const all = new Map<string, Recording[]>();
        const add = (pieceId: string, recording: Recording) => {
            const others = all.get(pieceId);
            if (others) others.push(recording);
            else all.set(pieceId, [recording]);
        };
        const albumIds = new Set(
            [...performances.keys()].flatMap((id) => songs.get(id)?.albumId ?? []),
        );
        for (const albumId of sorted([...albumIds].map((id) => ({ id }))).map(({ id }) => id)) {
            const ofAlbum = new Map<string, Recording[]>();
            const addSongs = (pieceId: string, added: SongRow[]) => {
                const others = ofAlbum.get(pieceId) ?? [];
                // Other pieces can be in between its movements
                const last = others.at(-1);
                const isSame =
                    last &&
                    added.every((song) => !isAnotherTake(data, { pieceId, ...last }, song)) &&
                    added.every((song) => getPart(data, song, pieceId)?.movement);
                if (isSame) last.songs.push(...added);
                else ofAlbum.set(pieceId, [...others, { albumId, songs: [...added] }]);
            };
            for (const { pieceId, songs } of getSections(data, albumId)) {
                if (!pieceId) continue;
                addSongs(pieceId, songs);
                for (const song of songs) {
                    // It can play more than one movement of a piece
                    const played = new Set(getParts(data, song.id).map(({ piece }) => piece));
                    for (const piece of played) {
                        if (piece !== pieceId) addSongs(piece, [song]);
                    }
                }
            }
            const byCollection = Map.groupBy(ofAlbum.keys(), (id) => pieces.get(id)!.parentId);
            for (const [pieceId, recordings] of ofAlbum) {
                for (const recording of recordings) add(pieceId, recording);
            }
            for (const [parentId, played] of byCollection) {
                const size = parentId && childrenOf(data).get(parentId)?.length;
                if (!size || ofAlbum.has(parentId)) continue;
                if (played.length < size && played.length < Math.max(2, size / 2)) continue;
                const songs = new Set(played.flatMap((id) => ofAlbum.get(id)![0].songs));
                add(parentId, {
                    albumId,
                    songs: songsByAlbum(data)
                        .get(albumId)!
                        .filter((song) => songs.has(song)),
                });
            }
        }
        return all;
    });

// A few pieces only say in their name that they are the ninth of the symphonies next to them
const unmarked = (data: LibraryData) =>
    data.view('unmarked piece', ['pieces'], () => {
        const pieces = [...data.tables.pieces.values()];
        const toKey = ({ composerId }: PieceRow, set: string, number?: string) =>
            [composerId, set.toLowerCase(), number].join();
        const sets = new Map<string, string>();
        const taken = new Set<string>();
        for (const row of pieces) {
            if (!row.set) continue;
            sets.set(toKey(row, row.set), row.set);
            taken.add(toKey(row, row.set, String(row.number)));
        }
        return new Map(
            pieces.flatMap((row) => {
                const match = !row.set && /^(.+?) no\. (\d+)\b/i.exec(row.nameEnglish ?? row.name);
                const set = match && sets.get(toKey(row, match[1]));
                if (!set || taken.has(toKey(row, set, match[2]))) return [];
                return [[row.id, { number: Number(match[2]), set }] as const];
            }),
        );
    });

const getSeries = (data: LibraryData, { id, number, set }: PieceRow) =>
    unmarked(data).get(id) ?? { number, set };

const toPiece = (data: LibraryData, row: PieceRow): Piece => ({
    arrangers: row.arrangers,
    catalogue: row.catalogue,
    coComposers: row.coComposers,
    composerId: row.composerId,
    firstYear: row.firstYear,
    form: row.form,
    id: row.id,
    inLibrary: row.inLibrary,
    isCollection: row.isCollection,
    key: row.key,
    lastYear: row.lastYear,
    listed: row.listed,
    name: row.name,
    nameEnglish: row.nameEnglish,
    nickname: row.nickname,
    note: row.note,
    opus: row.opus,
    parentId: row.parentId,
    position: row.position,
    premiered: row.premiered,
    published: row.published,
    recordingCount: recordings(data).get(row.id)?.length ?? 0,
    scoring: row.scoring,
    status: row.status,
    type: row.type,
    version: row.version,
    versionOf: row.versionOf,
    ...getSeries(data, row),
});

// Those that are the composer, like another spelling, but not "Mozart, Süßmayr". The one with the most
// albums comes first.
const artistsOf = (data: LibraryData, { artists, name }: Pick<ComposerRow, 'artists' | 'name'>) =>
    artists
        .flatMap((id) => data.tables.artists.get(id) ?? [])
        .filter((artist) => artist.name === name || new Set(artist.name.split(', ')).size === 1)
        .sort((a, b) => b.albumCount - a.albumCount);

const toComposer = (data: LibraryData, { artists, ...row }: ComposerRow) => {
    const [artist] = artistsOf(data, { artists, name: row.name });
    return { ...row, artist: artist ? toArtist(data, artist) : null };
};

const composersOf = (data: LibraryData, pieces: Pick<PieceRow, 'composerId'>[]) =>
    [...new Set(pieces.map(({ composerId }) => composerId))]
        .flatMap((id) => data.tables.composers.get(id) ?? [])
        .map((composer) => toComposer(data, composer));

export const getProgramme = (data: LibraryData, albumId: string) => {
    const sections = getSections(data, albumId);
    const { pieces } = data.tables;
    const played = [...new Set(sections.flatMap(({ songs }) => songs))].flatMap((song) =>
        getParts(data, song.id).map(({ piece }) => pieces.get(piece)!),
    );
    if (!played.length) return null;
    const parents = played.flatMap(({ parentId }) => pieces.get(parentId ?? '') ?? []);
    return {
        composers: composersOf(data, played),
        pieces: uniqBy([...played, ...parents], ({ id }) => id).map((row) => toPiece(data, row)),
        sections: sections.map(({ pieceId, songs }) => ({
            pieceId,
            songs: songs.map((song) => toPerformance(data, song)),
        })),
    };
};

const getRelated = (data: LibraryData, piece: PieceRow): PieceRow[] => {
    const isShown = ({ inLibrary, listed }: PieceRow) => inLibrary || listed;
    const children = childrenOf(data).get(piece.isCollection ? piece.id : (piece.parentId ?? ''));
    if (children) return children.filter(isShown);
    const { number, set } = getSeries(data, piece);
    if (!set || number === null) return [];
    return sorted(
        data.tables.pieces.values().filter((other) => {
            if (other.composerId !== piece.composerId || !isShown(other)) return false;
            const series = getSeries(data, other);
            return series.set === set && series.number !== null;
        }),
        (a, b) => getSeries(data, a).number! - getSeries(data, b).number!,
    );
};

export const getPiece = (data: LibraryData, id: string) => {
    const { albums, composers, pieces } = data.tables;
    const piece = pieces.get(id);
    if (!piece) return null;
    const composer = composers.get(piece.composerId);
    const [original, parent] = [piece.versionOf, piece.parentId].map((other) => {
        const row = pieces.get(other ?? '');
        return row ? toPiece(data, row) : null;
    });
    return {
        composer: composer ? toComposer(data, composer) : null,
        original,
        parent,
        piece: toPiece(data, piece),
        recordings: (recordings(data).get(id) ?? []).map(({ albumId, songs }) => ({
            album: toAlbum(data, getComplete(albums, albumId)),
            songs: songs.map((song) => ({
                ...toPerformance(data, song),
                song: toSong(data, song),
            })),
        })),
        related: getRelated(data, piece).map((row) => toPiece(data, row)),
    };
};

// Who to know a recording by: soloists, then ensembles and the conductor
const summarize = (data: LibraryData, { albumId, songs }: Recording): RecordingSummary => {
    const rows = songs.flatMap(({ id }) => data.tables.performances.get(id) ?? []);
    const performers = rows
        .flatMap(({ performers }) => performers)
        .filter(({ role }) => role !== 'chorusmaster' && role !== 'concertmaster');
    const soloists = new Set(
        performers.filter(({ role }) => SOLOISTS.includes(role)).map(({ name }) => name),
    );
    // An opera has too many
    const order = soloists.size > 2 ? [...LEADERS, ...SOLOISTS] : [...SOLOISTS, ...LEADERS];
    const getRank = ({ role }: { role: string }) =>
        order.includes(role) ? order.indexOf(role) : order.length;
    const names = new Set(
        performers.toSorted((a, b) => getRank(a) - getRank(b)).map(({ name }) => name),
    );
    const recorded = rows.flatMap(({ recordedFrom }) => recordedFrom ?? []).sort();
    return {
        albumId,
        performers: [...names].slice(0, MAX_NAMES),
        year: Number(recorded[0]?.slice(0, 4)) || data.tables.albums.get(albumId)?.year || null,
    };
};

// Null if they are no classical composer
export const getComposerWorks = (data: LibraryData, artistId: string) => {
    const { albums, composers, pieces } = data.tables;
    const composer = composers
        .values()
        .find((row) => artistsOf(data, row).some(({ id }) => id === artistId));
    if (!composer) return null;
    const works = [...pieces.values()].filter(
        ({ composerId, inLibrary, listed }) => composerId === composer.id && (inLibrary || listed),
    );
    const byPiece = works.flatMap(({ id }) => {
        const all = recordings(data).get(id);
        return all ? [[id, all.map((recording) => summarize(data, recording))] as const] : [];
    });
    const albumIds = new Set(byPiece.flatMap(([, all]) => all.map(({ albumId }) => albumId)));
    const isOwn = (artists: string[]) =>
        artists.length > 0 && artists.every((id) => composer.artists.includes(id));
    return {
        albums: [...albumIds].map((id) => toAlbum(data, getComplete(albums, id))),
        composer: toComposer(data, composer),
        hasOwnRecords:
            (!composer.died || parseInt(composer.died) >= FIRST_RECORDS) &&
            albums.values().some(({ artists }) => isOwn(artists.map(refId))),
        pieces: works.map((row) => toPiece(data, row)),
        recordings: Object.fromEntries(byPiece),
    };
};

// How much of its songs is the piece, as one song can play several
const getSeconds = (data: LibraryData, pieceId: string, { songs }: Recording) =>
    sum(
        songs.map(({ duration, id }) => {
            const played = uniqBy(getParts(data, id), 'piece');
            const own = played.filter(
                ({ piece }) =>
                    piece === pieceId || data.tables.pieces.get(piece)!.parentId === pieceId,
            );
            return (duration * own.length) / played.length;
        }),
    );

// All that the library has something of. A collection only counts if none of what is in it does.
export const getOwnedPieces = (data: LibraryData) => {
    const pieces = data.view('owned pieces', ['performances', 'pieces', 'songs'], () => {
        const { performances, pieces } = data.tables;
        const recorded = recordings(data);
        const children = childrenOf(data);
        return [...recorded].flatMap(([id, all]) => {
            if (children.get(id)?.some((child) => recorded.has(child.id))) return [];
            const timed = all.map((recording) => ({
                recording,
                seconds: getSeconds(data, id, recording),
            }));
            const { recording, seconds } = maxBy(timed, 'seconds')!;
            const performers = recording.songs
                .flatMap((song) => performances.get(song.id)?.performers ?? [])
                .map(({ plays, role }) => ({ plays, role }));
            return [
                {
                    ...toPiece(data, pieces.get(id)!),
                    performers: uniqBy(performers, ({ plays, role }) => [role, ...plays].join()),
                    seconds: Math.round(seconds),
                },
            ];
        });
    });
    return pieces.length ? { composers: composersOf(data, pieces), pieces } : null;
};

// What a song plays, for links to it
export const getSongPieces = (data: LibraryData, songId: string) => {
    const pieces = uniqBy(getParts(data, songId), ({ piece }) => piece).map(({ piece }) =>
        data.tables.pieces.get(piece)!,
    );
    return {
        composers: composersOf(data, pieces),
        pieces: pieces.map((row) => toPiece(data, row)),
    };
};

const toPlain = (text: string) =>
    text
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        // MusicBrainz has hyphens that don't break
        .replace(/[\u2010\u2011]/g, '-')
        .toLowerCase();

// Those with every word in the name, the composer or the catalogue number, in any order. What the library
// has the most recordings of comes first.
export const searchPieces = (data: LibraryData, query: string, count: number) => {
    const { composers, pieces } = data.tables;
    const searchable = data.view('searchable piece', ['composers', 'pieces'], () =>
        sorted(pieces.values().filter(({ inLibrary, listed }) => inLibrary || listed)).map(
            (row) => {
                const names = [row.name, row.nameEnglish, row.nickname, row.opus, row.catalogue];
                const composer = composers.get(row.composerId);
                // Their own spelling, and the one that is sorted by, which is in Latin letters
                const text = [...names, composer?.name, composer?.sortName]
                    .filter(Boolean)
                    .join(' ');
                return { row, text: ` ${toPlain(text)}` };
            },
        ),
    );
    // "op.9" is written like "op. 9"
    const words = toPlain(query)
        .replace(/\.(?=\d)/g, '. ')
        .split(/\s+/)
        .filter(Boolean);
    if (!words.length) return { composers: [], pieces: [] };
    // Numbers are whole, as 1 isn't 10
    const tests = words.map((word) => {
        const number = /^\d+$/.test(word) && new RegExp(`\\D${word}(?!\\d)`);
        return (text: string) =>
            number ? number.test(text) : text.includes(` ${word}`) || text.includes(`-${word}`);
    });
    const recorded = recordings(data);
    const found = searchable
        .filter(({ text }) => tests.every((test) => test(text)))
        .map(({ row }) => ({ count: recorded.get(row.id)?.length ?? 0, row }))
        .sort((a, b) => b.count - a.count || byId(a.row, b.row))
        .slice(0, count)
        .map(({ row }) => row);
    return {
        composers: composersOf(data, found),
        pieces: found.map((row) => toPiece(data, row)),
    };
};
