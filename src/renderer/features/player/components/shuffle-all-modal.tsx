import { closeAllModals, openContextModal } from '@mantine/modals';
import { queryOptions, useQuery } from '@tanstack/react-query';
import merge from 'lodash/merge';
import { Suspense, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { createWithEqualityFn } from 'zustand/traditional';

import i18n from '/@/i18n/i18n';
import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { useGenreList } from '/@/renderer/features/genres/api/genres-api';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { PlayButtonGroup } from '/@/renderer/features/shared/components/play-button-group';
import { useCurrentServer } from '/@/renderer/store';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { Divider } from '/@/shared/components/divider/divider';
import { Group } from '/@/shared/components/group/group';
import { NumberInput } from '/@/shared/components/number-input/number-input';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Select } from '/@/shared/components/select/select';
import { Stack } from '/@/shared/components/stack/stack';
import { toast } from '/@/shared/components/toast/toast';
import {
    AlbumListQuery,
    AlbumListSort,
    LibraryItem,
    RandomSongListQuery,
    SortOrder,
} from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

interface ShuffleAllSlice extends RandomSongListQuery {
    actions: {
        setStore: (data: Partial<ShuffleAllSlice>) => void;
    };
    enableMaxYear: boolean;
    enableMinYear: boolean;
    playbackKind: 'albums' | 'songs';
}

const useShuffleAllStore = createWithEqualityFn<ShuffleAllSlice>()(
    persist(
        immer((set, get) => ({
            actions: {
                setStore: (data) => {
                    set({ ...get(), ...data });
                },
            },
            enableMaxYear: false,
            enableMinYear: false,
            genre: undefined,
            limit: 100,
            maxYear: 2020,
            minYear: 2000,
            musicFolder: '',
            playbackKind: 'songs',
        })),
        {
            merge: (persistedState, currentState) => merge(currentState, persistedState),
            migrate: (persisted, version: number) => {
                if (!persisted) {
                    return persisted;
                }

                // v3: genre changed from a server-specific string to { id, name }
                if (version < 3 && typeof (persisted as ShuffleAllSlice).genre === 'string') {
                    (persisted as ShuffleAllSlice).genre = undefined;
                }

                return persisted;
            },
            name: 'store_shuffle_all',
            version: 3,
        },
    ),
);

export const useShuffleAllStoreActions = () => useShuffleAllStore((state) => state.actions);

