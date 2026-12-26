import { QueryClient } from '@tanstack/react-query';

import { queryKeys } from '/@/renderer/api/query-keys';
import { infiniteLoaderDataQueryKey } from '/@/renderer/components/item-list/helpers/item-list-infinite-loader';
import {
    Album,
    AlbumArtist,
    AlbumArtistDetailResponse,
    AlbumArtistInfoResponse,
    AlbumArtistListResponse,
    AlbumDetailResponse,
    AlbumListResponse,
    ArtistListResponse,
    FavoriteArgs,
    FolderResponse,
    LibraryItem,
    PlaylistSongListResponse,
    SearchResponse,
    SetRatingArgs,
    Song,
    SongDetailResponse,
    SongListResponse,
    TopSongListResponse,
} from '/@/shared/types/domain-types';

export interface PendingUpdate {
    previousData: unknown;
    queryKey: readonly unknown[];
    updater: (prev: any) => any;
}

export interface PreviousQueryData {
    data: unknown;
    queryKey: readonly unknown[];
}

// Infinite list queries cache `{ pages }`, while Home's list queries cache a flat `{ items }` response
type PagedOrFlat<P> = P | { pageParams: unknown[]; pages: (P | undefined)[] };

export function collectAndApplyUpdates(
    queryClient: QueryClient,
    pendingUpdates: PendingUpdate[],
): PreviousQueryData[] {
    const previousQueries: PreviousQueryData[] = [];

    pendingUpdates.forEach(({ previousData, queryKey, updater }) => {
        previousQueries.push({ data: previousData, queryKey });
        const isInvalidated = queryClient.getQueryState(queryKey)?.isInvalidated;
        queryClient.setQueryData(queryKey, updater);
        // The rest of it is still out of date
        if (isInvalidated) markOutOfDate(queryClient, queryKey);
    });

    return previousQueries;
}

const SEARCH_RESULTS: Partial<Record<LibraryItem, keyof SearchResponse>> = {
    [LibraryItem.ALBUM]: 'albums',
    [LibraryItem.ALBUM_ARTIST]: 'albumArtists',
    [LibraryItem.PLAYLIST_SONG]: 'songs',
    [LibraryItem.QUEUE_SONG]: 'songs',
    [LibraryItem.SONG]: 'songs',
};

/** Results in the command palette, where the same search can be opened again */
export function collectSearchUpdates(
    queryClient: QueryClient,
    { apiClientProps, query }: FavoriteArgs | SetRatingArgs,
    itemIdSet: Set<string>,
    updater: <T extends Album | AlbumArtist | Song>(item: T) => T,
): PendingUpdate[] {
    const kind = SEARCH_RESULTS[query.type];
    if (!kind) return [];

    return queryClient
        .getQueriesData<SearchResponse>({
            queryKey: queryKeys.search.list(apiClientProps.serverId),
        })
        .filter(([, data]) => data?.[kind]?.some(({ id }) => itemIdSet.has(id)))
        .map(([queryKey, data]) => ({
            previousData: data,
            queryKey,
            updater: (prev: SearchResponse) => ({
                ...prev,
                [kind]: prev[kind].map((item) => (itemIdSet.has(item.id) ? updater(item) : item)),
            }),
        }));
}

// Loaded again when it is opened the next time
const markOutOfDate = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
    void queryClient.invalidateQueries({ exact: true, queryKey, refetchType: 'none' });

function updateItemInArray<T extends { id: string }>(
    items: T[],
    itemIdSet: Set<string>,
    updater: (item: T) => T,
): null | T[] {
    let hasChanges = false;
    const updatedItems = items.map((item) => {
        if (itemIdSet.has(item.id)) {
            hasChanges = true;
            return updater(item);
        }
        return item;
    });

    return hasChanges ? updatedItems : null;
}

function updateItemsInPages<T extends { id: string }, P extends { items: T[] }>(
    pages: P[],
    itemIdSet: Set<string>,
    updater: (item: T) => T,
): null | P[] {
    let hasChanges = false;
    const updatedPages = pages.map((page) => {
        if (!page) return page;
        const updatedItems = updateItemInArray(page.items, itemIdSet, updater);
        if (updatedItems) {
            hasChanges = true;
            return { ...page, items: updatedItems };
        }
        return page;
    });

    return hasChanges ? updatedPages : null;
}

