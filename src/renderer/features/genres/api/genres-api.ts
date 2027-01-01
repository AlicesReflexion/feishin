import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { ALBUM_PAGE_SIZE, albumQueries } from '/@/renderer/features/albums/api/album-api';
import { queryClient, QueryHookArgs } from '/@/renderer/lib/react-query';
import { useCurrentServerId } from '/@/renderer/store';
import {
    AlbumListSort,
    GenreListQuery,
    GenreListSort,
    GenrePilesResponse,
    ListCountQuery,
    SortOrder,
} from '/@/shared/types/domain-types';

export const genresQueries = {
    // By name
    all: (serverId: string) =>
        genresQueries.list({
            query: {
                limit: -1,
                sortBy: GenreListSort.NAME,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            },
            serverId,
        }),
    list: (args: QueryHookArgs<GenreListQuery>) => {
        return queryOptions({
            gcTime: 1000 * 60 * 60,
            queryFn: ({ signal }) => {
                return api.controller.getGenreList({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.genres.list(args.serverId, args.query),
            staleTime: 1000 * 60 * 60,
            ...args.options,
        });
    },
    listCount: (args: QueryHookArgs<ListCountQuery<GenreListQuery>>) => {
        return queryOptions({
            gcTime: 1000 * 60 * 60,
            queryFn: ({ signal }) => {
                return api.controller
                    .getGenreList({
                        apiClientProps: { serverId: args.serverId, signal },
                        query: { ...args.query, limit: 1, startIndex: 0 },
                    })
                    .then((result) => result?.totalRecordCount ?? 0);
            },
            queryKey: queryKeys.genres.count(
                args.serverId,
                Object.keys(args.query).length === 0 ? undefined : args.query,
            ),
            staleTime: 1000 * 60 * 60,
            ...args.options,
        });
    },
    // The covers on the tiles of these genres
    piles: (serverId: string, genreIds: string[]) =>
        queryOptions({
            gcTime: 1000 * 60 * 60,
            queryFn: ({ signal }) =>
                api.controller.getGenrePiles({
                    apiClientProps: { serverId, signal },
                    query: { genreIds },
                }),
            queryKey: queryKeys.genres.piles(serverId, genreIds),
            staleTime: 1000 * 60 * 60,
        }),
};

// The albums on the tile of a genre, if it has been on screen
export const getPileIds = (serverId: string, genreId: string) =>
    queryClient
        .getQueriesData<GenrePilesResponse>({ queryKey: queryKeys.genres.piles(serverId) })
        .findLast(([, piles]) => piles?.[genreId])?.[1]
        ?.[genreId]?.map(({ id }) => id);

// The most played first, after those in `firstIds`
export const genreAlbumsQuery = (
    serverId: string,
    genreId: string,
    firstIds: string[] | undefined,
    page: number,
) =>
    albumQueries.list({
        query: {
            firstIds,
            genreIds: [genreId],
            limit: ALBUM_PAGE_SIZE,
            sortBy: AlbumListSort.PLAY_COUNT,
            sortOrder: SortOrder.DESC,
            startIndex: page * ALBUM_PAGE_SIZE,
        },
        serverId,
    });

// So that its page opens with the records on it
export const prefetchGenre = (serverId: string, genreId: string) =>
    queryClient.prefetchQuery({
        ...genreAlbumsQuery(serverId, genreId, getPileIds(serverId, genreId), 0),
        retry: false,
    });

export const useGenreList = () => {
    const serverId = useCurrentServerId();

    return useSuspenseQuery({
        ...genresQueries.all(serverId),
        gcTime: Infinity,
        staleTime: Infinity,
    });
};
