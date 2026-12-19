import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import {
    ALBUM_SORTS,
    AlbumSortKey,
    albumSortKeys,
    getAlbumSort,
    setAlbumSort,
} from '/@/renderer/features/albums/api/album-api';
import { WalnutAlbumGrid } from '/@/renderer/features/albums/components/walnut-album-grid';
import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { usePageHistory } from '/@/renderer/router/page-history';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { GenreListSort, ServerType, SortOrder } from '/@/shared/types/domain-types';

const GenreDetailRoute = () => {
    const { t } = useTranslation();
    const { genreId } = useParams() as { genreId: string };
    const server = useCurrentServer();
    const serverId = useCurrentServerId() ?? '';
    const scrollRef = useRef<HTMLDivElement>(null);
    const [storedSort, setSort] = useState(() => getAlbumSort(server?.type));
    const sortKeys = albumSortKeys(server?.type);
    // Subsonic's getAlbumList2 byGenre has no sort parameter
    const canSort = server?.type !== ServerType.SUBSONIC;
    // A sort persisted on another server (or random on Subsonic) must not suppress pagination
    const sort = canSort && sortKeys.includes(storedSort) ? storedSort : 'recentlyAdded';

    // Same key as the Genres list, so the name usually comes from cache
    const genres = useQuery(
        genresQueries.list({
            query: {
                limit: -1,
                sortBy: GenreListSort.NAME,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            },
            serverId,
        }),
    );
    // Subsonic uses the genre name as its id
    const fallbackName =
        server?.type === ServerType.SUBSONIC ? genreId : t('entity.genre', { count: 1 });
    const name = genres.data?.items.find((genre) => genre.id === genreId)?.name;
    usePageHistory(name ?? fallbackName);

    const filters = useMemo(() => ({ genreIds: [genreId] }), [genreId]);

    const changeSort = (next: AlbumSortKey) => {
        setSort(next);
        setAlbumSort(next);
    };

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader ref={scrollRef}>
                <div className={clsx(walnut.page, walnut.pageWide)}>
                    <div className={walnut.crumb}>
                        <Link to={AppRoute.LIBRARY_GENRES}>
                            <Icon icon="arrowLeftS" size={15} />
                            {t('page.genreList.title')}
                        </Link>
                    </div>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.title}>
                            {name ?? (genres.isPending ? ' ' : fallbackName)}
                        </h1>
                        {canSort && (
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
                        )}
                    </div>
                    <WalnutAlbumGrid
                        filters={filters}
                        key={`${serverId}:${canSort ? sort : ''}:${genreId}`}
                        scrollRef={scrollRef}
                        serverId={serverId}
                        sort={sort}
                    />
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const GenreDetailRouteWithBoundary = () => (
    <PageErrorBoundary>
        <GenreDetailRoute />
    </PageErrorBoundary>
);

export default GenreDetailRouteWithBoundary;
