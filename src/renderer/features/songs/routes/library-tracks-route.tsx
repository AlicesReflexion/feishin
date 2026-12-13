import { useQueries, UseQueryResult } from '@tanstack/react-query';
import clsx from 'clsx';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useLibraryFavorites } from '/@/renderer/features/shared/components/walnut/use-library-favorites';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import {
    LibraryTrackTable,
    TrackSort,
    TrackSortMenu,
    trackSorts,
    useTrackSort,
} from '/@/renderer/features/songs/components/library-track-table';
import styles from '/@/renderer/features/songs/components/library-track-table.module.css';
import { useCurrentServer } from '/@/renderer/store';
import { sortSongList } from '/@/shared/api/utils';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { ServerType, Song, SongListResponse } from '/@/shared/types/domain-types';

const PAGE_SIZE = 200;

// Keep ordinary list keys for optimistic heart updates. Stop if a server repeats
// the last page instead of respecting the offset.
const combineTracks = (results: UseQueryResult<SongListResponse>[]) => {
    const byId = new Map<string, Song>();
    let added = 0;
    for (const { data } of results) {
        const before = byId.size;
        data?.items.forEach((song) => {
            if (!byId.has(song.id)) byId.set(song.id, song);
        });
        added = byId.size - before;
    }
    const last = results.at(-1)?.data;
    return {
        hasMore:
            added > 0 &&
            last?.items.length === PAGE_SIZE &&
            (!last.totalRecordCount || byId.size < last.totalRecordCount),
        loading: results[0]?.isLoading,
        loadingMore: results.length > 1 && results.at(-1)?.isLoading,
        retry: results.find((result) => result.isError)?.refetch,
        tracks: [...byId.values()],
    };
};

interface TracksProps {
    favorite?: boolean;
    onSort?: (sort: TrackSort) => void;
    serverId: string;
    sort: TrackSort;
    subsonic: boolean;
}

const Tracks = ({ favorite, onSort, serverId, sort, subsonic }: TracksProps) => {
    const { t } = useTranslation();
    const [pages, setPages] = useState(1);
    // Subsonic returns its entire starred collection on each request.
    const fetchAll = favorite && subsonic;
    const querySort = subsonic ? 'title' : sort;
    const queries = useMemo(() => {
        const { sortBy, sortOrder } = trackSorts[querySort];
        return Array.from({ length: pages }, (_, page) =>
            songsQueries.list({
                query: {
                    favorite,
                    limit: fetchAll ? undefined : PAGE_SIZE,
                    sortBy,
                    sortOrder,
                    startIndex: page * PAGE_SIZE,
                },
                serverId,
            }),
        );
    }, [favorite, fetchAll, pages, serverId, querySort]);
    const {
        hasMore,
        loading,
        loadingMore,
        retry,
        tracks: items,
    } = useQueries({
        combine: combineTracks,
        queries,
    });

    const tracks = useMemo(() => {
        if (!fetchAll || sort === querySort) return items;
        const { sortBy, sortOrder } = trackSorts[sort];
        return sortSongList(items, sortBy, sortOrder);
    }, [items, fetchAll, sort, querySort]);
    const more = useCallback(() => setPages((p) => p + 1), []);

    if (loading) return <Spinner container />;
    if (!tracks.length && !retry)
        return (
            <p className={walnut.empty}>
                {t(favorite ? 'page.favorites.emptyTracks' : 'common.noResultsFromQuery')}
            </p>
        );

    return (
        <>
            {!!tracks.length && (
                <LibraryTrackTable
                    onMore={hasMore && !retry && !fetchAll ? more : undefined}
                    onSort={onSort}
                    sort={sort}
                    tracks={tracks}
                />
            )}
            {loadingMore && (
                <div className={walnut.more}>
                    <Spinner size={20} />
                </div>
            )}
            {retry && (
                <div className={walnut.more}>
                    <span className={walnut.error}>{t('error.genericError')}</span>
                    <button className={walnut.moreButton} onClick={() => retry()} type="button">
                        {t('common.retry')}
                    </button>
                </div>
            )}
        </>
    );
};

const LibraryTracks = () => {
    const { t } = useTranslation();
    const server = useCurrentServer();
    const subsonic = server?.type === ServerType.SUBSONIC;
    const { favorite, favoriteButton } = useLibraryFavorites();
    const { onSort: setSort, sort } = useTrackSort('title');
    // search3 streams results in server order, without accepting a sort.
    const canSort = !subsonic || favorite;
    if (!server) return null;
    return (
        <AnimatedPage>
            <div className={clsx(walnut.page, walnut.pageWide, styles.page)}>
                <div className={walnut.pagehead}>
                    <h1 className={walnut.title}>{t('page.sidebar.tracks')}</h1>
                    <div className={walnut.controls}>
                        {favoriteButton}
                        {canSort && <TrackSortMenu onSort={setSort} sort={sort} />}
                    </div>
                </div>
                <Tracks
                    favorite={favorite}
                    key={JSON.stringify([server.id, favorite, sort])}
                    onSort={canSort ? setSort : undefined}
                    serverId={server.id}
                    sort={sort}
                    subsonic={subsonic}
                />
            </div>
        </AnimatedPage>
    );
};

const LibraryTracksRoute = () => (
    <PageErrorBoundary>
        <LibraryTracks />
    </PageErrorBoundary>
);
export default LibraryTracksRoute;
