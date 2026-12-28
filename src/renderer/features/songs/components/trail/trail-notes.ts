import { TrailStep } from '/@/renderer/features/songs/store/trail.store';
import { Song, SongLink } from '/@/shared/types/domain-types';

// How many wordings there are of each, see page.trackTrail.notes
const WORDINGS: Record<SongLink, number> = {
    acapella: 3,
    basedOn: 6,
    basisOf: 6,
    coveredBy: 6,
    coverOf: 6,
    full: 3,
    instrumental: 3,
    interpolatedBy: 6,
    interpolates: 6,
    live: 3,
    mashedUpBy: 6,
    mashesUp: 6,
    none: 6,
    remixedBy: 6,
    remixOf: 6,
    sameAlbum: 6,
    sameArtist: 6,
    sampledBy: 6,
    samples: 6,
    studio: 3,
};
// Some only fit if the next song is older or newer. The years of a library can say otherwise, as a
// reissue often has its own.
const NEEDS_YEAR = new Set(['coveredBy.6', 'remixedBy.4', 'sameArtist.4', 'sameArtist.6']);
const NEEDS_OLDER = new Set(['basedOn.5', 'coverOf.3', 'interpolates.4', 'remixOf.4', 'samples.4']);
const NEEDS_NEWER = new Set([
    'basisOf.5',
    'coveredBy.3',
    'interpolatedBy.4',
    'sampledBy.4',
    'sampledBy.6',
]);

export interface TrailNote {
    key: string;
    values: { artist: string; count: number; year?: number };
}

export const getSongYear = (song: Song) => song.originalYear ?? song.releaseYear ?? undefined;

// Of the artist both have, if the next song stays with them
const getArtist = (before: Song, song: Song) => {
    const ids = new Set(before.artists.map(({ id }) => id));
    const shared = song.artists.find(({ id }) => ids.has(id));
    return (shared ?? song.artists[0])?.name || song.artistName || song.albumArtistName;
};

const hash = (text: string) =>
    [...text].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) >>> 0, 7);

// What the pen says about how a song leads to the next one: by the step it leads to, so that a note
// stays the same. Never the same words twice in a row for one kind of link.
export const getTrailNotes = (steps: TrailStep[]) => {
    const notes = new Map<string, TrailNote>();
    const last = new Map<SongLink, string>();
    for (let i = 1; i < steps.length; i++) {
        const { id, link, song } = steps[i];
        const before = steps[i - 1].song;
        const [from, to] = [getSongYear(before), getSongYear(song)];
        const keys = Array.from({ length: WORDINGS[link] }, (_, n) => `${link}.${n + 1}`).filter(
            (key) =>
                key !== last.get(link) &&
                (!NEEDS_YEAR.has(key) || to) &&
                (!NEEDS_OLDER.has(key) || (to && (!from || to <= from))) &&
                (!NEEDS_NEWER.has(key) || (from && to && to > from)),
        );
        const key = keys[hash(id) % keys.length];
        last.set(link, key);
        notes.set(id, {
            key: `page.trackTrail.notes.${key}`,
            values: {
                artist: getArtist(before, song),
                count: Math.max(0, (to ?? 0) - (from ?? 0)),
                year: to,
            },
        });
    }
    return notes;
};
