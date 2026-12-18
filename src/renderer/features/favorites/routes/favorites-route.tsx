import { useQueries, useQuery, useQueryClient, UseQueryResult } from '@tanstack/react-query';
import clsx from 'clsx';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import styles from './favorites-route.module.css';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { eventEmitter } from '/@/renderer/events/event-emitter';
import { UserFavoriteEventPayload } from '/@/renderer/events/events';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    WalnutAlbumTile,
    WalnutArtistTile,
    WalnutSongRow,
    WalnutTileSkeleton,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import { useCurrentServerId, usePlayerSong, usePlayerStatus } from '/@/renderer/store';
import { Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import {
    AlbumArtistListSort,
    AlbumListSort,
    LibraryItem,
    Song,
    SongListSort,
    SortOrder,
} from '/@/shared/types/domain-types';
import { Play, PlayerStatus } from '/@/shared/types/types';

type FavoriteTab = LibraryItem.ALBUM | LibraryItem.ALBUM_ARTIST | LibraryItem.SONG;

const TABS: { label: string; type: FavoriteTab }[] = [
    { label: 'entity.track', type: LibraryItem.SONG },
    { label: 'entity.album', type: LibraryItem.ALBUM },
    { label: 'entity.artist', type: LibraryItem.ALBUM_ARTIST },
];

const EMPTY_TEXT: Record<FavoriteTab, string> = {
    [LibraryItem.ALBUM]: 'page.favorites.emptyAlbums',
    [LibraryItem.ALBUM_ARTIST]: 'page.favorites.emptyArtists',
    [LibraryItem.SONG]: 'page.favorites.emptyTracks',
};

const PAGE_SIZE = 100;

const SONG_QUERY = {
    favorite: true,
    sortBy: SongListSort.FAVORITED,
    sortOrder: SortOrder.DESC,
};
const ALBUM_QUERY = {
    favorite: true,
    sortBy: AlbumListSort.FAVORITED,
    sortOrder: SortOrder.DESC,
};
const ARTIST_QUERY = {
    favorite: true,
    sortBy: AlbumArtistListSort.FAVORITED,
    sortOrder: SortOrder.DESC,
};

// Favorite events can come from queue or playlist rows, which are still songs
const EVENT_TAB: Partial<Record<LibraryItem, FavoriteTab>> = {
    [LibraryItem.ALBUM]: LibraryItem.ALBUM,
    [LibraryItem.ALBUM_ARTIST]: LibraryItem.ALBUM_ARTIST,
    [LibraryItem.ARTIST]: LibraryItem.ALBUM_ARTIST,
    [LibraryItem.PLAYLIST_SONG]: LibraryItem.SONG,
    [LibraryItem.QUEUE_SONG]: LibraryItem.SONG,
    [LibraryItem.SONG]: LibraryItem.SONG,
};

// Second segment of the count and list query keys in query-keys.ts
const QUERY_ENTITY: Record<FavoriteTab, string> = {
    [LibraryItem.ALBUM]: 'albums',
    [LibraryItem.ALBUM_ARTIST]: 'albumArtists',
    [LibraryItem.SONG]: 'songs',
};

// Survives navigating into an album or artist and back via the sidebar
let lastTab: FavoriteTab = LibraryItem.SONG;

const isTab = (value: null | string): value is FavoriteTab =>
    TABS.some((tab) => tab.type === value);

const pageArgs = (pages: number) =>
    Array.from({ length: pages }, (_, i) => ({ limit: PAGE_SIZE, startIndex: i * PAGE_SIZE }));

// Refetched pages can shift after an unfavorite, so the same item may land in two pages
const combinePages = <T extends { id: string }>(results: UseQueryResult<{ items: T[] }>[]) => {
    const byId = new Map<string, T>();
    results.forEach((result) =>
        result.data?.items.forEach((item) => !byId.has(item.id) && byId.set(item.id, item)),
    );

    return {
        isFetching: results.some((result) => result.isFetching),
        isLoading: results[0]?.isLoading ?? true,
        items: [...byId.values()],
        retry: results.find((result) => result.isError)?.refetch,
    };
};

type Paged = ReturnType<typeof combinePages>;

interface PagedProps {
    count?: number;
    serverId: string;
}

const ErrorRetry = ({ onRetry }: { onRetry: () => void }) => {
    const { t } = useTranslation();

    return (
        <div className={styles.more}>
            <span className={styles.error}>{t('error.genericError')}</span>
            <button className={styles.moreButton} onClick={() => onRetry()} type="button">
                {t('common.retry')}
            </button>
        </div>
    );
};

const LoadMore = ({
    onMore,
    paged,
    total,
}: {
    onMore: () => void;
    paged: Paged;
    total?: number;
}) => {
    const { t } = useTranslation();
    if (paged.retry) return <ErrorRetry onRetry={paged.retry} />;
    if (!paged.items.length || total === undefined || paged.items.length >= total) return null;

    return (
        <div className={styles.more}>
            <button
                className={styles.moreButton}
                disabled={paged.isFetching}
                onClick={onMore}
                type="button"
            >
                {t('page.favorites.loadMore')}
            </button>
        </div>
    );
};

const TabSkeleton = ({ tab }: { tab: FavoriteTab }) => {
    if (tab === LibraryItem.SONG) return <Skeleton borderRadius="7px" count={8} height={60} />;

    const round = tab === LibraryItem.ALBUM_ARTIST;
    return (
        <div className={round ? walnut.artistGrid : walnut.albumGrid}>
            {Array.from({ length: 8 }, (_, i) => (
                <WalnutTileSkeleton key={i} round={round} />
            ))}
        </div>
    );
};

const FavoriteTracks = ({ count, serverId }: PagedProps) => {
    const [pages, setPages] = useState(1);
    const { addToQueueByData, mediaTogglePlayPause } = usePlayer();
    const setFavorite = useSetFavorite();
    const currentSong = usePlayerSong();
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;

    const queries = useMemo(
        () =>
            pageArgs(pages).map((page) => ({
                ...songsQueries.list({ query: { ...SONG_QUERY, ...page }, serverId }),
                staleTime: 0,
            })),
        [pages, serverId],
    );

    const songs = useQueries({
        combine: combinePages,
        queries,
    });

    const isCurrent = (song: Song) =>
        song.id === currentSong?.id && song._serverId === currentSong?._serverId;

    // Refs keep the callbacks stable so memoized rows skip re-rendering
    const itemsRef = useRef(songs.items);
    const isCurrentRef = useRef(isCurrent);
    itemsRef.current = songs.items;
    isCurrentRef.current = isCurrent;

    const play = useCallback(
        (song: Song) => {
            if (isCurrentRef.current(song)) return mediaTogglePlayPause();
            addToQueueByData(itemsRef.current, Play.NOW, song.id);
        },
        [addToQueueByData, mediaTogglePlayPause],
    );

    const toggleFavorite = useCallback(
        (song: Song) =>
            setFavorite(song._serverId, [song.id], LibraryItem.SONG, !song.userFavorite),
        [setFavorite],
    );

    if (songs.isLoading) return <TabSkeleton tab={LibraryItem.SONG} />;

    return (
        <>
            {songs.items.map((song) => (
                <WalnutSongRow
                    hoverHeart
                    isCurrent={isCurrent(song)}
                    isPlaying={isCurrent(song) && isPlaying}
                    key={song.id}
                    onPlay={play}
                    onToggleFavorite={toggleFavorite}
                    song={song}
                />
            ))}
            <LoadMore onMore={() => setPages((p) => p + 1)} paged={songs} total={count} />
        </>
    );
};

const FavoriteAlbums = ({ count, serverId }: PagedProps) => {
    const [pages, setPages] = useState(1);
    const queries = useMemo(
        () =>
            pageArgs(pages).map((page) => ({
                ...albumQueries.list({ query: { ...ALBUM_QUERY, ...page }, serverId }),
                staleTime: 0,
            })),
        [pages, serverId],
    );

    const albums = useQueries({
        combine: combinePages,
        queries,
    });

    if (albums.isLoading) return <TabSkeleton tab={LibraryItem.ALBUM} />;

    return (
        <>
            <div className={walnut.albumGrid}>
                {albums.items.map((album) => (
                    <WalnutAlbumTile album={album} animate key={album.id} />
                ))}
            </div>
            <LoadMore onMore={() => setPages((p) => p + 1)} paged={albums} total={count} />
        </>
    );
};

const FavoriteArtists = ({ count, serverId }: PagedProps) => {
    const [pages, setPages] = useState(1);
    const queries = useMemo(
        () =>
            pageArgs(pages).map((page) => ({
                ...artistsQueries.albumArtistList({
                    query: { ...ARTIST_QUERY, ...page },
                    serverId,
                }),
                staleTime: 0,
            })),
        [pages, serverId],
    );

    const artists = useQueries({
        combine: combinePages,
        queries,
    });

    if (artists.isLoading) return <TabSkeleton tab={LibraryItem.ALBUM_ARTIST} />;

    return (
        <>
            <div className={walnut.artistGrid}>
                {artists.items.map((artist) => (
                    <WalnutArtistTile artist={artist} key={artist.id} />
                ))}
            </div>
            <LoadMore onMore={() => setPages((p) => p + 1)} paged={artists} total={count} />
        </>
    );
};

const FavoritesRoute = () => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId() ?? '';
    const { addToQueueByListQuery } = usePlayer();
    const queryClient = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();

    const typeParam = searchParams.get('type');
    const tab = isTab(typeParam) ? typeParam : lastTab;

    useEffect(() => {
        lastTab = tab;
    }, [tab]);

    // Favorite events fire before the server write lands, so refetch once no favorite
    // mutation is pending. Rows keep their optimistic heart until then.
    useEffect(() => {
        const dirty = new Set<FavoriteTab>();
        const flush = () => {
            if (!dirty.size || queryClient.isMutating({ mutationKey: ['set-favorite'] })) return;
            dirty.forEach((type) => {
                const entity = QUERY_ENTITY[type];
                // List first: the count reads the cached first list page until it is invalidated
                queryClient.invalidateQueries({ queryKey: [serverId, entity, 'list'] });
                queryClient.invalidateQueries({ queryKey: [serverId, entity, 'count'] });
            });
            dirty.clear();
        };
        const onFavorite = ({ itemType, serverId: eventServerId }: UserFavoriteEventPayload) => {
            const type = EVENT_TAB[itemType];
            if (!type || eventServerId !== serverId) return;
            dirty.add(type);
            flush();
        };

        eventEmitter.on('USER_FAVORITE', onFavorite);
        const unsubscribe = queryClient.getMutationCache().subscribe(flush);
        return () => {
            eventEmitter.off('USER_FAVORITE', onFavorite);
            unsubscribe();
        };
    }, [queryClient, serverId]);

    const albumCount = useQuery({
        ...albumQueries.listCount({ query: { ...ALBUM_QUERY, limit: PAGE_SIZE }, serverId }),
        staleTime: 0,
    });
    const artistCount = useQuery({
        ...artistsQueries.albumArtistListCount({
            query: { ...ARTIST_QUERY, limit: PAGE_SIZE },
            serverId,
        }),
        staleTime: 0,
    });
    const songCount = useQuery({
        ...songsQueries.listCount({ query: { ...SONG_QUERY, limit: PAGE_SIZE }, serverId }),
        staleTime: 0,
    });

    const countQueries = {
        [LibraryItem.ALBUM]: albumCount,
        [LibraryItem.ALBUM_ARTIST]: artistCount,
        [LibraryItem.SONG]: songCount,
    };

    const countQuery = countQueries[tab];
    const count = countQuery.data;

    let content: ReactNode;
    if (count === 0) {
        content = <p className={walnut.empty}>{t(EMPTY_TEXT[tab])}</p>;
    } else if (countQuery.isError && count === undefined) {
        content = <ErrorRetry onRetry={() => countQuery.refetch()} />;
    } else if (count === undefined) {
        content = <TabSkeleton tab={tab} />;
    } else {
        const Content =
            tab === LibraryItem.SONG
                ? FavoriteTracks
                : tab === LibraryItem.ALBUM
                  ? FavoriteAlbums
                  : FavoriteArtists;
        // Keyed by server too so loaded pages reset when the server changes
        content = <Content count={count} key={`${serverId}:${tab}`} serverId={serverId} />;
    }

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader>
                <div className={clsx(walnut.page, tab !== LibraryItem.SONG && walnut.pageWide)}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.title}>{t('page.favorites.title')}</h1>
                        {tab === LibraryItem.SONG && !!count && (
                            <button
                                className={walnut.primaryButton}
                                onClick={() =>
                                    addToQueueByListQuery(
                                        serverId,
                                        SONG_QUERY,
                                        LibraryItem.SONG,
                                        Play.NOW,
                                    )
                                }
                                type="button"
                            >
                                <Icon fill="inherit" icon="mediaPlay" size={18} />
                                {t('page.favorites.playAll')}
                            </button>
                        )}
                    </div>
                    <div
                        aria-label={t('page.favorites.title')}
                        className={walnut.tabs}
                        role="group"
                    >
                        {TABS.map(({ label, type }) => (
                            <button
                                aria-pressed={tab === type}
                                className={walnut.tab}
                                key={type}
                                onClick={() => setSearchParams({ type }, { replace: true })}
                                type="button"
                            >
                                {t(label, { count: 2 })}
                                <span className={walnut.count}>
                                    {countQueries[type].data ?? ''}
                                </span>
                            </button>
                        ))}
                    </div>
                    {content}
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const FavoritesRouteWithBoundary = () => (
    <PageErrorBoundary>
        <FavoritesRoute />
    </PageErrorBoundary>
);

export default FavoritesRouteWithBoundary;
