import type { Album } from '/@/shared/types/domain-types';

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

// Whole words only, so "Mono" isn't found in "Monolith"
const words = (text: string) =>
    ` ${text
        .normalize('NFC')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()} `;

// What sets this release apart from the first one: its name, and its year when it came later
export const editionOf = (album: Album) => {
    const { name, releaseYear } = album;
    const version = album.version?.trim();
    const isLater = !!releaseYear && releaseYear > Number(recordYear(album));
    return {
        // Some servers already add it to the title
        name: version && !words(name).includes(words(version)) ? version : null,
        // Not twice for a "2019 Remaster"
        year: isLater && !version?.includes(String(releaseYear)) ? releaseYear : null,
    };
};

// MusicBrainz tags self-released records with "[no label]". Servers may leave out the name.
export const labelsOf = (album: Album) =>
    album.recordLabels
        .map((label) => label?.trim())
        .filter((label) => label && label.toLowerCase() !== '[no label]');

export const newestFirst = (albums: Album[]) =>
    [...albums].sort((a, b) => releasedOn(b).localeCompare(releasedOn(a)));

export const groupRecords = (albums: Album[]) =>
    GROUPS.map((group) => ({
        group,
        records: albums.filter((album) => groupOf(album) === group),
    })).filter(({ records }) => records.length > 0);
