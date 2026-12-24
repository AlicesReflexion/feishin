import {
    useMutation,
    useQuery,
    useQueryClient,
    useSuspenseQuery,
    UseSuspenseQueryOptions,
} from '@tanstack/react-query';
import throttle from 'lodash/throttle';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { queryKeys } from '/@/renderer/api/query-keys';
import { useListContext } from '/@/renderer/context/list-context';
import { eventEmitter } from '/@/renderer/events/event-emitter';
import {
    LibraryChangeEventPayload,
    UserFavoriteEventPayload,
    UserRatingEventPayload,
} from '/@/renderer/events/events';
import { getListRefreshMutationKey } from '/@/renderer/features/shared/components/list-refresh-button';
import { LibraryItem, SortKeyRandom } from '/@/shared/types/domain-types';

export const getListQueryKeyName = (itemType: LibraryItem): string => {
    switch (itemType) {
        case LibraryItem.ALBUM:
            return 'albums';
        case LibraryItem.ALBUM_ARTIST:
            return 'albumArtists';
        case LibraryItem.ARTIST:
            return 'artists';
        case LibraryItem.GENRE:
            return 'genres';
        case LibraryItem.PLAYLIST:
            return 'playlists';
        case LibraryItem.SONG:
            return 'songs';
        default:
            return 'albums';
    }
};

type InfiniteLoaderCacheData = {
    dataMap: Map<number, unknown>;
    idToIndexMap: Map<string, number>;
    pagesLoaded: Record<string, boolean>;
    // dataUpdatedAt of each page query when its rows were copied in, to detect newer cached data
    pageUpdatedAt: Record<number, number>;
    version: number;
};

interface UseItemListInfiniteLoaderProps {
    eventKey: string;
    fetchThreshold?: number;
    itemsPerPage: number;
    itemType: LibraryItem;
    listCountQuery: UseSuspenseQueryOptions<number, Error, number, readonly unknown[]>;
    listQueryFn: (args: { apiClientProps: any; query: any }) => Promise<{ items: unknown[] }>;
    query: Record<string, any>;
    serverId: string;
}

const LIST_STALE_TIME = 1000 * 60 * 5;
const LIST_GC_TIME = 1000 * 60 * 30;
const RANDOM_LIST_CACHE_TIME = 1000 * 60 * 10;

function getInitialData(): InfiniteLoaderCacheData {
    return {
        dataMap: new Map(),
        idToIndexMap: new Map(),
        pagesLoaded: {},
        pageUpdatedAt: {},
        version: 0,
    };
}

export const infiniteLoaderDataQueryKey = (
    serverId: string,
    itemType: LibraryItem,
    query?: Record<string, any>,
) => {
    if (query) {
        return [serverId, 'item-list-infinite-loader', itemType, query];
    }

    return [serverId, 'item-list-infinite-loader', itemType];
};

