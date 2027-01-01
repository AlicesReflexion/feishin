import parentsByGenre from './genre-parents.json';

import { Genre } from '/@/shared/types/domain-types';

// The genres of Rate Your Music. The file has the parents of each one, and an empty name if it is one of
// the main genres. It is made from the hierarchy in https://github.com/azuline/music (Apache-2.0), without
// its groups for genres that have no parent, and with the hip hop of each region also under Hip Hop. The
// server adds all parents of a genre to an album, so what a genre has is what is tagged with its name.
const PARENTS = parentsByGenre as Record<string, string[] | undefined>;

// Main genres that say where music is from, not what it sounds like. They have pages but no tiles, and an
// album has a place in the tree without them.
const SCENES = 'Scenes & Movements';
const PLACES = new Set(['Regional Music', SCENES]);

export type GenreCounts = ReadonlyMap<string, number>;

const parentsOf = (genre: string) =>
    (Object.hasOwn(PARENTS, genre) ? PARENTS[genre] : undefined) ?? [];

const isMainGenre = (genre: string) => parentsOf(genre).includes('');

export const isScene = (genre: string) => parentsOf(genre).includes(SCENES);

// Not worth one for a single album. Those below a genre are listed on its page in any case.
export const hasTile = ({ albumCount, name }: Pick<Genre, 'albumCount' | 'name'>) =>
    isMainGenre(name) && !PLACES.has(name) && (albumCount ?? Infinity) > 1;

let children: Map<string, string[]> | undefined;

// Those directly below it. The main genres are below none.
export const getSubgenres = (genre = ''): string[] => {
    if (!children) {
        children = new Map();
        for (const [name, parents] of Object.entries(PARENTS)) {
            for (const parent of parents!) {
                const all = children.get(parent);
                if (all) all.push(name);
                else children.set(parent, [name]);
            }
        }
    }
    return children.get(genre) ?? [];
};

// All genres above it
export const getAncestors = (genre: string): Set<string> => {
    const ancestors = new Set<string>();
    const add = (name: string) => {
        for (const parent of parentsOf(name)) {
            if (!parent || ancestors.has(parent)) continue;
            ancestors.add(parent);
            add(parent);
        }
    };
    add(genre);
    return ancestors;
};

// From a main genre down to this one. Of several ways, the one through the genres with the most albums,
// and through scenes or regions only if there is no other.
export const getGenrePath = (genre: string, counts: GenreCounts): string[] => {
    const path = [genre];
    while (!isMainGenre(path[0])) {
        const size = (name: string) => (PLACES.has(name) ? -1 : (counts.get(name) ?? 0));
        const [parent] = [...parentsOf(path[0])].sort((a, b) => size(b) - size(a));
        // Not in the tree
        if (!parent) break;
        path.unshift(parent);
    }
    return path;
};

// Whether each genre is below the one before it, and the first one is a main genre
export const isGenrePath = (path: unknown): path is string[] =>
    Array.isArray(path) &&
    path.length > 0 &&
    path.every((genre, i) => parentsOf(genre).includes(i ? path[i - 1] : ''));
