import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { ReactNode, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './genre-list-route.module.css';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { GenreTile } from '/@/renderer/features/genres/components/genre-tile';
import { hasTile } from '/@/renderer/features/genres/utils/genre-tree';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSavedPageScroll } from '/@/renderer/features/shared/hooks/use-saved-scroll';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { hasFeature } from '/@/shared/api/utils';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Genre } from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';

const TILE_HEIGHT = 184;

type GenreSort = 'albumCount' | 'name';

const SORT_LABELS: Record<GenreSort, string> = {
    albumCount: 'page.albumArtistList.mostAlbums',
    name: 'filter.name',
};

const SORT_STORAGE_KEY = 'walnut-genre-sort';

const readSort = (): GenreSort | null => {
    try {
        const stored = localStorage.getItem(SORT_STORAGE_KEY);
        return stored === 'albumCount' || stored === 'name' ? stored : null;
    } catch {
        return null;
    }
};

const SKELETONS = Array.from({ length: 9 }, (_, i) => (
    <Skeleton borderRadius="13px" height={TILE_HEIGHT} key={i} />
));

const GenreListRoute = () => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId() ?? '';
    const [storedSort, setStoredSort] = useState(readSort);
    const scrollRef = useRef<HTMLDivElement>(null);
    useSavedPageScroll(scrollRef);

    const genresQuery = useQuery(genresQueries.all(serverId));
    // Those have a page of their own if the server knows the pieces
    const hasPieces = hasFeature(useCurrentServer(), ServerFeature.LIBRARY_SYNC);
    const items = useMemo(
        () =>
            genresQuery.data?.items.filter(
                (genre) => hasTile(genre) && !(hasPieces && genre.name === 'Classical Music'),
            ),
        [genresQuery.data?.items, hasPieces],
    );
    const { data: piles } = useQuery({
        ...genresQueries.piles(serverId, items?.map(({ id }) => id).sort() ?? []),
        enabled: !!items?.length,
    });
    const hasAlbumCounts = !!items?.some((genre) => genre.albumCount != null);
    const sort: GenreSort = hasAlbumCounts ? (storedSort ?? 'albumCount') : 'name';

    const sorted = useMemo(() => {
        if (!items) return undefined;
        const byName = (a: Genre, b: Genre) => a.name.localeCompare(b.name);
        return [...items].sort(
            sort === 'albumCount'
                ? (a, b) => (b.albumCount ?? 0) - (a.albumCount ?? 0) || byName(a, b)
                : byName,
        );
    }, [items, sort]);

    const changeSort = (next: GenreSort) => {
        setStoredSort(next);
        try {
            localStorage.setItem(SORT_STORAGE_KEY, next);
        } catch {
            // Not persisting is fine
        }
    };

    let content: ReactNode = <div className={styles.grid}>{SKELETONS}</div>;
    if (sorted?.length) {
        content = (
            <div className={styles.grid}>
                {sorted.map((genre) => (
                    <GenreTile genre={genre} key={genre.id} pile={piles?.[genre.id]} />
                ))}
            </div>
        );
    } else if (sorted) {
        content = <p className={walnut.empty}>{t('page.genreList.empty')}</p>;
    } else if (genresQuery.isError) {
        content = (
            <div className={walnut.more}>
                <span className={walnut.error}>{t('error.genericError')}</span>
                <button
                    className={walnut.moreButton}
                    onClick={() => genresQuery.refetch()}
                    type="button"
                >
                    {t('common.retry')}
                </button>
            </div>
        );
    }

    return (
        <AnimatedPage className={walnut.printed}>
            <NativeScrollArea noHeader ref={scrollRef}>
                <div className={clsx(walnut.page, walnut.pageWide)}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.printTitle}>{t('page.genreList.title')}</h1>
                        {hasAlbumCounts && (
                            <DropdownMenu position="bottom-end">
                                <DropdownMenu.Target>
                                    <button
                                        aria-label={`${t('common.sort')}: ${t(SORT_LABELS[sort])}`}
                                        className={walnut.sort}
                                        type="button"
                                    >
                                        {t(SORT_LABELS[sort])}
                                        <Icon icon="arrowDownS" size={17} />
                                    </button>
                                </DropdownMenu.Target>
                                <DropdownMenu.Dropdown>
                                    {(['albumCount', 'name'] as const).map((key) => (
                                        <DropdownMenu.Item
                                            isSelected={key === sort}
                                            key={key}
                                            onClick={() => changeSort(key)}
                                        >
                                            {t(SORT_LABELS[key])}
                                        </DropdownMenu.Item>
                                    ))}
                                </DropdownMenu.Dropdown>
                            </DropdownMenu>
                        )}
                    </div>
                    {content}
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const GenreListRouteWithBoundary = () => (
    <PageErrorBoundary>
        <GenreListRoute />
    </PageErrorBoundary>
);

export default GenreListRouteWithBoundary;