function updatePagedOrFlat<T extends { id: string }, P extends { items: T[] }>(
    current: PagedOrFlat<P> | undefined,
    itemIdSet: Set<string>,
    updater: (item: T) => T,
): PagedOrFlat<P> | undefined {
    if (current && 'pages' in current && Array.isArray(current.pages)) {
        const updatedPages = updateItemsInPages<T, P>(
            current.pages.filter((p): p is P => !!p),
            itemIdSet,
            updater,
        );
        return updatedPages ? { ...current, pages: updatedPages } : current;
    }

    if (current && 'items' in current && Array.isArray(current.items)) {
        const updatedItems = updateItemInArray(current.items, itemIdSet, updater);
        return updatedItems ? { ...current, items: updatedItems } : current;
    }

    return current;
}

export const applyFavoriteOptimisticUpdates = (
    queryClient: QueryClient,
    variables: FavoriteArgs,
    isFavorite: boolean,
): PreviousQueryData[] => {
    const pendingUpdates: PendingUpdate[] = [];
    const itemIdSet = new Set<string>();

    if (Array.isArray(variables.query.id)) {
        variables.query.id.forEach((id) => {
            itemIdSet.add(id);
        });
    } else {
        itemIdSet.add(variables.query.id);
    }

    const createFavoriteUpdater = <T extends { userFavorite?: boolean }>(item: T): T => ({
        ...item,
        userFavorite: isFavorite,
    });

    switch (variables.query.type) {
        case LibraryItem.ALBUM: {
            const detailQueryKey = queryKeys.albums.detail(variables.apiClientProps.serverId);
            const detailQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: detailQueryKey,
            });

            detailQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: AlbumDetailResponse | undefined) => {
                            if (prev && itemIdSet.has(prev.id)) {
                                return { ...prev, userFavorite: isFavorite };
                            }
                            return prev;
                        },
                    });
                }
            });

            const listQueryKey = queryKeys.albums.list(variables.apiClientProps.serverId);
            const listQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: listQueryKey,
            });

            listQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (current: AlbumListResponse | undefined) => {
                            if (!current) return current;
                            const updatedItems = updateItemInArray(
                                current.items,
                                itemIdSet,
                                (item) => createFavoriteUpdater<Album>(item),
                            );
                            return updatedItems ? { ...current, items: updatedItems } : current;
                        },
                    });
                }
            });

            const infiniteListQueryKey = queryKeys.albums.infiniteList(
                variables.apiClientProps.serverId,
            );
            const infiniteListQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: infiniteListQueryKey,
            });

            const homeQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: [variables.apiClientProps.serverId, 'home', 'album'],
            });

            infiniteListQueries.concat(homeQueries).forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (current: PagedOrFlat<AlbumListResponse> | undefined) =>
                            updatePagedOrFlat<Album, AlbumListResponse>(
                                current,
                                itemIdSet,
                                (item) => createFavoriteUpdater<Album>(item),
                            ),
                    });
                }
            });

            const infiniteLoaderQueryKey = infiniteLoaderDataQueryKey(
                variables.apiClientProps.serverId,
                LibraryItem.ALBUM,
            );
            const infiniteLoaderQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: infiniteLoaderQueryKey,
            });

            infiniteLoaderQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (
                            prev:
                                | undefined
                                | {
                                      data: unknown[];
                                      pagesLoaded: Record<string, boolean>;
                                  },
                        ) => {
                            if (prev && prev.data) {
                                const updatedData = updateItemInArray(
                                    prev.data as Array<{ id: string; userFavorite?: boolean }>,
                                    itemIdSet,
                                    (item) => createFavoriteUpdater(item),
                                );
                                return updatedData ? { ...prev, data: updatedData } : prev;
                            }
                            return prev;
                        },
                    });
                }
            });

            break;
        }
        case LibraryItem.ALBUM_ARTIST: {
            const detailQueryKey = queryKeys.albumArtists.detail(variables.apiClientProps.serverId);
            const detailQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: detailQueryKey,
            });

            detailQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: AlbumArtistDetailResponse | undefined) => {
                            if (!prev) return prev;

                            if (itemIdSet.has(prev.id)) {
                                return { ...prev, userFavorite: isFavorite };
                            }

                            return prev;
                        },
                    });
                }
            });

            const infoQueryKey = queryKeys.albumArtists.info(variables.apiClientProps.serverId);
            const infoQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: infoQueryKey,
            });

            infoQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: AlbumArtistInfoResponse | null | undefined) => {
                            if (!prev?.similarArtists?.length) return prev;

                            const hasMatching = prev.similarArtists.some((artist) =>
                                itemIdSet.has(artist.id),
                            );
                            if (!hasMatching) return prev;

                            return {
                                ...prev,
                                similarArtists: prev.similarArtists.map((artist) =>
                                    itemIdSet.has(artist.id)
                                        ? { ...artist, userFavorite: isFavorite }
                                        : artist,
                                ),
                            };
                        },
                    });
                }
            });

            const listQueryKey = queryKeys.albumArtists.list(variables.apiClientProps.serverId);
            const listQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: listQueryKey,
            });

            listQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: AlbumArtistListResponse | undefined) => {
                            if (!prev) return prev;
                            const updatedItems = updateItemInArray(
                                prev.items.filter((item): item is AlbumArtist => !!item),
                                itemIdSet,
                                (item) => createFavoriteUpdater<AlbumArtist>(item),
                            );
                            return updatedItems ? { ...prev, items: updatedItems } : prev;
                        },
                    });
                }
            });

            const infiniteListQueryKey = queryKeys.albumArtists.infiniteList(
                variables.apiClientProps.serverId,
            );
            const infiniteListQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: infiniteListQueryKey,
            });

            infiniteListQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (
                            prev:
                                | undefined
                                | { pageParams: string[]; pages: AlbumArtistListResponse[] },
                        ) => {
                            if (!prev) return prev;
                            const updatedPages = updateItemsInPages<
                                AlbumArtist,
                                AlbumArtistListResponse
                            >(
                                prev.pages.filter((p): p is AlbumArtistListResponse => !!p),
                                itemIdSet,
                                (item) => createFavoriteUpdater<AlbumArtist>(item),
                            );
                            return updatedPages ? { ...prev, pages: updatedPages } : prev;
                        },
                    });
                }
            });

            const infiniteLoaderQueryKey = infiniteLoaderDataQueryKey(
                variables.apiClientProps.serverId,
                LibraryItem.ALBUM_ARTIST,
            );
            const infiniteLoaderQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: infiniteLoaderQueryKey,
            });

            infiniteLoaderQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (
                            prev:
                                | undefined
                                | {
                                      data: unknown[];
                                      pagesLoaded: Record<string, boolean>;
                                  },
                        ) => {
                            if (prev && prev.data) {
                                const updatedData = updateItemInArray(
                                    prev.data as Array<{ id: string; userFavorite?: boolean }>,
                                    itemIdSet,
                                    (item) => createFavoriteUpdater(item),
                                );
                                return updatedData ? { ...prev, data: updatedData } : prev;
                            }
                            return prev;
                        },
                    });
                }
            });

            break;
        }
        case LibraryItem.ARTIST: {
            const listQueryKey = queryKeys.artists.list(variables.apiClientProps.serverId);
            const listQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: listQueryKey,
            });

            listQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: ArtistListResponse | undefined) => {
                            if (!prev) return prev;
                            const updatedItems = updateItemInArray(prev.items, itemIdSet, (item) =>
                                createFavoriteUpdater<AlbumArtist>(item),
                            );
                            return updatedItems ? { ...prev, items: updatedItems } : prev;
                        },
                    });
                }
            });

            const infiniteListQueryKey = queryKeys.artists.infiniteList(
                variables.apiClientProps.serverId,
            );
            const infiniteListQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: infiniteListQueryKey,
            });

            infiniteListQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (
                            prev: undefined | { pageParams: string[]; pages: ArtistListResponse[] },
                        ) => {
                            if (!prev) return prev;
                            const updatedPages = updateItemsInPages<
                                AlbumArtist,
                                AlbumArtistListResponse
                            >(
                                prev.pages.filter((p): p is AlbumArtistListResponse => !!p),
                                itemIdSet,
                                (item) => createFavoriteUpdater<AlbumArtist>(item),
                            );
                            return updatedPages ? { ...prev, pages: updatedPages } : prev;
                        },
                    });
                }
            });

            const infiniteLoaderQueryKey = infiniteLoaderDataQueryKey(
                variables.apiClientProps.serverId,
                LibraryItem.ARTIST,
            );
            const infiniteLoaderQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: infiniteLoaderQueryKey,
            });

            infiniteLoaderQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (
                            prev:
                                | undefined
                                | {
                                      data: unknown[];
                                      pagesLoaded: Record<string, boolean>;
                                  },
                        ) => {
                            if (prev && prev.data) {
                                const updatedData = updateItemInArray(
                                    prev.data as Array<{ id: string; userFavorite?: boolean }>,
                                    itemIdSet,
                                    (item) => createFavoriteUpdater(item),
                                );
                                return updatedData ? { ...prev, data: updatedData } : prev;
                            }
                            return prev;
                        },
                    });
                }
            });

            break;
        }
        case LibraryItem.PLAYLIST_SONG:
        case LibraryItem.QUEUE_SONG:
        case LibraryItem.SONG: {
            const albumDetailQueryKey = queryKeys.albums.detail(variables.apiClientProps.serverId);
            const albumDetailQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: albumDetailQueryKey,
            });

            albumDetailQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: AlbumDetailResponse | undefined) => {
                            if (!prev || !prev.songs) return prev;
                            const updatedSongs = updateItemInArray(prev.songs, itemIdSet, (item) =>
                                createFavoriteUpdater<Song>(item),
                            );
                            return updatedSongs ? { ...prev, songs: updatedSongs } : prev;
                        },
                    });
                }
            });

            const detailQueryKey = queryKeys.songs.detail(variables.apiClientProps.serverId);
            const detailQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: detailQueryKey,
            });

            detailQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: SongDetailResponse | undefined) => {
                            if (prev && itemIdSet.has(prev.id)) {
                                return { ...prev, userFavorite: isFavorite };
                            }
                            return prev;
                        },
                    });
                }
            });

            const playlistSongListQueryKey = queryKeys.playlists.songList(
                variables.apiClientProps.serverId,
            );
            const playlistSongListQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: playlistSongListQueryKey,
            });

            playlistSongListQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: PlaylistSongListResponse | undefined) => {
                            if (!prev) return prev;
                            const updatedItems = updateItemInArray(prev.items, itemIdSet, (item) =>
                                createFavoriteUpdater<Song>(item),
                            );
                            return updatedItems ? { ...prev, items: updatedItems } : prev;
                        },
                    });
                }
            });

            const songListQueryKey = queryKeys.songs.list(variables.apiClientProps.serverId);
            const songListQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: songListQueryKey,
            });

            songListQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: undefined | { items: Song[] }) => {
                            if (!prev) return prev;
                            const updatedItems = updateItemInArray(prev.items, itemIdSet, (item) =>
                                createFavoriteUpdater<Song>(item),
                            );
                            return updatedItems ? { ...prev, items: updatedItems } : prev;
                        },
                    });
                }
            });

            const topSongsQueryKey = queryKeys.albumArtists.topSongs(
                variables.apiClientProps.serverId,
            );
            const topSongsQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: topSongsQueryKey,
            });

            topSongsQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: TopSongListResponse | undefined) => {
                            if (!prev) return prev;
                            const updatedItems = updateItemInArray(prev.items, itemIdSet, (item) =>
                                createFavoriteUpdater<Song>(item),
                            );
                            return updatedItems ? { ...prev, items: updatedItems } : prev;
                        },
                    });
                }
            });

            const folderQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: queryKeys.folders.folder(variables.apiClientProps.serverId),
            });

            folderQueries.forEach(([queryKey, data]) => {
                const folder = data as FolderResponse | undefined;
                if (folder?.children?.songs?.some((song) => itemIdSet.has(song.id))) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (prev: FolderResponse | undefined) => {
                            if (!prev?.children) return prev;
                            const updatedSongs = updateItemInArray(
                                prev.children.songs,
                                itemIdSet,
                                (item) => createFavoriteUpdater<Song>(item),
                            );
                            return updatedSongs
                                ? { ...prev, children: { ...prev.children, songs: updatedSongs } }
                                : prev;
                        },
                    });
                }
            });

            const homeQueries = queryClient.getQueriesData({
                exact: false,
                queryKey: [variables.apiClientProps.serverId, 'home', 'song'],
            });

            homeQueries.forEach(([queryKey, data]) => {
                if (data) {
                    pendingUpdates.push({
                        previousData: data,
                        queryKey,
                        updater: (current: PagedOrFlat<SongListResponse> | undefined) =>
                            updatePagedOrFlat<Song, SongListResponse>(current, itemIdSet, (item) =>
                                createFavoriteUpdater<Song>(item),
                            ),
                    });
                }
            });

            break;
        }
    }

    pendingUpdates.push(
        ...collectSearchUpdates(queryClient, variables, itemIdSet, createFavoriteUpdater),
    );

    return collectAndApplyUpdates(queryClient, pendingUpdates);
};

