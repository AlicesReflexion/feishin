import { queryOptions } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { controller } from '/@/renderer/api/controller';
import { queryKeys } from '/@/renderer/api/query-keys';
import { getOptimizedListCount } from '/@/renderer/api/utils-list-count';
import { getPersistedListFilters } from '/@/renderer/features/shared/hooks/use-list-filter-persistence';
import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import { queryClient, QueryHookArgs } from '/@/renderer/lib/react-query';
import { ItemListSettings, useSettingsStore } from '/@/renderer/store/settings.store';
import {
    AlbumDetailQuery,
    AlbumListQuery,
    AlbumListSort,
    ListCountQuery,
    SortOrder,
} from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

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
            staleTime: 1000 * 60 * 60,
            ...args.options,
        });
    },
};

// Warms All Albums (count + first page) for the default URL state and the persisted sort, so
// e.g. hovering the sidebar link makes the list render from cache. Keys match the list loaders.
export const prefetchAlbumList = (serverId: string) => {
    const persisted = getPersistedListFilters(serverId, ItemListKey.ALBUM);
    const query = {
        sortBy: (persisted[FILTER_KEYS.SHARED.SORT_BY] ?? AlbumListSort.NAME) as AlbumListSort,
        sortOrder: (persisted[FILTER_KEYS.SHARED.SORT_ORDER] ?? SortOrder.ASC) as SortOrder,
    };

    // Random order is cached per session by the loader, a prefetch would only be thrown away
    if (query.sortBy === AlbumListSort.RANDOM) return;

    const { itemsPerPage } = useSettingsStore.getState().lists[
        ItemListKey.ALBUM
    ] as ItemListSettings;
    const pageQuery = { limit: itemsPerPage, startIndex: 0, ...query };

    // Page 0 first: on Navidrome / Jellyfin the count reads the same page query, so it joins
    // this in-flight fetch instead of firing a duplicate request
    queryClient.prefetchQuery({
        gcTime: 1000 * 60 * 30,
        queryFn: ({ signal }) =>
            api.controller.getAlbumList({ apiClientProps: { serverId, signal }, query: pageQuery }),
        queryKey: queryKeys.albums.list(serverId, pageQuery),
        retry: false,
        staleTime: 1000 * 60 * 5,
    });
    queryClient.prefetchQuery({
        ...albumQueries.listCount({ query: { ...query, limit: itemsPerPage }, serverId }),
        retry: false,
    });
};
