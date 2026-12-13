import { useQueries, UseQueryResult } from '@tanstack/react-query';
import clsx from 'clsx';
import { RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import styles from './album-artist-list-route.module.css';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import {
    ARTIST_PAGE_SIZE,
    ARTIST_SORTS,
    artistPageQuery,
    ArtistSortKey,
    artistSortKeys,
    artistsQueries,
    getArtistSort,
    setArtistSort,
} from '/@/renderer/features/artists/api/artists-api';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useLibraryFavorites } from '/@/renderer/features/shared/components/walnut/use-library-favorites';
import {
    WalnutArtistTile,
    WalnutTileSkeleton,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { sortAlbumArtistList } from '/@/shared/api/utils';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { AlbumArtist, AlbumArtistListResponse, ServerType } from '/@/shared/types/domain-types';

interface ArtistGridProps {
    favorite?: boolean;
    fetchAll: boolean;
    scrollRef: RefObject<HTMLDivElement | null>;
    searchTerm?: string;
    serverId: string;
    sort: ArtistSortKey;
}

const SKELETONS = Array.from({ length: 12 }, (_, i) => <WalnutTileSkeleton key={i} round />);

const combine = (results: UseQueryResult<AlbumArtistListResponse>[]) => {
    // A refetched page can overlap its neighbour, so keep the first copy of each artist
    const byId = new Map<string, AlbumArtist>();
    let lastPage = results[0]?.data;
    let lastAdded = 0;
    results.forEach(({ data }) => {
        if (!data) return;
        const before = byId.size;
        data.items.forEach((artist) => {
            if (!byId.has(artist.id)) byId.set(artist.id, artist);
        });
        lastPage = data;
        lastAdded = byId.size - before;
    });
    // Stop on a short page, a page of repeats (servers that ignore the offset), or the total
    const total = lastPage?.totalRecordCount;
    const items = [...byId.values()];
    return {
        hasMore:
            lastPage?.items.length === ARTIST_PAGE_SIZE &&
            lastAdded > 0 &&
            (total == null || total <= 0 || byId.size < total),
        // Background refetches of loaded pages must not flash skeletons
        isFetching: results.some((result) => result.isFetching && !result.data),
        isLoading: results[0]?.isLoading ?? true,
        items,
        retry: results.find((result) => result.isError)?.refetch,
    };
};

const ArtistGrid = ({
    favorite,
    fetchAll,
    scrollRef,
    searchTerm,
    serverId,
    sort,
}: ArtistGridProps) => {
    const { t } = useTranslation();
    const [pages, setPages] = useState(1);
    const sentinelRef = useRef<HTMLDivElement>(null);

    // Subsonic returns its whole artist index on every call, so fetch it once and reveal pages
    const queryCount = fetchAll ? 1 : pages;
    const queries = useMemo(
        () =>
            fetchAll
                ? [
                      artistsQueries.albumArtistList({
                          query: {
                              ...artistPageQuery('name', 0, searchTerm, favorite),
                              limit: undefined,
                          },
                          serverId,
                      }),
                  ]
                : Array.from({ length: queryCount }, (_, page) =>
                      artistsQueries.albumArtistList({
                          query: artistPageQuery(sort, page, searchTerm, favorite),
                          serverId,
                      }),
                  ),
        [favorite, fetchAll, queryCount, searchTerm, serverId, sort],
    );

    // Plain list keys (not infinite) so optimistic favorite updates reach every page
    const paged = useQueries({
        combine,
        queries,
    });

    const shown = pages * ARTIST_PAGE_SIZE;
    const sorted = useMemo(() => {
        if (!fetchAll || sort === 'name') return paged.items;
        const { sortBy, sortOrder } = ARTIST_SORTS[sort];
        return sortAlbumArtistList(paged.items, sortBy, sortOrder);
    }, [fetchAll, sort, paged.items]);
    const items = fetchAll ? sorted.slice(0, shown) : sorted;
    const hasMore = fetchAll ? paged.items.length > shown : paged.hasMore;
    const canLoadMore = hasMore && !paged.isFetching && !paged.retry;

    // Loads the next page while the end of the grid is still a screen away
    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!canLoadMore || !sentinel) return undefined;

        const observer = new IntersectionObserver(
            ([entry]) => entry.isIntersecting && setPages((p) => p + 1),
            { root: scrollRef.current, rootMargin: '0px 0px 800px 0px' },
        );
        observer.observe(sentinel);
        return () => observer.disconnect();
        // pages: re-observe so a sentinel still in range after a local reveal fires again
    }, [canLoadMore, pages, scrollRef]);

    if (paged.isLoading) return <div className={walnut.artistGrid}>{SKELETONS}</div>;

    if (!paged.items.length && !paged.retry) {
        return (
            <p className={walnut.empty}>
                {t(
                    favorite && !searchTerm
                        ? 'page.favorites.emptyArtists'
                        : 'page.albumArtistList.empty',
                )}
            </p>
        );
    }

    return (
        <>
            <div className={walnut.artistGrid}>
                {items.map((artist) => (
                    <div className={styles.item} key={artist.id}>
                        <WalnutArtistTile artist={artist} />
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
            ) : (
                hasMore && (
                    <div className={walnut.more}>
                        <button
                            className={walnut.moreButton}
                            disabled={paged.isFetching}
                            onClick={() => setPages((p) => p + 1)}
                            type="button"
                        >
                            {t('page.albumArtistList.loadMore')}
                        </button>
                    </div>
                )
            )}
        </>
    );
};