export const applyFavoriteOptimisticUpdatesDeferred = (
    queryClient: QueryClient,
    variables: FavoriteArgs,
    isFavorite: boolean,
): PreviousQueryData[] => {
    const previousQueries: PreviousQueryData[] = [];
    const itemIdSet = new Set<string>();

    if (Array.isArray(variables.query.id)) {
        variables.query.id.forEach((id) => {
            itemIdSet.add(id);
        });
    } else {
        itemIdSet.add(variables.query.id);
    }

    const queryKeysToUpdate: Array<{
        data: unknown;
        queryKey: readonly unknown[];
        type: string;
    }> = [];

    const collectQueries = (baseKey: readonly unknown[], type: string) => {
        const queries = queryClient.getQueriesData({ exact: false, queryKey: baseKey });
        queries.forEach(([queryKey, data]) => {
            if (data) {
                previousQueries.push({ data, queryKey });
                queryKeysToUpdate.push({ data, queryKey, type });
            }
        });
    };

    switch (variables.query.type) {
        case LibraryItem.ALBUM: {
            collectQueries(
                queryKeys.albums.detail(variables.apiClientProps.serverId),
                'album-detail',
            );
            collectQueries(queryKeys.albums.list(variables.apiClientProps.serverId), 'album-list');
            collectQueries(
                queryKeys.albums.infiniteList(variables.apiClientProps.serverId),
                'album-infinite-list',
            );
            collectQueries(
                infiniteLoaderDataQueryKey(variables.apiClientProps.serverId, LibraryItem.ALBUM),
                'album-infinite-loader',
            );
            break;
        }
        case LibraryItem.ALBUM_ARTIST: {
            collectQueries(
                queryKeys.albumArtists.detail(variables.apiClientProps.serverId),
                'album-artist-detail',
            );
            collectQueries(
                queryKeys.albumArtists.info(variables.apiClientProps.serverId),
                'album-artist-info',
            );
            collectQueries(
                queryKeys.albumArtists.list(variables.apiClientProps.serverId),
                'album-artist-list',
            );
            collectQueries(
                queryKeys.albumArtists.infiniteList(variables.apiClientProps.serverId),
                'album-artist-infinite-list',
            );
            collectQueries(
                infiniteLoaderDataQueryKey(
                    variables.apiClientProps.serverId,
                    LibraryItem.ALBUM_ARTIST,
                ),
                'album-artist-infinite-loader',
            );
            break;
        }
        case LibraryItem.ARTIST: {
            collectQueries(
                queryKeys.artists.list(variables.apiClientProps.serverId),
                'artist-list',
            );
            collectQueries(
                queryKeys.artists.infiniteList(variables.apiClientProps.serverId),
                'artist-infinite-list',
            );
            collectQueries(
                infiniteLoaderDataQueryKey(variables.apiClientProps.serverId, LibraryItem.ARTIST),
                'artist-infinite-loader',
            );
            break;
        }
        case LibraryItem.PLAYLIST_SONG:
        case LibraryItem.QUEUE_SONG:
        case LibraryItem.SONG: {
            collectQueries(
                queryKeys.albums.detail(variables.apiClientProps.serverId),
                'album-detail',
            );
            collectQueries(
                queryKeys.songs.detail(variables.apiClientProps.serverId),
                'song-detail',
            );
            collectQueries(
                queryKeys.playlists.songList(variables.apiClientProps.serverId),
                'playlist-song-list',
            );
            collectQueries(queryKeys.songs.list(variables.apiClientProps.serverId), 'song-list');
            collectQueries(
                queryKeys.albumArtists.topSongs(variables.apiClientProps.serverId),
                'top-songs',
            );
            break;
        }
    }

    queueMicrotask(() => {
        queryKeysToUpdate.forEach(({ queryKey, type }) => {
            queryClient.setQueryData(queryKey, (prev: any) => {
                if (!prev) return prev;

                switch (type) {
                    case 'album-artist-detail':
                    case 'album-detail':
                    case 'song-detail': {
                        if (itemIdSet.has(prev.id)) {
                            return { ...prev, userFavorite: isFavorite };
                        }
                        if (prev.similarArtists) {
                            const hasMatch = prev.similarArtists.some((a: any) =>
                                itemIdSet.has(a.id),
                            );
                            if (hasMatch) {
                                return {
                                    ...prev,
                                    similarArtists: prev.similarArtists.map((a: any) =>
                                        itemIdSet.has(a.id)
                                            ? { ...a, userFavorite: isFavorite }
                                            : a,
                                    ),
                                };
                            }
                        }
                        return prev;
                    }
                    case 'album-artist-infinite-list':
                    case 'album-infinite-list':
                    case 'artist-infinite-list': {
                        const updatedPages = updateItemsInPages(
                            prev.pages || [],
                            itemIdSet,
                            (item) => ({ ...item, userFavorite: isFavorite }),
                        );
                        return updatedPages ? { ...prev, pages: updatedPages } : prev;
                    }
                    case 'album-artist-infinite-loader':
                    case 'album-infinite-loader':
                    case 'artist-infinite-loader': {
                        if (prev.data) {
                            const updatedData = updateItemInArray(prev.data, itemIdSet, (item) => ({
                                ...item,
                                userFavorite: isFavorite,
                            }));
                            return updatedData ? { ...prev, data: updatedData } : prev;
                        }
                        return prev;
                    }
                    case 'album-artist-list':
                    case 'album-list':
                    case 'artist-list':
                    case 'playlist-song-list':
                    case 'song-list':
                    case 'top-songs': {
                        const updatedItems = updateItemInArray(
                            prev.items || [],
                            itemIdSet,
                            (item) => ({ ...item, userFavorite: isFavorite }),
                        );
                        return updatedItems ? { ...prev, items: updatedItems } : prev;
                    }
                    default:
                        return prev;
                }
            });
        });
    });

    return previousQueries;
};

