import { queryOptions } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { controller } from '/@/renderer/api/controller';
import { queryKeys } from '/@/renderer/api/query-keys';
import { getOptimizedListCount } from '/@/renderer/api/utils-list-count';
import { queryClient, QueryHookArgs } from '/@/renderer/lib/react-query';
import { getServerById } from '/@/renderer/store';
import {
    AlbumDetailQuery,
    AlbumListQuery,
    AlbumListSort,
    ListCountQuery,
    ServerType,
    SortOrder,
} from '/@/shared/types/domain-types';

export const albumQueries = {
    detail: (args: QueryHookArgs<AlbumDetailQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getAlbumDetail({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albums.detail(args.serverId, args.query),
            ...args.options,
        });
    },
    info: (args: QueryHookArgs<AlbumDetailQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getAlbumInfo({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albums.info(args.serverId, args.query),
            ...args.options,
        });
    },
    list: (args: QueryHookArgs<AlbumListQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getAlbumList({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albums.list(
                args.serverId,
                args.query,
                args.query?.artistIds?.length === 1 ? args.query?.artistIds[0] : undefined,
            ),
            // The production default retries forever, hiding the grid's Retry button.
            ...(args.query.favorite && { retry: 1 }),
            ...args.options,
        });
    },
    listCount: (args: QueryHookArgs<ListCountQuery<AlbumListQuery>>) => {
        return queryOptions({
            gcTime: 1000 * 60 * 60,
            queryFn: async ({ client, signal }) => {
                const optimizedCount = await getOptimizedListCount<
                    ListCountQuery<AlbumListQuery>,
                    AlbumListQuery,
                    { totalRecordCount: null | number }
                >({
                    client,
                    listQueryFn: controller.getAlbumList,
                    listQueryKeyFn: (serverId, query) => queryKeys.albums.list(serverId, query),
                    query: args.query,
                    serverId: args.serverId,
                    signal,
                });

                if (optimizedCount !== null) {
                    return optimizedCount;
                }

                return api.controller.getAlbumListCount({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albums.count(
                args.serverId,
                args.query,
                args.query?.artistIds?.length === 1 ? args.query?.artistIds[0] : undefined,
            ),
            ...(args.query.favorite && { retry: 1 }),
            staleTime: 1000 * 60 * 60,
            ...args.options,
        });
    },
};

// Walnut Albums sorts: one dropdown, each with its natural order
export const ALBUM_SORTS = {
    artist: {
        label: 'filter.artist',
        sortBy: AlbumListSort.ALBUM_ARTIST,
        sortOrder: SortOrder.ASC,
    },
    mostPlayed: {
        label: 'filter.mostPlayed',
        sortBy: AlbumListSort.PLAY_COUNT,
        sortOrder: SortOrder.DESC,
    },
    random: {
        label: 'filter.random',
        sortBy: AlbumListSort.RANDOM,
        sortOrder: SortOrder.ASC,
    },
    recentlyAdded: {
        label: 'filter.recentlyAdded',
        sortBy: AlbumListSort.RECENTLY_ADDED,
        sortOrder: SortOrder.DESC,
    },
    recentlyPlayed: {
        label: 'filter.recentlyPlayed',
        sortBy: AlbumListSort.RECENTLY_PLAYED,
        sortOrder: SortOrder.DESC,
    },
    releaseYear: {
        label: 'filter.releaseYear',
        sortBy: AlbumListSort.RELEASE_DATE,
        sortOrder: SortOrder.DESC,
    },
    title: { label: 'filter.title', sortBy: AlbumListSort.NAME, sortOrder: SortOrder.ASC },
} as const;

export type AlbumSortKey = keyof typeof ALBUM_SORTS;

// Menu order, from the mockup
export const ALBUM_SORT_KEYS: AlbumSortKey[] = [
    'recentlyAdded',
    'title',
    'artist',
    'releaseYear',
    'recentlyPlayed',
    'mostPlayed',
    'random',
];

// Jellyfin has no recently played album sort
export const albumSortKeys = (serverType?: ServerType) =>
    serverType === ServerType.JELLYFIN
        ? ALBUM_SORT_KEYS.filter((key) => key !== 'recentlyPlayed')
        : ALBUM_SORT_KEYS;

export const ALBUM_PAGE_SIZE = 60;

const ALBUM_SORT_STORAGE_KEY = 'walnut-album-sort';

export const getAlbumSort = (serverType?: ServerType): AlbumSortKey => {
    try {
        const stored = localStorage.getItem(ALBUM_SORT_STORAGE_KEY) as AlbumSortKey;
        if (albumSortKeys(serverType).includes(stored)) return stored;
    } catch {
        // Storage unavailable, use the default
    }
    return 'recentlyAdded';
};

export const setAlbumSort = (sort: AlbumSortKey) => {
    try {
        localStorage.setItem(ALBUM_SORT_STORAGE_KEY, sort);
    } catch {
        // Not persisting is fine
    }
};

export const albumPageQuery = (
    sort: AlbumSortKey,
    page: number,
    filters: Partial<AlbumListQuery> = {},
): AlbumListQuery => ({
    ...filters,
    ...(sort === 'recentlyPlayed' && { isRecentlyPlayed: true }),
    limit: ALBUM_PAGE_SIZE,
    sortBy: ALBUM_SORTS[sort].sortBy,
    sortOrder: ALBUM_SORTS[sort].sortOrder,
    startIndex: page * ALBUM_PAGE_SIZE,
});

// Warms the first All Albums page for the persisted sort, so pointer-down on the sidebar link
// makes the list render from cache. The key matches the list route's first page.
export const prefetchAlbumList = (serverId: string) => {
    const sort = getAlbumSort(getServerById(serverId)?.type);
    if (sort === 'random') return;
    queryClient.prefetchQuery({
        ...albumQueries.list({
            query: albumPageQuery(sort, 0),
            serverId,
        }),
        retry: false,
    });
};
