import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { WalnutAlbumGrid } from '/@/renderer/features/albums/components/walnut-album-grid';
import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { usePageHistory } from '/@/renderer/router/page-history';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { Icon } from '/@/shared/components/icon/icon';
import { GenreListSort, SortOrder } from '/@/shared/types/domain-types';

const GenreDetailRoute = () => {
    const { t } = useTranslation();
    const { genreId } = useParams() as { genreId: string };
    const serverId = useCurrentServerId() ?? '';
    const scrollRef = useRef<HTMLDivElement>(null);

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
    const name = genres.data?.items.find((genre) => genre.id === genreId)?.name;
    // The genre name is also its id
    usePageHistory(name ?? genreId);

    const filters = useMemo(() => ({ genreIds: [genreId] }), [genreId]);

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
                            {name ?? (genres.isPending ? ' ' : genreId)}
                        </h1>
                    </div>
                    <WalnutAlbumGrid
                        filters={filters}
                        key={`${serverId}:${genreId}`}
                        scrollRef={scrollRef}
                        serverId={serverId}
                        // getAlbumList2 byGenre has no sort parameter
                        sort="recentlyAdded"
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