export const restoreQueryData = (
    queryClient: QueryClient,
    previousQueries: PreviousQueryData[],
): void => {
    previousQueries.forEach(({ data, queryKey }) => {
        // Nothing in it was changed, and a random list would come back with other items
        if (queryClient.getQueryData(queryKey) === data) return;
        queryClient.setQueryData(queryKey, data);
        // The server can still have stored it, or some of several items. It isn't loaded again right
        // away, as the server is probably gone.
        markOutOfDate(queryClient, queryKey);
    });
};

const FAVORITE_ENTITY: Partial<Record<LibraryItem, string>> = {
    [LibraryItem.ALBUM]: 'albums',
    [LibraryItem.ALBUM_ARTIST]: 'albumArtists',
    [LibraryItem.ARTIST]: 'albumArtists',
    [LibraryItem.PLAYLIST_SONG]: 'songs',
    [LibraryItem.QUEUE_SONG]: 'songs',
    [LibraryItem.SONG]: 'songs',
};

// Keep optimistic hearts in place until remount so a toggle doesn't refetch every
// loaded page or reshuffle a random batch. Counts read the cached first list page.
export const invalidateFavoriteLists = (queryClient: QueryClient, variables: FavoriteArgs) => {
    const entity = FAVORITE_ENTITY[variables.query.type];
    if (!entity) return;

    const serverId = variables.apiClientProps.serverId;
    for (const kind of ['list', 'count']) {
        queryClient.invalidateQueries({
            predicate: ({ queryKey }) =>
                queryKey
                    .slice(3)
                    .some((part) => (part as { favorite?: boolean })?.favorite === true),
            queryKey: [serverId, entity, kind],
            refetchType: 'none',
        });
    }
};
