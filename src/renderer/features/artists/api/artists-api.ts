import { queryOptions } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { QueryHookArgs } from '/@/renderer/lib/react-query';
import {
    AlbumArtistDetailQuery,
    AlbumArtistInfoQuery,
    AlbumArtistListQuery,
    AlbumArtistListSort,
    AlbumListSort,
    ArtistListQuery,
    FavoriteSongListQuery,
    ListCountQuery,
    SortOrder,
    TopSongListQuery,
} from '/@/shared/types/domain-types';

export const artistsQueries = {
    // All albums of an artist, as shown on the artist detail page
    albumArtistAlbums: (args: { id: string; serverId: string }) => {
        return albumQueries.list({
            query: {
                artistIds: [args.id],
                limit: -1,
                sortBy: AlbumListSort.RELEASE_DATE,
                sortOrder: SortOrder.DESC,
                startIndex: 0,
            },
            serverId: args.serverId,
        });
    },
    albumArtistDetail: (args: QueryHookArgs<AlbumArtistDetailQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getAlbumArtistDetail({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albumArtists.detail(args.serverId, args.query),
            ...args.options,
        });
    },
    albumArtistInfo: (args: QueryHookArgs<AlbumArtistInfoQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return (
                    api.controller.getAlbumArtistInfo?.({
                        apiClientProps: { serverId: args.serverId, signal },
                        query: args.query,
                    }) ?? Promise.resolve(null)
                );
            },
            queryKey: queryKeys.albumArtists.info(args.serverId, args.query),
            ...args.options,
        });
    },
    albumArtistList: (args: QueryHookArgs<AlbumArtistListQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getAlbumArtistList({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albumArtists.list(args.serverId, args.query),
            ...args.options,
        });
    },
    albumArtistListCount: (args: QueryHookArgs<ListCountQuery<AlbumArtistListQuery>>) => {
        return queryOptions({
            gcTime: 1000 * 60 * 60,
            queryFn: ({ signal }) => {
                return api.controller.getAlbumArtistListCount({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albumArtists.count(
                args.serverId,
                Object.keys(args.query).length === 0 ? undefined : args.query,
            ),
            staleTime: 1000 * 60 * 60,
            ...args.options,
        });
    },
    artistList: (args: QueryHookArgs<ArtistListQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getArtistList({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.artists.list(args.serverId, args.query),
            ...args.options,
        });
    },
    artistListCount: (args: QueryHookArgs<ListCountQuery<ArtistListQuery>>) => {
        return queryOptions({
            gcTime: 1000 * 60 * 60,
            queryFn: ({ signal }) => {
                return api.controller
                    .getArtistList({
                        apiClientProps: { serverId: args.serverId, signal },
                        query: { ...args.query, limit: 1, startIndex: 0 },
                    })
                    .then((result) => result?.totalRecordCount ?? 0);
            },
            queryKey: queryKeys.artists.count(
                args.serverId,
                Object.keys(args.query).length === 0 ? undefined : args.query,
            ),
            staleTime: 1000 * 60 * 60,
            ...args.options,
        });
    },
    favoriteSongs: (args: QueryHookArgs<FavoriteSongListQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getFavoriteSongs({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albumArtists.favoriteSongs(args.serverId, args.query),
            ...args.options,
        });
    },
    topSongs: (args: QueryHookArgs<TopSongListQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getTopSongs({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.albumArtists.topSongs(args.serverId, args.query),
            ...args.options,
        });
    },
};

// Walnut Artists sorts: one dropdown, each with its natural order
export const ARTIST_SORTS = {
    albumCount: {
        label: 'page.albumArtistList.mostAlbums',
        sortBy: AlbumArtistListSort.ALBUM_COUNT,
        sortOrder: SortOrder.DESC,
    },
    name: { label: 'filter.name', sortBy: AlbumArtistListSort.NAME, sortOrder: SortOrder.ASC },
} as const;

export type ArtistSortKey = keyof typeof ARTIST_SORTS;

// Menu order. sortAlbumArtistList applies these to the full getArtists list client-side
export const ARTIST_SORT_KEYS: ArtistSortKey[] = ['name', 'albumCount'];

export const ARTIST_PAGE_SIZE = 60;

const ARTIST_SORT_STORAGE_KEY = 'walnut-artist-sort';

export const getArtistSort = (): ArtistSortKey => {
    try {
        const stored = localStorage.getItem(ARTIST_SORT_STORAGE_KEY) as ArtistSortKey;
        if (ARTIST_SORT_KEYS.includes(stored)) return stored;
    } catch {
        // Storage unavailable, use the default
    }
    return 'name';
};

export const setArtistSort = (sort: ArtistSortKey) => {
    try {
        localStorage.setItem(ARTIST_SORT_STORAGE_KEY, sort);
    } catch {
        // Not persisting is fine
    }
};

export const artistPageQuery = (
    sort: ArtistSortKey,
    page: number,
    searchTerm?: string,
    favorite?: boolean,
): AlbumArtistListQuery => ({
    favorite,
    limit: ARTIST_PAGE_SIZE,
    searchTerm,
    sortBy: ARTIST_SORTS[sort].sortBy,
    sortOrder: ARTIST_SORTS[sort].sortOrder,
    startIndex: page * ARTIST_PAGE_SIZE,
});
