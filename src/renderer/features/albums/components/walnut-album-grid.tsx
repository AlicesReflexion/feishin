import { useQueries, UseQueryResult } from '@tanstack/react-query';
import { RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './walnut-album-grid.module.css';

import {
    ALBUM_PAGE_SIZE,
    ALBUM_SORTS,
    albumPageQuery,
    albumQueries,
    AlbumSortKey,
} from '/@/renderer/features/albums/api/album-api';
import {
    gridObserverOptions,
    WalnutAlbumTile,
    WalnutTileSkeleton,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { sortAlbumList } from '/@/shared/api/utils';
import { Album, AlbumListQuery, AlbumListResponse } from '/@/shared/types/domain-types';

interface WalnutAlbumGridProps {
    fetchAll?: boolean;
    filters: Partial<AlbumListQuery>;
    scrollRef: RefObject<HTMLDivElement | null>;
    serverId: string;
    sort: AlbumSortKey;
}

const SKELETONS = Array.from({ length: 12 }, (_, i) => <WalnutTileSkeleton key={i} />);

// Module-level combine keeps a stable identity so useQueries skips re-running on unrelated renders
const combineAlbumPages = (results: UseQueryResult<AlbumListResponse>[]) => {
    // A refetched page can overlap its neighbour, so keep the first copy of each album
    const byId = new Map<string, Album>();
    let lastPage = results[0]?.data;
    let lastAdded = 0;
    results.forEach(({ data }) => {
        if (!data) return;
        const before = byId.size;
        data.items.forEach((album) => {
            if (!byId.has(album.id)) byId.set(album.id, album);
        });
        lastPage = data;
        lastAdded = byId.size - before;
    });
    // Stop on a short page, a page of repeats (servers that ignore the offset), or the total
    const total = lastPage?.totalRecordCount;
    return {
        hasMore:
            lastPage?.items.length === ALBUM_PAGE_SIZE &&
            lastAdded > 0 &&
            (total == null || total <= 0 || byId.size < total),
        // Background refetches of loaded pages must not flash skeletons
        isFetching: results.some((result) => result.isFetching && !result.data),
        isLoading: results[0]?.isLoading ?? true,
        isRefetching: results[0]?.isFetching ?? false,
        items: [...byId.values()],
        refresh: results[0]?.refetch,
        retry: results.find((result) => result.isError)?.refetch,
    };
};

// Paged album grid; key it on every input so a new filter or sort starts from page one
export const WalnutAlbumGrid = ({
    fetchAll,
    filters,
    scrollRef,
    serverId,
    sort,
}: WalnutAlbumGridProps) => {
    const { t } = useTranslation();
    const [pages, setPages] = useState(1);
    const sentinelRef = useRef<HTMLDivElement>(null);
    const isRandom = sort === 'random';

    // Subsonic returns all starred albums in one response. Reveal them in pages locally.
    const local = fetchAll && !isRandom;
    const queryCount = local || isRandom ? 1 : pages;
    const querySort = local ? 'title' : sort;

    // Random sort reshuffles on every request, so keep one bounded batch with an explicit Refresh
    const queries = useMemo(
        () =>
            isRandom
                ? [
                      {
                          ...albumQueries.list({
                              query: albumPageQuery(querySort, 0, filters),
                              serverId,
                          }),
                          refetchOnWindowFocus: false,
                          staleTime: Infinity,
                      },
                  ]
                : local
                  ? [
                        albumQueries.list({
                            query: { ...albumPageQuery(querySort, 0, filters), limit: undefined },
                            serverId,
                        }),
                    ]
                  : Array.from({ length: queryCount }, (_, page) =>
                        albumQueries.list({
                            query: albumPageQuery(querySort, page, filters),
                            serverId,
                        }),
                    ),
        [filters, isRandom, local, queryCount, serverId, querySort],
    );

    // Plain list keys (not infinite) so optimistic favorite updates reach every page
    const paged = useQueries({
        combine: combineAlbumPages,
        queries,
    });

    const shown = pages * ALBUM_PAGE_SIZE;
    const sorted = useMemo(() => {
        if (!local || querySort === sort) return paged.items;
        const { sortBy, sortOrder } = ALBUM_SORTS[sort];
        return sortAlbumList(paged.items, sortBy, sortOrder);
    }, [local, paged.items, querySort, sort]);
    const items = local ? sorted.slice(0, shown) : sorted;
    const hasMore = local ? paged.items.length > shown : !isRandom && paged.hasMore;
    const canLoadMore = hasMore && !paged.isFetching && !paged.retry;

    // Loads the next page while the end of the grid is still a screen away
    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!canLoadMore || !sentinel) return undefined;

        const observer = new IntersectionObserver(
            ([entry]) => entry.isIntersecting && setPages((p) => p + 1),
            gridObserverOptions(scrollRef.current),
        );
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [canLoadMore, pages, scrollRef]);

    if (paged.isLoading) return <div className={walnut.albumGrid}>{SKELETONS}</div>;

    if (!paged.items.length && !paged.retry) {
        return (
            <p className={walnut.empty}>
                {t(
                    filters.favorite && !filters.searchTerm
                        ? 'page.favorites.emptyAlbums'
                        : 'page.albumList.empty',
                )}
            </p>
        );
    }

    return (
        <>
            <div className={walnut.albumGrid}>
                {items.map((album) => (
                    <div className={styles.item} key={album.id}>
                        <WalnutAlbumTile album={album} />
                    </div>
                ))}
                {paged.isFetching && SKELETONS.slice(0, 4)}
            </div>
            <div ref={sentinelRef} />
            {paged.retry ? (
                <div className={walnut.more}>
                    <span className={walnut.error}>{t('error.genericError')}</span>
                    <button
                        className={walnut.moreButton}
                        onClick={() => paged.retry?.()}
                        type="button"
                    >
                        {t('common.retry')}
                    </button>
                </div>
            ) : isRandom ? (
                <div className={walnut.more}>
                    <button
                        className={walnut.moreButton}
                        disabled={paged.isRefetching}
                        onClick={() => paged.refresh?.()}
                        type="button"
                    >
                        {t('common.refresh')}
                    </button>
                </div>
            ) : (
                hasMore && (
                    <div className={walnut.more}>
                        <button
                            className={walnut.moreButton}
                            disabled={paged.isFetching}
                            onClick={() => setPages((p) => p + 1)}
                            type="button"
                        >
                            {t('page.albumList.loadMore')}
                        </button>
                    </div>
                )
            )}
        </>
    );
};
