import { Album, AlbumArtist, ServerType, Song } from '/@/shared/types/domain-types';

export const ARTIST_LIMIT = 8;

// Prefixes, then substrings, then matches on other metadata.
export const nameRank = (item: Album | AlbumArtist | Song, term: string) => {
    const name = item.name.toLowerCase();
    if (name.startsWith(term)) return 0;
    const alias =
        item._serverType === ServerType.SUBSONIC ? item.sortName?.toLowerCase() : undefined;
    if (alias?.startsWith(term)) return 0;
    return name.includes(term) || alias?.includes(term) ? 1 : 2;
};

// search3 may omit artists that only match by sortName. Keep the scan bounded
// in memory even when a single letter matches most of the library.
export const artistMatches = (remote: AlbumArtist[], library: AlbumArtist[], term: string) => {
    const hits = new Map(remote.map((artist) => [artist.id, artist]));
    if (hits.size === ARTIST_LIMIT && remote.every((a) => nameRank(a, term) === 0)) {
        return [...hits.values()];
    }

    let prefixes = 0;
    let partial = 0;
    for (const artist of library) {
        const alias = artist.sortName?.toLowerCase();
        if (!alias?.includes(term)) continue;
        const existing = hits.get(artist.id);
        if (!existing) {
            if (alias.startsWith(term)) prefixes++;
            else if (partial < ARTIST_LIMIT) partial++;
            else continue;
        }
        hits.set(artist.id, existing ? { ...existing, sortName: artist.sortName } : artist);
        if (prefixes === ARTIST_LIMIT) break;
    }
    return [...hits.values()]
        .sort((a, b) => nameRank(a, term) - nameRank(b, term))
        .slice(0, ARTIST_LIMIT);
};
