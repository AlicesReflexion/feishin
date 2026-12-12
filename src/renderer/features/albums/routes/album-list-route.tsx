import { useQueries, useQuery } from '@tanstack/react-query';
import { RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, Link, useParams, useSearchParams } from 'react-router';

import styles from './album-list-route.module.css';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import {
    ALBUM_PAGE_SIZE,
    ALBUM_SORTS,
    albumPageQuery,
    albumQueries,
    AlbumSortKey,
    albumSortKeys,
    getAlbumSort,
    setAlbumSort,
} from '/@/renderer/features/albums/api/album-api';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    artistPath,
    WalnutAlbumTile,
    WalnutTileSkeleton,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { Album, AlbumListQuery } from '/@/shared/types/domain-types';

interface AlbumGridProps {
    filters: Partial<AlbumListQuery>;
    scrollRef: RefObject<HTMLDivElement | null>;
    serverId: string;
    sort: AlbumSortKey;
}

const SKELETONS = Array.from({ length: 12 }, (_, i) => <WalnutTileSkeleton key={i} />);

const AlbumGrid = ({ filters, scrollRef, serverId, sort }: AlbumGridProps) => {
    const { t } = useTranslation();
    const [pages, setPages] = useState(1);
    const sentinelRef = useRef<HTMLDivElement>(null);

    // Plain list keys (not infinite) so optimistic favorite updates reach every page
    const paged = useQueries({
        combine: (results) => {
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
                isFetching: results.some((result) => result.isFetching),
                isLoading: results[0]?.isLoading ?? true,
                items: [...byId.values()],
                retry: results.find((result) => result.isError)?.refetch,
            };
        },
        queries: Array.from({ length: pages }, (_, page) =>
            albumQueries.list({ query: albumPageQuery(sort, page, filters), serverId }),
        ),
    });

    const canLoadMore = paged.hasMore && !paged.isFetching && !paged.retry;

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
    }, [canLoadMore, scrollRef]);

    if (paged.isLoading) return <div className={walnut.albumGrid}>{SKELETONS}</div>;

    if (!paged.items.length && !paged.retry) {
        return <p className={walnut.empty}>{t('page.albumList.empty')}</p>;
    }

    return (
        <>
            <div className={walnut.albumGrid}>
                {paged.items.map((album) => (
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
            ) : (
                paged.hasMore && (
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

interface CrumbProps {
    albumArtistId?: string;
    artistId?: string;
    serverId: string;
}

const Crumb = ({ albumArtistId, artistId, serverId }: CrumbProps) => {
    const { t } = useTranslation();
    const id = albumArtistId ?? artistId;
    const artist = useQuery({
        ...artistsQueries.albumArtistDetail({ query: { id: id ?? '' }, serverId }),
        enabled: !!id,
    });

    return (
        <div className={walnut.crumb}>
            {id ? (
                <Link
                    to={
                        albumArtistId
                            ? artistPath(albumArtistId)
                            : generatePath(AppRoute.LIBRARY_ARTISTS_DETAIL, { artistId: id })
                    }
                >
                    <Icon icon="arrowLeftS" size={15} />
                    {artist.data?.name ?? t('entity.albumArtist', { count: 1 })}
                </Link>
            ) : (
                <Link to={AppRoute.LIBRARY_GENRES}>
                    <Icon icon="arrowLeftS" size={15} />
                    {t('page.genreList.title')}
                </Link>
            )}
        </div>
    );
};

const AlbumListRoute = () => {
    const { t } = useTranslation();
    const { albumArtistId, artistId, genreId } = useParams();
    const [searchParams] = useSearchParams();
    const searchTerm = searchParams.get(FILTER_KEYS.SHARED.SEARCH_TERM) || undefined;
    const server = useCurrentServer();
    const serverId = useCurrentServerId() ?? '';
    const scrollRef = useRef<HTMLDivElement>(null);
    const [storedSort, setSort] = useState(() => getAlbumSort(server?.type));
    const sortKeys = albumSortKeys(server?.type);
    // A sort persisted on another server may not exist on this one
    const sort = sortKeys.includes(storedSort) ? storedSort : 'recentlyAdded';
    const resolvedArtistId = albumArtistId ?? artistId;

    const filters = useMemo<Partial<AlbumListQuery>>(() => {
        if (resolvedArtistId) return { artistIds: [resolvedArtistId], searchTerm };
        if (genreId) return { genreIds: [genreId], searchTerm };
        return { searchTerm };
    }, [resolvedArtistId, genreId, searchTerm]);

    const changeSort = (next: AlbumSortKey) => {
        setSort(next);
        setAlbumSort(next);
    };

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader ref={scrollRef}>
                <div className={walnut.page}>
                    {(resolvedArtistId || genreId) && (
                        <Crumb
                            albumArtistId={albumArtistId}
                            artistId={artistId}
                            serverId={serverId}
                        />
                    )}
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.title}>{t('page.albumList.title')}</h1>
                        <DropdownMenu position="bottom-end">
                            <DropdownMenu.Target>
                                <button
                                    aria-label={`${t('common.sort')}: ${t(ALBUM_SORTS[sort].label)}`}
                                    className={walnut.sort}
                                    type="button"
                                >
                                    {t(ALBUM_SORTS[sort].label)}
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
                                        {t(ALBUM_SORTS[key].label)}
                                    </DropdownMenu.Item>
                                ))}
                            </DropdownMenu.Dropdown>
                        </DropdownMenu>
                    </div>
                    <AlbumGrid
                        filters={filters}
                        key={`${serverId}:${sort}:${resolvedArtistId}:${genreId}:${searchTerm}`}
                        scrollRef={scrollRef}
                        serverId={serverId}
                        sort={sort}
                    />
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const AlbumListRouteWithBoundary = () => (
    <PageErrorBoundary>
        <AlbumListRoute />
    </PageErrorBoundary>
);

export default AlbumListRouteWithBoundary;
