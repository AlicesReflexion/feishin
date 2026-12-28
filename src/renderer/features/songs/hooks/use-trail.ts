import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { shallow } from 'zustand/shallow';

import { api } from '/@/renderer/api';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { filterSongsByPlayerFilters } from '/@/renderer/features/player/utils';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import {
    createTrail,
    findStep,
    getTrail,
    Trail,
    TrailStep,
    TrailView,
    useTrailStore,
} from '/@/renderer/features/songs/store/trail.store';
import { pickFavorite, TrailPlayer } from '/@/renderer/features/songs/utils/trail-player';
import { isShuffleEnabled, usePlayerStoreBase, useSettingsStore } from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import { RelatedSongResponse, Song, SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

// The user can have a filter for what never plays
const MAX_TRIES = 20;

const isPlayable = (song: Song) =>
    filterSongsByPlayerFilters([song], useSettingsStore.getState().playback.filters).length > 0;

const fetchNext = async (
    queryClient: QueryClient,
    { serverId, skipped, steps, view }: Pick<Trail, 'serverId' | 'skipped' | 'steps' | 'view'>,
): Promise<null | RelatedSongResponse> => {
    const past = steps.map(({ song }) => song.id);
    if (view === 'favorites') {
        const { items } = await queryClient.fetchQuery({
            ...songsQueries.list({
                query: {
                    favorite: true,
                    sortBy: SongListSort.NAME,
                    sortOrder: SortOrder.ASC,
                    startIndex: 0,
                },
                serverId,
            }),
            networkMode: 'always',
        });
        const song = pickFavorite(items.filter(isPlayable), past, skipped);
        return song ? { link: 'none', song } : null;
    }

    const exclude = [...skipped, ...past.slice(0, -1)];
    for (let i = 0; i < MAX_TRIES; i++) {
        const next = await api.controller.getRelatedSong({
            apiClientProps: { serverId },
            query: { exclude, id: past.at(-1) },
        });
        if (!next || isPlayable(next.song)) return next;
        exclude.unshift(next.song.id);
    }
    return null;
};

const toQueue = ({ id, song }: TrailStep) => ({ ...song, _trailStep: id });

const look = () => {
    const state = usePlayerStoreBase.getState();
    const { items } = state.getQueue();
    const length = isShuffleEnabled(state) ? state.queue.shuffled.length : items.length;
    const current = state.getCurrentSong();
    return {
        current: current?._uniqueId,
        currentStep: current?._trailStep,
        remaining: length - state.player.index - 1,
        steps: items.flatMap(({ _trailStep }) => _trailStep ?? []),
    };
};

// Whether a trail goes on after the last song of the queue
export const isTrailQueued = () => !!findStep(look().steps.at(-1));

export const TrailHook = () => {
    const player = usePlayer();
    const queryClient = useQueryClient();

    useEffect(() => {
        const trailPlayer = new TrailPlayer({
            append: (step) => player.addToQueueByData([toQueue(step)], Play.LAST),
            fetchNext: (trail) => fetchNext(queryClient, trail),
            isPlayable,
            look,
            onError: (error) =>
                logger.error('Failed to find the next song of a trail', { error: String(error) }),
        });
        const update = () => trailPlayer.update();
        update();
        const unsubscribe = [
            usePlayerStoreBase.subscribe(
                ({ player: { index, shuffle }, queue }) => [index, shuffle, queue],
                update,
                { equalityFn: shallow },
            ),
            useTrailStore.persist.onFinishHydration(update),
        ];
        return () => {
            trailPlayer.stop();
            unsubscribe.forEach((stop) => stop());
        };
    }, [player, queryClient]);

    return null;
};

export const useTrailActions = (serverId: string, view: TrailView) => {
    const player = usePlayer();
    const queryClient = useQueryClient();

    return useMemo(() => {
        const play = (step: TrailStep) => {
            const queued = player.getQueue().findLast(({ _trailStep }) => _trailStep === step.id);
            if (queued) player.mediaPlay(queued._uniqueId);
            else player.addToQueueByData([toQueue(step)], Play.NOW);
        };
        return {
            play,
            // Somewhere else, with nothing before it. If the old trail plays, the new one does now.
            start: async () => {
                const old = getTrail(serverId, view);
                const recent = old?.steps.slice(-MAX_TRIES).map(({ song }) => song.id) ?? [];
                const first = await fetchNext(queryClient, {
                    serverId,
                    skipped: recent,
                    steps: [],
                    view,
                });
                if (!first) return;
                const isOver = findStep(look().currentStep)?.trail.id !== old?.id;
                const trail = createTrail(serverId, view, first);
                if (old && !isOver) play(trail.steps[0]);
            },
        };
    }, [player, queryClient, serverId, view]);
};
