import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { RefObject, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { GridPageQuery } from '/@/renderer/components/item-list/helpers/use-infinite-grid';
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
import { WalnutArtistTile } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutGrid } from '/@/renderer/features/shared/components/walnut/walnut-grid';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { FILTER_KEYS, isVariousArtists } from '/@/renderer/features/shared/utils';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { sortAlbumArtistList } from '/@/shared/api/utils';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { AlbumArtist, ServerType } from '/@/shared/types/domain-types';

interface ArtistGridProps {
    favorite?: boolean;
    fetchAll: boolean;
    scrollRef: RefObject<HTMLDivElement | null>;
    searchTerm?: string;
    serverId: string;
    sort: ArtistSortKey;
}

const hideCompilationArtist = (artist: AlbumArtist) => isVariousArtists(artist.name);

const ArtistGrid = ({
    favorite,
    fetchAll,
    scrollRef,
    searchTerm,
    serverId,
    sort,
}: ArtistGridProps) => {
    const { t } = useTranslation();
    const { sortBy, sortOrder } = ARTIST_SORTS[sort];
    const pageQuery = useCallback<GridPageQuery<AlbumArtist>>(
        (page) => {
            const query = artistPageQuery(fetchAll ? 'name' : sort, page, searchTerm, favorite);
            return {
                ...artistsQueries.albumArtistList({
                    query: fetchAll ? { ...query, limit: undefined } : query,
                    serverId,
                }),
                ...(fetchAll &&
                    sort !== 'name' && {
                        select: (data) => ({
                            ...data,
                            items: sortAlbumArtistList(data.items, sortBy, sortOrder),
                        }),
                    }),
            };
        },
        [favorite, fetchAll, searchTerm, serverId, sort, sortBy, sortOrder],
    );

    return (
        <WalnutGrid<AlbumArtist>
            empty={t(
                favorite && !searchTerm
                    ? 'page.favorites.emptyArtists'
                    : 'page.albumArtistList.empty',
            )}
            hide={hideCompilationArtist}
            identity={serverId + ':' + sort}
            pageQuery={pageQuery}
            pageSize={ARTIST_PAGE_SIZE}
            render={(artist) => <WalnutArtistTile artist={artist} showCount />}
            round
            scrollRef={scrollRef}
            single={fetchAll}
        />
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

    // Subsonic already loads every artist for the grid, so count that list instead of asking again
    const isSubsonic = server?.type === ServerType.SUBSONIC;
    const query = artistPageQuery('name', 0, searchTerm, favorite);
    const loaded = useQuery({
        ...artistsQueries.albumArtistList({ query: { ...query, limit: undefined }, serverId }),
        enabled: isSubsonic,
        select: (data) => data.items.filter((artist) => !hideCompilationArtist(artist)).length,
    });
    // ponytail: includes Various Artists, which the grid hides; look it up if the 1 ever matters
    const counted = useQuery({
        ...artistsQueries.albumArtistListCount({ query, serverId }),
        enabled: !!server && !isSubsonic,
        ...(favorite && { staleTime: 0 }),
    });
    const total = isSubsonic ? loaded.data : counted.data;

    const changeSort = (next: ArtistSortKey) => {
        setSort(next);
        setArtistSort(next);
    };

    return (
        <AnimatedPage className={walnut.printed}>
            <NativeScrollArea noHeader ref={scrollRef}>
                <div className={clsx(walnut.page, walnut.pageWide)}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.printTitle}>
                            {t('entity.artist', { count: 2 })}
                            {!!total && (
                                <span className={walnut.total}> {total.toLocaleString()}</span>
                            )}
                        </h1>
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
                        fetchAll={isSubsonic}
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
