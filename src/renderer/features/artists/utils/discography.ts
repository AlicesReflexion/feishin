import type { Album } from '/@/shared/types/domain-types';

import partition from 'lodash/partition';

const GROUPS = ['albums', 'singles', 'live', 'compilations', 'demos'] as const;

export type RecordGroup = (typeof GROUPS)[number];

const hasType = (album: Album, ...types: string[]) =>
    album.releaseTypes.some((type) => types.includes(type.trim().toLowerCase()));

export const isEp = (album: Album) => hasType(album, 'ep');

// Secondary types win: a live EP is a live record. Untagged records count as albums.
const groupOf = (album: Album): RecordGroup => {
    if (hasType(album, 'live', 'broadcast')) return 'live';
    if (hasType(album, 'demo', 'remix', 'dj-mix')) return 'demos';
    if (hasType(album, 'compilation')) return 'compilations';
    if (hasType(album, 'single')) return 'singles';
    return 'albums';
};

// The first release, so a remaster keeps its place. Partial dates ("2017") compare as text.
const releasedOn = (album: Album) =>
    album.originalDate ||
    String(album.originalYear || '') ||
    album.releaseDate ||
    String(album.releaseYear || '');

export const recordYear = (album: Album) => releasedOn(album).slice(0, 4);

export const newestFirst = (albums: Album[]) =>
    [...albums].sort((a, b) => releasedOn(b).localeCompare(releasedOn(a)));

// From newest first. Records without a date stay at the end.
export const oldestFirst = (albums: Album[]) => {
    const [dated, undated] = partition(albums, recordYear);
    return [...dated.toReversed(), ...undated];
};

export const groupRecords = (albums: Album[]) =>
    GROUPS.map((group) => ({
        group,
        records: albums.filter((album) => groupOf(album) === group),
    })).filter(({ records }) => records.length > 0);

// Forgiving enough to type without accents or typographic quotes
const plain = (text: string) =>
    text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase();

export const matchesRecord = (album: Album, search: string) =>
    plain(album.name).includes(plain(search.trim()));
