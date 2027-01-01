import {
    GenreCounts,
    getAncestors,
    getGenrePath,
    isGenrePath,
} from '/@/renderer/features/genres/utils/genre-tree';
import { Album } from '/@/shared/types/domain-types';

const MAX_OTHERS = 2;

// Paths to what else a record is, apart from the genre whose page it is on. An album also has all genres
// above its own, which say nothing new.
export const getOtherGenres = (
    { genres }: Pick<Album, 'genres'>,
    genre: string,
    counts: GenreCounts,
): string[][] => {
    const names = genres.map(({ name }) => name);
    const known = getAncestors(genre).add(genre);
    for (const name of names) for (const ancestor of getAncestors(name)) known.add(ancestor);
    return (
        names
            .filter((name) => !known.has(name) && !getAncestors(name).has(genre))
            .map((name) => getGenrePath(name, counts))
            // Not those that are in no place of the tree
            .filter(isGenrePath)
            .slice(0, MAX_OTHERS)
    );
};
