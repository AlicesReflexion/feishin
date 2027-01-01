import type {
    AlbumProgramme,
    Composer,
    Performer,
    Piece,
    PiecePart,
    ProgrammeSection,
} from '/@/shared/types/classical-types';
import type { Song } from '/@/shared/types/domain-types';

import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';

// How the songs of an album are printed: as pieces with their movements below them, or as a line each

// The roles that have a name of their own
export type CastLabel = Exclude<Performer['role'], 'instrument'>;

export interface CastMember {
    artistId: null | string;
    // What they play, or their role if that isn't known
    labels: string[];
    name: string;
    role: Performer['role'];
}
export interface ProgrammeBlock {
    // Who plays, without those that are at the front of the programme
    cast: CastMember[];
    // Only where it is another one than before
    composer: Composer | null;
    key: string;
    // Null for songs that aren't classical
    piece: null | Piece;
    rows: ProgrammeRow[];
    // As the rows are whole pieces, they have a page of their own
    type: 'collection' | 'movements' | 'piece' | 'songs';
}
export interface ProgrammeRow {
    // The part it is in, if that is a new one
    heading: null | string;
    // Whether a new disc starts here
    isNewDisc: boolean;
    numeral: null | string;
    // Of a row that is a piece
    piece: null | Piece;
    song: Song;
    title: string;
}

const NUMERAL = /^((?:[IVXLC]+|\d+)[a-z]?|[a-z])\.\s+(?=\S)/;
const ONLY_NUMERAL = /^(?:[IVXLC]+|\d+)\.?$/;
// A row of these would tell nothing
const OPEN = /^[\s–-]*$/;

const getFullTitle = (piece: Piece) => {
    const { quoted, title } = getPieceTitle(piece);
    return quoted ? `${title} "${quoted}"` : title;
};

const unique = <T>(items: T[]) => [...new Set(items)];

const PARTS = /(?:^(?:1st|2nd|first|second) | [IVX]+$| \(.*\)$)/g;

const isSameText = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase();

export const getCast = (performers: Performer[]): CastMember[] => {
    const cast = new Map<string, CastMember>();
    for (const { artistId, name, plays, role } of performers) {
        const key = artistId ?? name;
        const member = cast.get(key) ?? { artistId, labels: [], name, role };
        // Who plays first and who second violin isn't what matters here
        const labels = plays.map((label) => label.replace(PARTS, ''));
        if (!labels.length) labels.push(role === 'instrument' ? 'performer' : role);
        for (const label of labels) {
            if (!member.labels.some(isSameText(label))) member.labels.push(label);
        }
        cast.set(key, member);
    }
    return [...cast.values()];
};

// Those who play in more than half of the songs. Everyone else is named where they play.
const getFront = (songs: Performer[][]) => {
    const counts = new Map<string, number>();
    for (const performers of songs) {
        for (const key of unique(performers.map(({ artistId, name }) => artistId ?? name))) {
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
    }
    return new Set([...counts].filter(([, count]) => count > songs.length / 2).map(([key]) => key));
};

// "Symphonie Nr. 4: I. Bedächtig" and "a. Dies irae"
const splitNumeral = (title: string) => {
    const text = title.replace(/^.+:\s+(?=[IVXLC]+\.\s)/, '');
    const [match, numeral] = NUMERAL.exec(text) ?? ['', null];
    return { numeral, title: text.slice(match.length) };
};

const toMovement = (song: Song, parts: PiecePart[], before: PiecePart[]) => {
    const named = parts.filter(({ title }) => title && !OPEN.test(title));
    const isSame = parts.some(({ movementId }) =>
        before.some((part) => movementId && part.movementId === movementId),
    );
    // The title of the movement would be there twice. That of the song has what sets them apart.
    const all =
        !named.length || isSame
            ? [splitNumeral(song.name.split(/:\s+/).at(-1) ?? song.name)]
            : named.map(({ numeral, title }) =>
                  numeral ? { numeral, title: title! } : splitNumeral(title!),
              );
    const title = unique(all.map((movement) => movement.title)).join(' / ');
    const numerals = unique(all.flatMap(({ numeral }) => numeral ?? []));
    // Some are only called "II."
    return { numeral: ONLY_NUMERAL.test(title) ? null : numerals.join(', ') || null, title };
};

const toRows = ({ pieceId, songs }: ProgrammeSection, byId: Map<string, Song>): ProgrammeRow[] => {
    let before: PiecePart[] = [];
    let within = '';
    return songs.flatMap(({ id, parts }) => {
        const song = byId.get(id);
        if (!song) return [];
        const own = parts.filter((part) => part.pieceId === pieceId);
        const movement = toMovement(song, own, before);
        before = own;
        const part = own[0]?.within.join(', ') ?? '';
        const heading = part && part !== within ? part : null;
        within = part;
        return [{ heading, isNewDisc: false, ...movement, piece: null, song }];
    });
};

const ORDER: Performer['role'][] = [
    'ensemble',
    'voice',
    'instrument',
    'performer',
    'concertmaster',
    'conductor',
    'orchestra',
    'choir',
    'chorusmaster',
];

// Those who do the same are on one line
export const groupCast = (cast: CastMember[]) => {
    const groups = new Map<string, { labels: string[]; members: CastMember[] }>();
    const sorted = [...cast].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role));
    for (const member of sorted) {
        const key = member.labels.join();
        const group = groups.get(key);
        if (group) group.members.push(member);
        else groups.set(key, { labels: member.labels, members: [member] });
    }
    return [...groups.values()];
};

