import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router';

import styles from './genre-detail-route.module.css';

import { api } from '/@/renderer/api';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { ALBUM_PAGE_SIZE } from '/@/renderer/features/albums/api/album-api';
import {
    genreAlbumsQuery,
    genresQueries,
    getPileIds,
} from '/@/renderer/features/genres/api/genres-api';
import { GenreBand } from '/@/renderer/features/genres/components/genre-band';
import { GenreIcon } from '/@/renderer/features/genres/components/genre-icon';
import { GenreLink } from '/@/renderer/features/genres/components/genre-link';
import {
    GenreRecord,
    GenreRecordSkeleton,
} from '/@/renderer/features/genres/components/genre-record';
import genreQuotes from '/@/renderer/features/genres/utils/genre-quotes.json';
import {
    getGenrePath,
    getSubgenres,
    isGenrePath,
} from '/@/renderer/features/genres/utils/genre-tree';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { WalnutGrid } from '/@/renderer/features/shared/components/walnut/walnut-grid';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSavedPageScroll } from '/@/renderer/features/shared/hooks/use-saved-scroll';
import { usePageHistory } from '/@/renderer/router/page-history';
import { useCurrentServerId } from '/@/renderer/store';
import { Icon } from '/@/shared/components/icon/icon';
import { toast } from '/@/shared/components/toast/toast';
import { Album } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

// Random songs to play
const PLAY_COUNT = 100;
// More would make the list too long for large drawings
const MAX_LARGE = 8;

const quotes = new Map<string, { by: string; quote: string }>(Object.entries(genreQuotes));

const GenreDetailRoute = () => {
    const { t } = useTranslation();
    const { genreId } = useParams() as { genreId: string };
    const quote = quotes.get(genreId);
    const { state } = useLocation();
    const serverId = useCurrentServerId() ?? '';
    const player = usePlayer();
    const scrollRef = useRef<HTMLDivElement>(null);
    useSavedPageScroll(scrollRef, `.${styles.notes}`);
    // The name of a genre is also its id
    usePageHistory(genreId);

    const { data, isPending } = useQuery(genresQueries.all(serverId));
    const genres = useMemo(
        () => new Map(data?.items.map((genre) => [genre.id, genre])),
        [data?.items],
    );
    const counts = useMemo(
        () => new Map(data?.items.map(({ albumCount, id }) => [id, albumCount ?? 0])),
        [data?.items],
    );

    // The way that was taken here. Links from elsewhere don't have one.
    const path = useMemo(
        () =>
            isGenrePath(state?.path) && state.path.at(-1) === genreId
                ? state.path
                : getGenrePath(genreId, counts),
        [counts, genreId, state],
    );

    const subgenres = useMemo(
        () =>
            getSubgenres(genreId)
                .filter((genre) => genres.has(genre))
                .sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b)),
        [counts, genreId, genres],
    );

    // Those on the tile come first, so that they can be seen on both pages
    const [firstIds] = useMemo(() => [getPileIds(serverId, genreId)], [genreId, serverId]);
    const pageQuery = useCallback(
        (page: number) => genreAlbumsQuery(serverId, genreId, firstIds, page),
        [firstIds, genreId, serverId],
    );
    const render = useCallback(
        (album: Album, isNext: boolean) => (
            <GenreRecord album={album} counts={counts} genre={genreId} loadAhead={isNext} />
        ),
        [counts, genreId],
    );

    const play = useMutation({
        mutationFn: async (clickedAt: number) => {
            const { items } = await api.controller.getRandomSongList({
                apiClientProps: { serverId },
                query: { genre: { id: genreId, name: genreId }, limit: PLAY_COUNT },
            });
            // None would leave an empty queue
            if (!items.length) return;
            player.addToQueueByData(items, Play.NOW, undefined, undefined, undefined, clickedAt);
        },
        // The copy of the library has them too
        networkMode: 'always',
        onError: (error) => toast.error({ message: error.message, title: t('error.genericError') }),
    });

    return (
        <AnimatedPage className={clsx(walnut.printed, styles.page)}>
            <nav aria-label={t('page.genreList.title')} className={styles.bands}>
                {path.map((genre, i) => (
                    <GenreBand
                        genre={genres.get(genre)}
                        isLast={i === path.length - 1}
                        key={genre}
                        path={path.slice(0, i + 1)}
                    />
                ))}
            </nav>
            <div className={styles.main}>
                <NativeScrollArea noHeader ref={scrollRef}>
                    <div className={clsx(walnut.page, walnut.pageWide)}>
                        <div className={styles.spread}>
                            <section className={styles.notes}>
                                <h1 className={styles.title}>{genreId}</h1>
                                {quote && (
                                    <figure className={styles.quote}>
                                        <blockquote>“{quote.quote}”</blockquote>
                                        <figcaption>{quote.by}</figcaption>
                                    </figure>
                                )}
                                <button
                                    className={clsx(walnut.primaryButton, styles.play)}
                                    disabled={play.isPending}
                                    onClick={() => play.mutate(performance.now())}
                                    type="button"
                                >
                                    <Icon fill="inherit" icon="mediaPlay" size={15} />
                                    {t('page.genreDetail.play')}
                                </button>
                                <div
                                    className={styles.subgenres}
                                    data-large={subgenres.length <= MAX_LARGE || undefined}
                                >
                                    {subgenres.map((genre) => (
                                        <GenreLink
                                            className={styles.subgenre}
                                            genre={genres.get(genre)}
                                            key={genre}
                                            path={[...path, genre]}
                                        >
                                            <GenreIcon
                                                path={[...path, genre]}
                                                size={subgenres.length <= MAX_LARGE ? 38 : 30}
                                            />
                                            <span className={styles.name}>{genre}</span>
                                            <span className={styles.leader} />
                                            <span className={styles.count}>
                                                {counts.get(genre)!.toLocaleString()}
                                            </span>
                                        </GenreLink>
                                    ))}
                                </div>
                            </section>
                            <section className={walnut.recordList}>
                                {/* It has to know where it begins, and in a narrow window it is below the genres */}
                                {!isPending && (
                                    <WalnutGrid<Album>
                                        empty={t('page.albumList.empty')}
                                        identity={`${serverId}:${genreId}`}
                                        pageQuery={pageQuery}
                                        pageSize={ALBUM_PAGE_SIZE}
                                        render={render}
                                        scrollRef={scrollRef}
                                        skeleton={<GenreRecordSkeleton />}
                                    />
                                )}
                            </section>
                        </div>
                    </div>
                </NativeScrollArea>
            </div>
        </AnimatedPage>
    );
};

const GenreDetailRouteWithBoundary = () => (
    <PageErrorBoundary>
        <GenreDetailRoute />
    </PageErrorBoundary>
);

export default GenreDetailRouteWithBoundary;
