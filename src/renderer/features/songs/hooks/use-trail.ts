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
// A new trail doesn't start with one of the last songs of the old one
const RECENT = 20;

const filterPlayable = (songs: Song[]) =>
    filterSongsByPlayerFilters(songs, useSettingsStore.getState().playback.filters);
const isPlayable = (song: Song) => filterPlayable([song]).length > 0;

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
        const song = pickFavorite(filterPlayable(items), past, skipped);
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
export const isTrailQueued = () => {
    const last = look().steps.at(-1);
    return !!last && (!useTrailStore.getState().isLoaded || !!findStep(last));
};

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
            // In a shuffled queue, others would follow it than those on the line
            if (queued && !isShuffleEnabled(usePlayerStoreBase.getState())) {
                player.mediaPlay(queued._uniqueId);
            } else if (isPlayable(step.song)) {
                player.addToQueueByData([toQueue(step)], Play.NOW);
            }
        };
        return {
            play,
            // Somewhere else, with nothing before it. If the old trail plays, the new one does now.
            // Returns whether there is a song to start from.
            start: async () => {
                const recent = getTrail(serverId, view)?.steps.slice(-RECENT) ?? [];
                const isShuffle = view === 'favorites';
                const first = await fetchNext(queryClient, {
                    serverId,
                    skipped: isShuffle ? [] : recent.map(({ song }) => song.id),
                    steps: isShuffle ? recent : [],
                    view,
                });
                if (!first) return false;
                const current = findStep(look().currentStep)?.trail;
                const isPlaying = !!current && current === getTrail(serverId, view);
                const trail = createTrail(serverId, view, first, isPlaying);
                if (isPlaying) play(trail.steps[0]);
                return true;
            },
        };
    }, [player, queryClient, serverId, view]);
};