const AlbumArtistListRoute = () => {
    const { t } = useTranslation();
    const [searchParams] = useSearchParams();
    const searchTerm = searchParams.get(FILTER_KEYS.SHARED.SEARCH_TERM) || undefined;
    const { favorite, favoriteButton } = useLibraryFavorites();
    const server = useCurrentServer();
    const serverId = useCurrentServerId() ?? '';
    const scrollRef = useRef<HTMLDivElement>(null);
    const [storedSort, setSort] = useState(() => getArtistSort(server?.type));
    const sortKeys = artistSortKeys(server?.type);
    // A sort persisted on another server may not exist on this one
    const sort = sortKeys.includes(storedSort) ? storedSort : 'name';

    const changeSort = (next: ArtistSortKey) => {
        setSort(next);
        setArtistSort(next);
    };

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader ref={scrollRef}>
                <div className={clsx(walnut.page, walnut.pageWide)}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.title}>{t('entity.artist', { count: 2 })}</h1>
                        <div className={walnut.controls}>
                            {favoriteButton}
                            {sortKeys.length > 1 && (
                                <DropdownMenu position="bottom-end">
                                    <DropdownMenu.Target>
                                        <button
                                            aria-label={`${t('common.sort')}: ${t(ARTIST_SORTS[sort].label)}`}
                                            className={walnut.sort}
                                            type="button"
                                        >
                                            {t(ARTIST_SORTS[sort].label)}
                                            <Icon icon="arrowDownS" size={17} />
                                        </button>
                                    </DropdownMenu.Target>
                                    <DropdownMenu.Dropdown>
                                        {sortKeys.map((key) => (
                                            <DropdownMenu.Item
                                                isSelected={key === sort}
                                                key={key}
                                                onClick={() => changeSort(key)}
                                            >
                                                {t(ARTIST_SORTS[key].label)}
                                            </DropdownMenu.Item>
                                        ))}
                                    </DropdownMenu.Dropdown>
                                </DropdownMenu>
                            )}
                        </div>
                    </div>
                    <ArtistGrid
                        favorite={favorite}
                        fetchAll={server?.type === ServerType.SUBSONIC}
                        key={`${serverId}:${sort}:${searchTerm}:${favorite}`}
                        scrollRef={scrollRef}
                        searchTerm={searchTerm}
                        serverId={serverId}
                        sort={sort}
                    />
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const AlbumArtistListRouteWithBoundary = () => (
    <PageErrorBoundary>
        <AlbumArtistListRoute />
    </PageErrorBoundary>
);

export default AlbumArtistListRouteWithBoundary;