export const useItemListInfiniteLoader = ({
    eventKey,
    fetchThreshold = 0.5,
    itemsPerPage = 100,
    itemType,
    listCountQuery,
    listQueryFn,
    query = {},
    serverId,
}: UseItemListInfiniteLoaderProps) => {
    const queryClient = useQueryClient();
    const lastFetchedPageRef = useRef<number>(-1);
    const currentVisibleRangeRef = useRef<null | { startIndex: number; stopIndex: number }>(null);
    const refetchPromiseRef = useRef<null | Promise<void>>(null);
    const previousDataQueryKeyRef = useRef<string>('');
    const isRefetchingRef = useRef<boolean>(false);

    const { data: totalItemCount } = useSuspenseQuery<number, any, number, any>(listCountQuery);

    const { setItemCount } = useListContext();

    useEffect(() => {
        if (totalItemCount == null || !setItemCount) {
            return;
        }

        setItemCount(totalItemCount);
    }, [setItemCount, totalItemCount]);

    const dataQueryKey = useMemo(
        () => [serverId, 'item-list-infinite-loader', itemType, query],
        [serverId, itemType, query],
    );

    const isRandomSort = query?.sortBy === SortKeyRandom;

    const getPageQueryKey = useCallback(
        (pageNumber: number) =>
            queryKeys[getListQueryKeyName(itemType)].list(serverId, {
                limit: itemsPerPage,
                startIndex: pageNumber * itemsPerPage,
                ...query,
            }),
        [itemType, itemsPerPage, query, serverId],
    );

    const isPageStale = useCallback(
        (pageNumber: number) =>
            queryClient
                .getQueryCache()
                .find({ exact: true, queryKey: getPageQueryKey(pageNumber) })
                ?.isStaleByTime(LIST_STALE_TIME) ?? true,
        [getPageQueryKey, queryClient],
    );

    // Rebuild the loader state from page queries still in the React Query cache, so remounting
    // a list (e.g. navigating back to All Albums) renders cached pages without refetching.
    // Stale pages other than the first are skipped so they refetch when scrolled into view.
    const hydrateFromPageCache = useCallback((): InfiniteLoaderCacheData => {
        const hydrated = getInitialData();
        const pageCount = Math.ceil((totalItemCount ?? 0) / itemsPerPage);

        for (let pageNumber = 0; pageNumber < pageCount; pageNumber++) {
            const page = queryClient.getQueryData<{ items: unknown[] }>(
                getPageQueryKey(pageNumber),
            );

            if (!page?.items || (pageNumber > 0 && isPageStale(pageNumber))) continue;

            page.items.forEach((item, offset) => {
                const index = pageNumber * itemsPerPage + offset;
                hydrated.dataMap.set(index, item);
                if (item && typeof item === 'object' && 'id' in (item as any)) {
                    hydrated.idToIndexMap.set(String((item as any).id), index);
                }
            });
            hydrated.pagesLoaded[pageNumber] = true;
            hydrated.pageUpdatedAt[pageNumber] =
                queryClient.getQueryState(getPageQueryKey(pageNumber))?.dataUpdatedAt ?? 0;
        }

        return hydrated;
    }, [getPageQueryKey, isPageStale, itemsPerPage, queryClient, totalItemCount]);

    const fetchPage = useCallback(
        async (pageNumber: number) => {
            if (isRandomSort) {
                const existingData =
                    queryClient.getQueryData<InfiniteLoaderCacheData>(dataQueryKey);
                if (existingData?.pagesLoaded?.[pageNumber]) {
                    lastFetchedPageRef.current = Math.max(lastFetchedPageRef.current, pageNumber);
                    return;
                }
            }

            const startIndex = pageNumber * itemsPerPage;
            const queryParams = {
                limit: itemsPerPage,
                startIndex,
                ...query,
            };

            const pageQueryKey = queryKeys[getListQueryKeyName(itemType)].list(
                serverId,
                queryParams,
            );

            const result = await queryClient.fetchQuery({
                gcTime: isRandomSort ? RANDOM_LIST_CACHE_TIME : LIST_GC_TIME,
                queryFn: async ({ signal }) => {
                    const result = await listQueryFn({
                        apiClientProps: { serverId, signal },
                        query: queryParams,
                    });

                    return result;
                },
                queryKey: pageQueryKey,
                staleTime: isRandomSort ? RANDOM_LIST_CACHE_TIME : LIST_STALE_TIME,
            });

            const pageUpdatedAt = queryClient.getQueryState(pageQueryKey)?.dataUpdatedAt ?? 0;

            // Update the query data with the fetched page
            queryClient.setQueryData(dataQueryKey, (oldData: InfiniteLoaderCacheData) => {
                const nextDataMap = new Map(oldData.dataMap);
                const nextIdToIndexMap = new Map(oldData.idToIndexMap);

                // There can be fewer now
                for (let index = startIndex; index < startIndex + itemsPerPage; index++) {
                    const id = String((nextDataMap.get(index) as undefined | { id?: string })?.id);
                    if (nextIdToIndexMap.get(id) === index) nextIdToIndexMap.delete(id);
                    nextDataMap.delete(index);
                }

                result.items.forEach((item, offset) => {
                    const index = startIndex + offset;
                    nextDataMap.set(index, item);
                    if (item && typeof item === 'object' && 'id' in (item as any)) {
                        const id = String((item as any).id);
                        nextIdToIndexMap.set(id, index);
                    }
                });

                return {
                    dataMap: nextDataMap,
                    idToIndexMap: nextIdToIndexMap,
                    pagesLoaded: { ...oldData.pagesLoaded, [pageNumber]: true },
                    pageUpdatedAt: { ...oldData.pageUpdatedAt, [pageNumber]: pageUpdatedAt },
                    version: oldData.version + 1,
                };
            });

            // Track the last fetched page
            lastFetchedPageRef.current = Math.max(lastFetchedPageRef.current, pageNumber);
        },
        [
            itemsPerPage,
            query,
            queryClient,
            serverId,
            dataQueryKey,
            listQueryFn,
            itemType,
            isRandomSort,
        ],
    );

    // Reset the loaded pages and refetch current page when the query changes
    useEffect(() => {
        const currentDataQueryKey = JSON.stringify(dataQueryKey);

        if (isRandomSort) {
            const existingData = queryClient.getQueryData<InfiniteLoaderCacheData | undefined>(
                dataQueryKey,
            );
            if (existingData?.dataMap && existingData.dataMap.size > 0) {
                previousDataQueryKeyRef.current = currentDataQueryKey;
                return;
            }
        }

        if (previousDataQueryKeyRef.current === currentDataQueryKey || isRefetchingRef.current) {
            return;
        }

        // Capture the current visible range before resetting
        const visibleRange = currentVisibleRangeRef.current;

        // Determine which page to fetch based on current visible range
        let pageToFetch = 0;
        if (visibleRange) {
            pageToFetch = Math.floor(visibleRange.startIndex / itemsPerPage);
        }

        // Cached pages render immediately; only refetch the visible page if it is stale
        if (!isRandomSort) {
            const hydrated = hydrateFromPageCache();

            if (hydrated.pagesLoaded[pageToFetch]) {
                previousDataQueryKeyRef.current = currentDataQueryKey;
                lastFetchedPageRef.current = Math.max(
                    -1,
                    ...Object.keys(hydrated.pagesLoaded).map(Number),
                );

                // Keep the existing rows only if every page matches the cached page data;
                // a page refreshed since (hover prefetch, background refetch) is re-copied
                const pagesKey = (data?: InfiniteLoaderCacheData) =>
                    JSON.stringify(data?.pageUpdatedAt ?? {});

                queryClient.setQueryData(
                    dataQueryKey,
                    (oldData: InfiniteLoaderCacheData | undefined) =>
                        oldData && pagesKey(oldData) === pagesKey(hydrated)
                            ? oldData
                            : { ...hydrated, version: (oldData?.version ?? 0) + 1 },
                );

                if (isPageStale(pageToFetch)) {
                    fetchPage(pageToFetch).catch(() => {});
                }

                return;
            }
        }

        previousDataQueryKeyRef.current = currentDataQueryKey;
        isRefetchingRef.current = true;

        // Invalidate and refetch the count query to trigger Suspense
        const countQueryKey = listCountQuery.queryKey;

        // Set refetching state and create a promise to suspend
        const refetchPromise = (async () => {
            try {
                // Reset the loaded pages
                queryClient.setQueryData(dataQueryKey, (oldData: any) => {
                    if (!oldData) return oldData;
                    return {
                        ...oldData,
                        dataMap: new Map(),
                        idToIndexMap: new Map(),
                        pagesLoaded: {},
                        pageUpdatedAt: {},
                        version: (oldData?.version ?? 0) + 1,
                    };
                });

                lastFetchedPageRef.current = -1;
                currentVisibleRangeRef.current = null;

                // Invalidate and wait for count query to refetch
                await queryClient.ensureQueryData({
                    queryKey: countQueryKey,
                });

                // Fetch the first page after count is refetched
                await fetchPage(pageToFetch);
            } finally {
                isRefetchingRef.current = false;
                refetchPromiseRef.current = null;
            }
        })();

        refetchPromiseRef.current = refetchPromise;

        refetchPromise.catch(() => {
            isRefetchingRef.current = false;
            refetchPromiseRef.current = null;
        });

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dataQueryKey, queryClient, fetchPage, itemsPerPage]);

    const { data } = useQuery<InfiniteLoaderCacheData>({
        enabled: false,
        // Hydrate synchronously on first render so cached pages never flash as skeletons
        initialData: isRandomSort ? getInitialData : hydrateFromPageCache,
        queryFn: () => {
            return getInitialData();
        },
        queryKey: dataQueryKey,
    });

    // Suspend if refetching
    if (isRefetchingRef.current && refetchPromiseRef.current) {
        throw refetchPromiseRef.current;
    }

    const onRangeChangedBase = useCallback(
        async (range: { startIndex: number; stopIndex: number }) => {
            // Track the current visible range
            currentVisibleRangeRef.current = range;

            const pageNumber = Math.floor(range.startIndex / itemsPerPage);

            const currentData = queryClient.getQueryData<{
                dataMap: Map<number, unknown>;
                pagesLoaded: Record<string, boolean>;
            }>(dataQueryKey);

            const startPageBoundary = pageNumber * itemsPerPage;
            const endPageBoundary = (pageNumber + 1) * itemsPerPage;

            const distanceFromStartBoundary = range.startIndex - startPageBoundary;
            const distanceToEndBoundary = endPageBoundary - range.stopIndex;

            const thresholdDistance = Math.floor(itemsPerPage * fetchThreshold);

            const isCurrentPageLoaded = currentData?.pagesLoaded[pageNumber] ?? false;

            // Pages in view, and the ones next to them once the current page is loaded
            const itemCount = totalItemCount ?? 0;
            const lastItem = Math.min(range.stopIndex, itemCount - 1);
            const lastPageNumber = Math.max(pageNumber, Math.floor(lastItem / itemsPerPage));
            const pages: number[] = [];
            for (let page = pageNumber; page <= lastPageNumber; page++) pages.push(page);
            if (isCurrentPageLoaded) {
                if (distanceFromStartBoundary <= thresholdDistance && pageNumber > 0) {
                    pages.push(pageNumber - 1);
                }
                if (
                    distanceToEndBoundary <= thresholdDistance &&
                    lastPageNumber === pageNumber &&
                    endPageBoundary < itemCount
                ) {
                    pages.push(pageNumber + 1);
                }
            }

            // Fetch those that are not loaded, or refetch them if their cached query went stale or
            // was invalidated (e.g. after a favorite, rating or scan) so rows never stay outdated
            const outdated = pages.filter(
                (page) => !currentData?.pagesLoaded[page] || (!isRandomSort && isPageStale(page)),
            );
            await Promise.all(outdated.map(fetchPage));
        },
        [
            itemsPerPage,
            fetchThreshold,
            queryClient,
            dataQueryKey,
            fetchPage,
            isPageStale,
            isRandomSort,
            totalItemCount,
        ],
    );

    const onRangeChanged = useMemo(
        () =>
            throttle(onRangeChangedBase, 150, {
                leading: true,
                trailing: true,
            }),
        [onRangeChangedBase],
    );

    const refreshMutation = useMutation({
        mutationFn: async (force?: boolean) => {
            // Invalidate all queries to ensure fresh data
            queryClient.invalidateQueries();

            // Reset the infinite list data
            const currentData = queryClient.getQueryData<{
                dataMap: Map<number, unknown>;
                pagesLoaded: Record<string, boolean>;
            }>(dataQueryKey);

            if (force || currentData) {
                // Reset data to initial state and clear all loaded pages
                await queryClient.setQueryData(dataQueryKey, (oldData: any) => {
                    if (!oldData) return getInitialData();
                    return {
                        ...oldData,
                        dataMap: new Map(),
                        idToIndexMap: new Map(),
                        pagesLoaded: {},
                        pageUpdatedAt: {},
                        version: (oldData?.version ?? 0) + 1,
                    };
                });
                lastFetchedPageRef.current = -1;
            }

            // Add a delay to make the refresh visually clear
            // await new Promise((resolve) => setTimeout(resolve, 150));

            // Determine which page to refetch based on current visible range
            let pageToFetch = 0;
            if (currentVisibleRangeRef.current) {
                // Calculate the page from the current visible range
                pageToFetch = Math.floor(currentVisibleRangeRef.current.startIndex / itemsPerPage);
            } else if (lastFetchedPageRef.current >= 0) {
                // Fallback to last fetched page if no visible range is tracked
                pageToFetch = lastFetchedPageRef.current;
            }

            // Refetch the current page
            await fetchPage(pageToFetch);

            // Trigger range changed to ensure adjacent pages are prefetched if needed
            const startIndex = pageToFetch * itemsPerPage;
            const stopIndex = Math.min((pageToFetch + 1) * itemsPerPage, totalItemCount);

            await onRangeChangedBase({
                startIndex,
                stopIndex,
            });
        },
        mutationKey: getListRefreshMutationKey(eventKey),
    });

    const refreshMutationRef = useRef(refreshMutation);
    refreshMutationRef.current = refreshMutation;

    const refresh = useCallback(
        async (force?: boolean) => refreshMutationRef.current.mutateAsync(force),
        [],
    );

    const updateItems = useCallback(
        (indexes: number[], value: object) => {
            queryClient.setQueryData(dataQueryKey, (prev: InfiniteLoaderCacheData) => {
                const nextDataMap = new Map(prev.dataMap);

                indexes.forEach((index) => {
                    const existing = nextDataMap.get(index);
                    if (!existing || typeof existing !== 'object') {
                        return;
                    }
                    nextDataMap.set(index, { ...(existing as any), ...(value as any) });
                });

                return {
                    ...prev,
                    dataMap: nextDataMap,
                    version: prev.version + 1,
                };
            });
        },
        [queryClient, dataQueryKey],
    );

    useEffect(() => {
        const handleRefresh = (payload: { key: string }) => {
            if (!eventKey || eventKey !== payload.key) {
                return;
            }

            refreshMutationRef.current.mutate(true);
        };

        eventEmitter.on('ITEM_LIST_REFRESH', handleRefresh);

        return () => {
            eventEmitter.off('ITEM_LIST_REFRESH', handleRefresh);
        };
    }, [eventKey]);

    // Rows on screen are replaced in place. The others are stale and follow when they come into view.
    useEffect(() => {
        const handleLibraryChange = (payload: LibraryChangeEventPayload) => {
            const range = currentVisibleRangeRef.current;
            if (payload.serverId === serverId && range) onRangeChangedBase(range).catch(() => {});
        };

        eventEmitter.on('LIBRARY_CHANGE', handleLibraryChange);

        return () => {
            eventEmitter.off('LIBRARY_CHANGE', handleLibraryChange);
        };
    }, [onRangeChangedBase, serverId]);

    useEffect(() => {
        const handleFavorite = (payload: UserFavoriteEventPayload) => {
            if (payload.itemType !== itemType || payload.serverId !== serverId) {
                return;
            }

            const dataIndexes = payload.id
                .map((id: string) => (data as any).idToIndexMap?.get(id))
                .filter((idx): idx is number => typeof idx === 'number');

            if (dataIndexes.length === 0) {
                return;
            }

            return updateItems(dataIndexes, { userFavorite: payload.favorite });
        };

        const handleRating = (payload: UserRatingEventPayload) => {
            if (payload.itemType !== itemType || payload.serverId !== serverId) {
                return;
            }

            const dataIndexes = payload.id
                .map((id: string) => (data as any).idToIndexMap?.get(id))
                .filter((idx): idx is number => typeof idx === 'number');

            if (dataIndexes.length === 0) {
                return;
            }

            return updateItems(dataIndexes, { userRating: payload.rating });
        };

        eventEmitter.on('USER_FAVORITE', handleFavorite);
        eventEmitter.on('USER_RATING', handleRating);

        return () => {
            eventEmitter.off('USER_FAVORITE', handleFavorite);
            eventEmitter.off('USER_RATING', handleRating);
        };
    }, [data, eventKey, itemType, serverId, updateItems]);

    const itemCount = totalItemCount ?? 0;

    const getItem = useCallback(
        (index: number) => {
            return (data as any).dataMap?.get(index);
        },
        [data],
    );

    const getItemIndex = useCallback(
        (id: string) => {
            return (data as any).idToIndexMap?.get(id);
        },
        [data],
    );

    const loadedItems = useMemo(() => {
        const map: Map<number, unknown> | undefined = (data as any).dataMap;
        if (!map || map.size === 0) return [];
        return Array.from(map.entries())
            .filter(([index]) => index < itemCount)
            .sort(([a], [b]) => a - b)
            .map(([, v]) => v);
    }, [data, itemCount]);

    const getLoadedItems = useCallback(() => {
        const cacheData = queryClient.getQueryData<InfiniteLoaderCacheData>(dataQueryKey);
        const map = cacheData?.dataMap;
        if (!map || map.size === 0) return [];
        return Array.from(map.entries())
            .filter(([index]) => index < itemCount)
            .sort(([a], [b]) => a - b)
            .map(([, v]) => v);
    }, [dataQueryKey, itemCount, queryClient]);

    return {
        dataVersion: (data as any).version ?? 0,
        getItem,
        getItemIndex,
        getLoadedItems,
        itemCount,
        loadedItems,
        onRangeChanged,
        refresh,
        updateItems,
    };
};

export const parseListCountQuery = (query: any) => {
    return {
        ...query,
        limit: 1,
        startIndex: 0,
    };
};
