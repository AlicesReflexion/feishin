import sceneNames from './genre-scenes.json';

import { GenreCounts } from '/@/renderer/features/genres/utils/genre-tree';
import { isVariousArtists } from '/@/renderer/features/shared/utils';
import { Album, RelatedArtist } from '/@/shared/types/domain-types';

// What goes between "the" and "scene" in a sentence. Only genres for which that sounds natural, which
// leaves out movements like Romanticism.
const SCENE_NAMES = new Map(Object.entries(sceneNames));

export const getSceneName = (genre: string) => SCENE_NAMES.get(genre);

// The scene that most of these albums are part of, and of several the smallest one, which says the most.
// Only one that has other albums too, as far as the counts are known.
export const findScene = (
    albums: Pick<Album, 'genres'>[],
    counts: GenreCounts | undefined,
): string | undefined => {
    const own = new Map<string, number>();
    for (const { genres } of albums) {
        for (const name of new Set(genres.map((genre) => genre.name))) {
            if (SCENE_NAMES.has(name)) own.set(name, (own.get(name) ?? 0) + 1);
        }
    }
    const size = (scene: string) => (counts ? (counts.get(scene) ?? 0) : Infinity);
    return [...own.keys()]
        .filter((scene) => size(scene) > own.get(scene)!)
        .sort((a, b) => own.get(b)! - own.get(a)! || size(a) - size(b) || a.localeCompare(b))[0];
};

// Of all names together, so that they stay on one line
const MAX_LENGTH = 32;

// Others from these albums, one for each pick from 0 to 1 that there is space for. The same picks give the same
// ones, whatever order the albums are in.
export const pickArtists = (
    albums: Pick<Album, 'albumArtists'>[],
    artists: Pick<RelatedArtist, 'id'>[],
    picks: number[],
) => {
    const byId = new Map(
        albums.flatMap(({ albumArtists }) => albumArtists.map((artist) => [artist.id, artist])),
    );
    for (const { id } of artists) byId.delete(id);
    const others = [...byId.values()]
        .filter(({ id, name }) => id && name && !isVariousArtists(name))
        .sort((a, b) => a.id.localeCompare(b.id));

    const picked: typeof others = [];
    let length = 0;
    for (const pick of picks) {
        const [artist] = others.splice(Math.floor(pick * others.length), 1);
        if (!artist) break;
        length += artist.name.length;
        if (picked.length && length > MAX_LENGTH) break;
        picked.push(artist);
    }
    return picked;
};
