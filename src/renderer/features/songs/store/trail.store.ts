import { del, get, set } from 'idb-keyval';
import debounce from 'lodash/debounce';
import { nanoid } from 'nanoid/non-secure';
import { persist, StorageValue } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

import { RelatedSongResponse, Song, SongLink } from '/@/shared/types/domain-types';

// Older songs are forgotten, but only a lot at once, as the page can't move anything while they go
const MAX_STEPS = 500;
const SPARE_STEPS = 100;

// Songs that follow each other. There is one trail for each view of the page of all tracks.
export interface Trail {
    // The song that plays, or did last
    at: number;
    id: string;
    // The furthest one it got to, so the ones after it are still unknown to the user
    reached: number;
    serverId: string;
    // Songs that the user took out
    skipped: string[];
    steps: TrailStep[];
    view: TrailView;
}

// The song in the queue has its ID, see `_trailStep`
export interface TrailStep {
    id: string;
    // How the song before leads to it
    link: SongLink;
    song: Song;
}

export type TrailView = 'discover' | 'favorites';

type StoredTrails = Pick<TrailState, 'trails'>;

interface TrailState {
    isLoaded: boolean;
    // A new one that replaces another once it plays, as the user may first have to confirm that
    pending?: Trail;
    trails: Record<string, Trail>;
}

let stored: StoredTrails['trails'] | undefined;

// A change of the song changes a trail more than once, and all of them are written each time
const save = debounce((name: string, value: StorageValue<StoredTrails>) => {
    if (value.state.trails === stored) return;
    stored = value.state.trails;
    void set(name, value);
}, 1000);
window.addEventListener('pagehide', () => save.flush());

export const useTrailStore = createWithEqualityFn<TrailState>()(
    persist((): TrailState => ({ isLoaded: false, trails: {} }), {
        name: 'song-trails',
        onRehydrateStorage: () => () => useTrailStore.setState({ isLoaded: true }),
        partialize: ({ trails }) => ({ trails }),
        storage: {
            getItem: async (name) => {
                const value = (await get<StorageValue<StoredTrails>>(name)) ?? null;
                stored = value?.state.trails;
                return value;
            },
            removeItem: del,
            setItem: save,
        },
        version: 1,
    }),
);

const keyOf = (serverId: string, view: TrailView) => `${serverId} ${view}`;

export const useTrail = (serverId: string, view: TrailView) =>
    useTrailStore((state) => state.trails[keyOf(serverId, view)] as Trail | undefined);

export const getTrail = (serverId: string, view: TrailView): Trail | undefined =>
    useTrailStore.getState().trails[keyOf(serverId, view)];

const putTrail = (trail: Trail) =>
    useTrailStore.setState(({ pending, trails }) => ({
        pending: pending?.id === trail.id ? undefined : pending,
        trails: { ...trails, [keyOf(trail.serverId, trail.view)]: trail },
    }));

const toStep = ({ link, song }: RelatedSongResponse): TrailStep => ({ id: nanoid(), link, song });

export const createTrail = (
    serverId: string,
    view: TrailView,
    first: RelatedSongResponse,
    isPending = false,
) => {
    const steps = [toStep(first)];
    const trail = { at: 0, id: nanoid(), reached: 0, serverId, skipped: [], steps, view };
    if (isPending) useTrailStore.setState({ pending: trail });
    else putTrail(trail);
    return trail;
};

export const findStep = (stepId: string | undefined) => {
    if (!stepId) return undefined;
    const { pending, trails } = useTrailStore.getState();
    for (const trail of [...Object.values(trails), ...(pending ? [pending] : [])]) {
        const index = trail.steps.findIndex(({ id }) => id === stepId);
        if (index !== -1) return { index, trail };
    }
    return undefined;
};

export const addStep = (trail: Trail, next: RelatedSongResponse) => {
    const steps = [...trail.steps, toStep(next)];
    const isLong = steps.length > MAX_STEPS + SPARE_STEPS;
    const forgotten = isLong ? Math.min(steps.length - MAX_STEPS, trail.at) : 0;
    putTrail({
        ...trail,
        at: trail.at - forgotten,
        reached: trail.reached - forgotten,
        steps: steps.slice(forgotten),
    });
};

export const updateFavorites = (serverId: string, isFavorite: (song: Song) => boolean) => {
    for (const trail of Object.values(useTrailStore.getState().trails)) {
        if (trail.serverId !== serverId) continue;
        const steps = trail.steps.map((step) => {
            const userFavorite = isFavorite(step.song);
            return userFavorite === step.song.userFavorite
                ? step
                : { ...step, song: { ...step.song, userFavorite } };
        });
        if (steps.some((step, i) => step !== trail.steps[i])) putTrail({ ...trail, steps });
    }
};

export const visitStep = (trail: Trail, index: number) => {
    if (trail.at === index && trail === getTrail(trail.serverId, trail.view)) return;
    putTrail({ ...trail, at: index, reached: Math.max(trail.reached, index) });
};

// One after the current song
export const removeStep = (trail: Trail, index: number) => {
    const steps = trail.steps.filter((_, i) => i !== index);
    // It doesn't follow from the one that is before it now
    if (steps[index]) steps[index] = { ...steps[index], link: 'none' };
    putTrail({
        ...trail,
        reached: trail.reached < index ? trail.reached : trail.reached - 1,
        skipped: [...trail.skipped, trail.steps[index].song.id],
        steps,
    });
};
