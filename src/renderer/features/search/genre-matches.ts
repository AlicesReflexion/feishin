import { Genre } from '/@/shared/types/domain-types';

const GENRE_LIMIT = 5;

// "post punk" finds Post-Punk, and "musique concrete" finds Musique concrète
export const simplify = (text: string) =>
    text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[\s-]+/g, ' ')
        .trim()
        .toLowerCase();

// Like `nameRank`, but a genre that is typed in full comes before everything else. There can be dozens of
// artists and albums that begin with "Jazz".
export const genreRank = (genre: Genre, term: string) => {
    const name = simplify(genre.name);
    const wanted = simplify(term);
    if (!wanted) return 2;
    if (name === wanted) return -1;
    if (name.startsWith(wanted)) return 0;
    return name.includes(wanted) ? 1 : 2;
};

// Those with the most albums first, among the ones that match as well
export const genreMatches = (genres: Genre[], term: string) =>
    genres
        .map((genre) => ({ genre, rank: genreRank(genre, term) }))
        .filter(({ rank }) => rank < 2)
        .sort((a, b) => a.rank - b.rank || (b.genre.albumCount ?? 0) - (a.genre.albumCount ?? 0))
        .slice(0, GENRE_LIMIT)
        .map(({ genre }) => genre);
