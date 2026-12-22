import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, Link, useParams, useSearchParams } from 'react-router';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import {
    ALBUM_SORTS,
    albumPageQuery,
    albumQueries,
    AlbumSortKey,
    albumSortKeys,
    getAlbumSort,
    setAlbumSort,
} from '/@/renderer/features/albums/api/album-api';
import { WalnutAlbumGrid } from '/@/renderer/features/albums/components/walnut-album-grid';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useLibraryFavorites } from '/@/renderer/features/shared/components/walnut/use-library-favorites';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import { usePageHistory } from '/@/renderer/router/page-history';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { AlbumListQuery, ServerType } from '/@/shared/types/domain-types';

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
    usePageHistory(
        artist.data ? t('page.albumList.artistAlbums', { artist: artist.data.name }) : undefined,
    );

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
    const [searchParams, setSearchParams] = useSearchParams();
    const searchTerm = searchParams.get(FILTER_KEYS.SHARED.SEARCH_TERM) || undefined;
    const sortParam = searchParams.get('sort') as AlbumSortKey | null;
    const server = useCurrentServer();
    const serverId = useCurrentServerId() ?? '';
    const scrollRef = useRef<HTMLDivElement>(null);
    const [storedSort, setSort] = useState(() => getAlbumSort(server?.type));
    const resolvedArtistId = albumArtistId ?? artistId;
    const { favorite, favoriteButton } = useLibraryFavorites(!resolvedArtistId && !genreId);
    // Subsonic search/genre/artist album endpoints ignore sortBy, so don't disable pagination via random
    const isSubsonicFiltered =
        server?.type === ServerType.SUBSONIC &&
        Boolean((searchTerm && !favorite) || genreId || resolvedArtistId);
    // Subsonic starred albums don't include a last-played date.
    const sortKeys = albumSortKeys(server?.type).filter((key) => {
        if (isSubsonicFiltered && key === 'random') return false;
        return !(favorite && server?.type === ServerType.SUBSONIC && key === 'recentlyPlayed');
    });
    // A sort from the URL overrides the saved default without clobbering it;
    // a sort persisted on another server may not exist on this one
    const urlSort = sortParam && sortKeys.includes(sortParam) ? sortParam : null;
    const sort = urlSort ?? (sortKeys.includes(storedSort) ? storedSort : 'recentlyAdded');

    const filters = useMemo<Partial<AlbumListQuery>>(() => {
        if (resolvedArtistId) return { artistIds: [resolvedArtistId], searchTerm };
        if (genreId) return { genreIds: [genreId], searchTerm };
        return { favorite, searchTerm };
    }, [favorite, resolvedArtistId, genreId, searchTerm]);

    // One fixed sort, so changing the order never counts again
    const { data: total } = useQuery({
        ...albumQueries.listCount({ query: albumPageQuery('title', 0, filters), serverId }),
        enabled: !!serverId,
        ...(favorite && { staleTime: 0 }),
    });

    const changeSort = (next: AlbumSortKey) => {
        setSort(next);
        setAlbumSort(next);
        if (searchParams.has('sort')) {
            const updated = new URLSearchParams(searchParams);
            updated.delete('sort');
            setSearchParams(updated, { replace: true });
        }
    };

    return (
        <AnimatedPage className={walnut.printed}>
            <NativeScrollArea noHeader ref={scrollRef}>
                <div className={clsx(walnut.page, walnut.pageWide)}>
                    {(resolvedArtistId || genreId) && (
                        <Crumb
                            albumArtistId={albumArtistId}
                            artistId={artistId}
                            serverId={serverId}
                        />
                    )}
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.printTitle}>
                            {t('page.albumList.title')}
                            {!!total && (
                                <span className={walnut.total}> {total.toLocaleString()}</span>
                            )}
                        </h1>
                        <div className={walnut.controls}>
                            {favoriteButton}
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
                    </div>
                    <WalnutAlbumGrid
                        fetchAll={
                            server?.type === ServerType.SUBSONIC &&
                            !!(favorite || (resolvedArtistId && !searchTerm))
                        }
                        filters={filters}
                        key={`${serverId}:${sort}:${resolvedArtistId}:${genreId}:${searchTerm}:${favorite}`}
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
