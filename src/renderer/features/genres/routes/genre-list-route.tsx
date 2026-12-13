import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { CSSProperties, memo, ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, Link } from 'react-router';

import styles from './genre-list-route.module.css';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Genre, GenreListSort, LibraryItem, SortOrder } from '/@/shared/types/domain-types';

// Warm tone / engraving stroke pairs
const PALETTE = [
    ['#894d36', '#efa571'],
    ['#305551', '#89bbab'],
    ['#9b6231', '#f4c584'],
    ['#524158', '#cb9bb3'],
    ['#853b30', '#f69a66'],
    ['#775640', '#ecd09b'],
    ['#53473c', '#ebad70'],
    ['#64512b', '#e4c976'],
    ['#405468', '#a1bfd2'],
] as const;

const repeat = (count: number, line: (i: number) => ReactNode) =>
    Array.from({ length: count }, (_, i) => line(i));

// Geometric line patterns drawn into a 270x152 box on the tile's right edge
const ENGRAVINGS: ((color: string) => ReactNode)[] = [
    () => repeat(19, (i) => <circle cx="212" cy="9" key={i} r={8 + i * 6} />),
    () => repeat(13, (i) => <path d={`M${80 + i * 8} -20v34q0 60 110 60h120`} key={i} />),
    (color) => [
        <circle cx="202" cy="42" fill={color} key="sun" r="32" />,
        ...repeat(9, (i) => (
            <path
                d={`M12 ${76 + i * 8} Q102 ${-20 + i * 9} 186 ${88 + i * 6} T330 ${54 + i * 8}`}
                key={i}
            />
        )),
    ],
    () => repeat(15, (i) => <path d={`M${44 + i * 10} -10l57 51 -30 28 98 90`} key={i} />),
    () => repeat(15, (i) => <path d={`M${54 + i * 10} -10l84 63 -38 -7 134 89`} key={i} />),
    () =>
        repeat(11, (i) => (
            <rect height="141" key={i} rx="74" width="148" x={100 + i * 8} y={-18 + i * 6} />
        )),
    () =>
        repeat(10, (i) => (
            <path
                d={`M${28 + i * 22} -18L${125 + i * 22} 122`}
                key={i}
                strokeWidth={4 + i * 0.85}
            />
        )),
    () =>
        repeat(16, (i) => (
            <ellipse
                cx="217"
                cy="26"
                key={i}
                rx="23"
                ry="79"
                transform={`rotate(${i * 11.25} 217 26)`}
            />
        )),
    () =>
        repeat(15, (i) => (
            <path
                d={`M12 ${-13 + i * 6} Q67 ${-76 + i * 6} 128 ${-5 + i * 6} T295 ${i * 7}`}
                key={i}
            />
        )),
];

// Same name, same look, whatever the sort order
const hashName = (name: string) => {
    let hash = 0;
    for (const char of name.toLowerCase()) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
    return hash;
};

const GenreTile = memo(function GenreTile({ genre }: { genre: Genre }) {
    const { t } = useTranslation();
    const hash = hashName(genre.name);
    const [tone, color] = PALETTE[hash % PALETTE.length];
    const engraving = ENGRAVINGS[Math.floor(hash / PALETTE.length) % ENGRAVINGS.length];

    let subtitle: null | string = null;
    if (genre.albumCount != null) {
        subtitle = t('entity.albumWithCount', { count: genre.albumCount });
    } else if (genre.songCount != null) {
        subtitle = t('entity.trackWithCount', { count: genre.songCount });
    }

    return (
        <Link
            className={styles.tile}
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [genre], type: LibraryItem.GENRE },
                    event,
                });
            }}
            style={{ '--tone': tone } as CSSProperties}
            to={generatePath(AppRoute.LIBRARY_GENRES_DETAIL, { genreId: genre.id })}
        >
            <span className={styles.engrave}>
                <svg
                    aria-hidden="true"
                    fill="none"
                    opacity="0.84"
                    stroke={color}
                    strokeWidth="1.7"
                    viewBox="0 0 270 152"
                >
                    {engraving(color)}
                </svg>
            </span>
            <strong className={styles.name}>{genre.name}</strong>
            {subtitle && <small className={styles.count}>{subtitle}</small>}
        </Link>
    );
});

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
    <Skeleton borderRadius="13px" height={152} key={i} />
));

const GenreListRoute = () => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId() ?? '';
    const [storedSort, setStoredSort] = useState(readSort);

    const genresQuery = useQuery(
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

    const items = genresQuery.data?.items;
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
                    <GenreTile genre={genre} key={genre.id} />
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
        <AnimatedPage>
            <NativeScrollArea noHeader>
                <div className={clsx(walnut.page, walnut.pageWide)}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.title}>{t('page.genreList.title')}</h1>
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