export const ShuffleAllContextModal = () => {
    const server = useCurrentServer();
    const { addToQueueByData, addToQueueByFetch } = usePlayer();
    const { t } = useTranslation();
    const {
        enableMaxYear,
        enableMinYear,
        genre,
        limit,
        maxYear,
        minYear,
        musicFolderId,
        playbackKind,
    } = useShuffleAllStore();
    const { setStore } = useShuffleAllStoreActions();

    const clampedLimit = Math.min(500, Math.max(1, limit || 100));

    const { isFetching: isFetchingSongs, refetch: refetchSongs } = useQuery({
        ...randomFetchQuery({
            query: {
                genre,
                limit: limit || 100,
                maxYear: enableMaxYear ? maxYear || undefined : undefined,
                minYear: enableMinYear ? minYear || undefined : undefined,
                musicFolderId: musicFolderId || undefined,
            },
            serverId: server.id,
        }),
        enabled: false,
        gcTime: 0,
        staleTime: 0,
    });

    const { isFetching: isFetchingAlbums, refetch: refetchAlbums } = useQuery({
        ...shuffleAlbumListQuery({
            query: {
                genreIds: genre ? [genre.id] : undefined,
                limit: clampedLimit,
                minYear: enableMinYear ? minYear || undefined : undefined,
                musicFolderId: musicFolderId || undefined,
                sortBy: AlbumListSort.RANDOM,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            },
            serverId: server.id,
        }),
        enabled: false,
        gcTime: 0,
        staleTime: 0,
    });

    const fetchTypeRef = useRef<Play>(null);

    // It failed, or was closed. Going on without songs would leave an empty queue.
    const showError = (error: Error | null) => {
        if (error) toast.error({ message: error.message, title: t('error.genericError') });
    };

    const handlePlay = async (playType: Play) => {
        const clickedAt = performance.now();
        fetchTypeRef.current = playType;

        if (playbackKind === 'albums') {
            const { data, error } = await refetchAlbums();
            if (error || !data) return showError(error);

            closeAllModals();

            addToQueueByFetch(
                server.id,
                data.items.map((a) => a.id),
                LibraryItem.ALBUM,
                playType,
                { clickedAt },
            );
        } else {
            const { data, error } = await refetchSongs();
            if (error || !data) return showError(error);

            closeAllModals();

            addToQueueByData(data.items, playType, undefined, undefined, undefined, clickedAt);
        }
    };

    return (
        <Stack gap="md">
            <SegmentedControl
                data={[
                    {
                        label: t('form.shuffleAll.input_kind_songs'),
                        value: 'songs',
                    },
                    {
                        label: t('form.shuffleAll.input_kind_albums'),
                        value: 'albums',
                    },
                ]}
                onChange={(value) =>
                    setStore({
                        playbackKind: value as 'albums' | 'songs',
                    })
                }
                size="sm"
                value={playbackKind}
                w="100%"
            />
            <NumberInput
                label={
                    playbackKind === 'albums'
                        ? t('form.shuffleAll.input_limit_albums')
                        : t('form.shuffleAll.input_limit_songs')
                }
                max={500}
                min={1}
                onChange={(e) => setStore({ limit: e ? Number(e) : 500 })}
                required
                value={limit}
            />
            <Group grow>
                <NumberInput
                    label={t('form.shuffleAll.input_minYear')}
                    max={2050}
                    min={1850}
                    onChange={(e) => setStore({ minYear: e ? Number(e) : 0 })}
                    rightSection={
                        <Checkbox
                            checked={enableMinYear}
                            onChange={(e) => setStore({ enableMinYear: e.currentTarget.checked })}
                            style={{ marginRight: '0.5rem' }}
                        />
                    }
                    value={minYear}
                />
                <NumberInput
                    disabled={playbackKind === 'albums'}
                    label={t('form.shuffleAll.input_maxYear')}
                    max={2050}
                    min={1850}
                    onChange={(e) => setStore({ maxYear: e ? Number(e) : 0 })}
                    rightSection={
                        <Checkbox
                            checked={enableMaxYear}
                            disabled={playbackKind === 'albums'}
                            onChange={(e) => setStore({ enableMaxYear: e.currentTarget.checked })}
                            style={{ marginRight: '0.5rem' }}
                        />
                    }
                    value={maxYear}
                />
            </Group>
            <Suspense fallback={<Select data={[]} />}>
                <GenreSelect />
            </Suspense>
            <Divider />
            <PlayButtonGroup loading={isFetchingSongs || isFetchingAlbums} onPlay={handlePlay} />
        </Stack>
    );
};

const randomFetchQuery = (args: { query: RandomSongListQuery; serverId: string }) => {
    return queryOptions({
        queryFn: async ({ signal }) => {
            return api.controller.getRandomSongList({
                apiClientProps: { serverId: args.serverId, signal },
                query: args.query,
            });
        },
        queryKey: queryKeys.player.fetch(),
    });
};

const shuffleAlbumListQuery = (args: { query: AlbumListQuery; serverId: string }) => {
    return queryOptions({
        ...albumQueries.list({
            query: args.query,
            serverId: args.serverId,
        }),
        queryKey: queryKeys.player.fetch({ type: 'shuffleAlbums' }),
    });
};

export const openShuffleAllModal = async () => {
    openContextModal({
        innerProps: {},
        modal: 'shuffleAll',
        size: 'sm',
        title: i18n.t('player.playRandom') as string,
    });
};

const GenreSelect = () => {
    const { t } = useTranslation();
    const { genre } = useShuffleAllStore();
    const { data: genres } = useGenreList();
    const { setStore } = useShuffleAllStoreActions();

    const genreData = useMemo(
        () => genres?.items.map((genre) => ({ label: genre.name, value: genre.id })) ?? [],
        [genres],
    );

    return (
        <Select
            clearable
            data={genreData}
            label={t('form.shuffleAll.input_genre')}
            onChange={(id) => {
                const selected = genres?.items.find((g) => g.id === id);
                setStore({
                    genre: selected ? { id: selected.id, name: selected.name } : undefined,
                });
            }}
            searchable
            value={genre?.id ?? null}
        />
    );
};