const getYears = (dates: (null | string)[]) =>
    unique(dates.flatMap((date) => (date ? Number(date.slice(0, 4)) : []))).sort((a, b) => a - b);

export interface Programme {
    blocks: ProgrammeBlock[];
    // Those who play in most of it
    cast: CastMember[];
    // Whether the composer is the one who plays it
    isOwnMusic: boolean;
    pieceCount: number;
    // The years
    recorded: number[];
}

// Null if most of it isn't classical. One nocturne doesn't turn an album into a programme.
export const getProgramme = (
    { composers, pieces, sections }: AlbumProgramme,
    songs: Song[],
): null | Programme => {
    const classical = sections.filter(({ pieceId }) => pieceId);
    const count = classical.reduce((sum, section) => sum + section.songs.length, 0);
    if (count < songs.length / 2) return null;

    const byId = new Map(songs.map((song) => [song.id, song]));
    const pieceById = new Map(pieces.map((piece) => [piece.id, piece]));
    const composerById = new Map(composers.map((composer) => [composer.id, composer]));
    const played = classical.flatMap((section) =>
        section.songs.map(({ performers }) => performers),
    );
    const front = getFront(played);
    const isFront = ({ artistId, name }: { artistId: null | string; name: string }) =>
        front.has(artistId ?? name);

    const blocks: ProgrammeBlock[] = [];
    for (const section of sections) {
        const piece = pieceById.get(section.pieceId ?? '') ?? null;
        const isWhole =
            section.songs.length === 1 &&
            section.songs[0].parts.every(({ movementId }) => !movementId);
        const rows = piece
            ? toRows(section, byId)
            : section.songs.flatMap(({ id }) => {
                  const song = byId.get(id);
                  return song
                      ? {
                            heading: null,
                            isNewDisc: false,
                            numeral: null,
                            piece: null,
                            song,
                            title: song.name,
                        }
                      : [];
              });
        if (!rows.length) continue;
        if (piece && isWhole) {
            rows[0] = { ...rows[0], numeral: null, piece, title: getFullTitle(piece) };
        }
        blocks.push({
            cast: getCast(section.songs.flatMap(({ performers }) => performers)).filter(
                (member) => !isFront(member),
            ),
            composer: composerById.get(piece?.composerId ?? '') ?? null,
            key: rows[0].song.id,
            piece,
            rows,
            type: piece ? (isWhole ? 'piece' : 'movements') : 'songs',
        });
    }

    // Pieces of one collection that follow each other belong under its name
    const grouped: ProgrammeBlock[] = [];
    for (const block of blocks) {
        const parent = block.type === 'piece' && pieceById.get(block.piece?.parentId ?? '');
        const last = grouped.at(-1);
        const isSamePlayers = last && sameCast(last.cast, block.cast);
        if (
            parent &&
            last &&
            isSamePlayers &&
            last.type === 'piece' &&
            last.piece?.parentId === parent.id
        ) {
            grouped[grouped.length - 1] = {
                ...last,
                piece: parent,
                rows: [...last.rows, ...block.rows],
                type: 'collection',
            };
        } else if (
            parent &&
            last?.type === 'collection' &&
            isSamePlayers &&
            last.piece?.id === parent.id
        ) {
            last.rows.push(...block.rows);
        } else grouped.push(block);
    }

    let composer: Composer | null = null;
    let disc: null | number = null;
    const isMultiDisc = new Set(songs.map(({ discNumber }) => discNumber)).size > 1;
    for (const block of grouped) {
        for (const row of block.rows) {
            row.isNewDisc = isMultiDisc && row.song.discNumber !== disc;
            disc = row.song.discNumber;
        }
        const own = block.composer;
        if (own && own.id === composer?.id) block.composer = null;
        composer = own;
        if (block.type !== 'collection') continue;
        block.rows = block.rows.map((row, i) => ({
            ...row,
            numeral: String(row.piece?.position ?? i + 1),
            title: row.title.replace(/^N[or]\. ?\d+\.\s+/, ''),
        }));
    }
    const cast = getCast(played.flat()).filter(isFront);
    return {
        blocks: grouped,
        cast,
        isOwnMusic:
            composers.length === 1 &&
            cast.some(({ artistId }) => artistId && artistId === composers[0].artist?.id),
        pieceCount: new Set(classical.map(({ pieceId }) => pieceId)).size,
        recorded: getYears(
            classical.flatMap((section) =>
                section.songs.flatMap(({ recordedFrom, recordedTo }) => [recordedFrom, recordedTo]),
            ),
        ),
    };
};

const sameCast = (a: CastMember[], b: CastMember[]) =>
    a.length === b.length && a.every(({ name }, i) => name === b[i].name);
