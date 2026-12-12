import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, Link, useParams, useSearchParams } from 'react-router';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import {
    ALBUM_SORTS,
    AlbumSortKey,
    albumSortKeys,
    getAlbumSort,
    setAlbumSort,
} from '/@/renderer/features/albums/api/album-api';
import { WalnutAlbumGrid } from '/@/renderer/features/albums/components/walnut-album-grid';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { AlbumListQuery } from '/@/shared/types/domain-types';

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
                    <WalnutAlbumGrid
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
