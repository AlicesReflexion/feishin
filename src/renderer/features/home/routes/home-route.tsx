import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './home-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { albumQueries, albumSortKeys } from '/@/renderer/features/albums/api/album-api';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    albumPath,
    WalnutAlbumTile,
    WalnutTileSkeleton,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer } from '/@/renderer/store';
import { HomeItem } from '/@/renderer/store/settings.store';
import { Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import {
    Album,
    AlbumListSort,
    LibraryItem,
    ServerType,
    SongListSort,
    SortOrder,
} from '/@/shared/types/domain-types';

const RECENT_COUNT = 5;
const COMPACT_COUNT = 12;

// Jellyfin cannot sort albums by play date, so derive them from recently played songs
const useRecentlyPlayedAlbums = (serverId: string, serverType?: ServerType) => {
    const isJellyfin = serverType === ServerType.JELLYFIN;

    const albums = useQuery({
        ...albumQueries.list({
            query: {
                // Navidrome otherwise mixes never played albums into this sort
                isRecentlyPlayed: serverType === ServerType.NAVIDROME || undefined,
                limit: RECENT_COUNT,
                sortBy: AlbumListSort.RECENTLY_PLAYED,
                sortOrder: SortOrder.DESC,
                startIndex: 0,
            },
            serverId,
        }),
        enabled: !isJellyfin,
        // Matches the key scrobble-mutation.ts invalidates
        queryKey: [serverId, 'home', 'album', HomeItem.RECENTLY_PLAYED],
    });

    const songs = useQuery({
        ...songsQueries.list({
            query: {
                _custom: { IsPlayed: true },
                limit: 50,
                sortBy: SongListSort.RECENTLY_PLAYED,
                sortOrder: SortOrder.DESC,
                startIndex: 0,
            },
            serverId,
        }),
        enabled: isJellyfin,
        queryKey: [serverId, 'home', 'song', HomeItem.RECENTLY_PLAYED],
    });

    const albumIds = [...new Set(songs.data?.items.map((song) => song.albumId))]
        .filter(Boolean)
        .slice(0, RECENT_COUNT);

    const jellyfinAlbums = useQuery({
        ...albumQueries.list({
            query: {
                _custom: { Ids: albumIds.join(',') },
                limit: RECENT_COUNT,
                sortBy: AlbumListSort.NAME,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            },
            serverId,
        }),
        enabled: isJellyfin && albumIds.length > 0,
    });

    if (!isJellyfin) {
        return {
            isError: albums.isError,
            isLoading: albums.isLoading,
            isSuccess: albums.isSuccess,
            items: albums.data?.items ?? [],
        };
    }

    const byId = new Map(jellyfinAlbums.data?.items.map((album) => [album.id, album]));

    return {
        isError: songs.isError || jellyfinAlbums.isError,
        isLoading: songs.isLoading || (albumIds.length > 0 && jellyfinAlbums.isLoading),
        isSuccess: songs.isSuccess && (albumIds.length === 0 || jellyfinAlbums.isSuccess),
        items: albumIds.map((id) => byId.get(id)).filter((album): album is Album => !!album),
    };
};

const CompactAlbum = ({ album }: { album: Album }) => (
    <Link
        className={styles.compact}
        onContextMenu={(event) => {
            event.preventDefault();
            ContextMenuController.call({
                cmd: { items: [album], type: LibraryItem.ALBUM },
                event,
            });
        }}
        state={{ item: album }}
        to={albumPath(album.id)}
    >
        <span className={styles.compactCover}>
            <ItemImage
                explicitStatus={album.explicitStatus}
                id={album.imageId}
                itemType={LibraryItem.ALBUM}
                serverId={album._serverId}
                src={album.imageUrl}
                thumbHash={album.thumbHash}
                type="table"
            />
        </span>
        <span className={styles.compactText}>
            <span className={styles.compactTitle}>{album.name}</span>
            <span className={styles.compactArtist}>{album.albumArtistName}</span>
        </span>
    </Link>
);

const HomeRoute = () => {
    const { t } = useTranslation();
    const server = useCurrentServer();
    const serverId = server?.id ?? '';

    const recentlyPlayed = useRecentlyPlayedAlbums(serverId, server?.type);

    const recentlyAdded = useQuery(
        albumQueries.list({
            query: {
                limit: COMPACT_COUNT,
                sortBy: AlbumListSort.RECENTLY_ADDED,
                sortOrder: SortOrder.DESC,
                startIndex: 0,
            },
            serverId,
        }),
    );

    const randomAlbums = useQuery({
        ...albumQueries.list({
            query: {
                limit: COMPACT_COUNT,
                sortBy: AlbumListSort.RANDOM,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            },
            serverId,
        }),
        queryKey: [serverId, 'home', 'album', HomeItem.RANDOM],
        refetchOnWindowFocus: false,
        staleTime: Infinity,
    });

    const canSortRecentlyPlayed = albumSortKeys(server?.type).includes('recentlyPlayed');

    const isEmpty =
        recentlyAdded.isSuccess &&
        recentlyAdded.data.items.length === 0 &&
        recentlyPlayed.isSuccess &&
        recentlyPlayed.items.length === 0;

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader>
                <div className={clsx(walnut.page, styles.homePage)}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.title}>
                            {canSortRecentlyPlayed ? (
                                <Link
                                    className={styles.sectionLink}
                                    to={`${AppRoute.LIBRARY_ALBUMS}?sort=recentlyPlayed`}
                                >
                                    {t('page.home.recentlyPlayed')}
                                    <Icon
                                        className={styles.sectionChevron}
                                        icon="arrowRightS"
                                        size={28}
                                    />
                                </Link>
                            ) : (
                                t('page.home.recentlyPlayed')
                            )}
                        </h1>
                    </div>
                    {isEmpty ? (
                        <p className={walnut.empty}>{t('page.home.empty')}</p>
                    ) : (
                        <>
                            {recentlyPlayed.isError ? (
                                <p className={walnut.empty}>{t('error.genericError')}</p>
                            ) : recentlyPlayed.isSuccess && !recentlyPlayed.items.length ? (
                                <p className={walnut.empty}>{t('page.home.emptyRecentlyPlayed')}</p>
                            ) : (
                                <div className={styles.playedGrid}>
                                    {recentlyPlayed.isLoading
                                        ? Array.from({ length: RECENT_COUNT }, (_, i) => (
                                              <WalnutTileSkeleton key={i} />
                                          ))
                                        : recentlyPlayed.items.map((album) => (
                                              <WalnutAlbumTile album={album} key={album.id} />
                                          ))}
                                </div>
                            )}
                            <div className={styles.sectionHead}>
                                <h2 className={walnut.heading}>
                                    <Link
                                        className={styles.sectionLink}
                                        to={`${AppRoute.LIBRARY_ALBUMS}?sort=recentlyAdded`}
                                    >
                                        {t('page.home.recentlyAdded')}
                                        <Icon
                                            className={styles.sectionChevron}
                                            icon="arrowRightS"
                                            size={22}
                                        />
                                    </Link>
                                </h2>
                            </div>
                            {recentlyAdded.isError ? (
                                <p className={walnut.empty}>{t('error.genericError')}</p>
                            ) : (
                                <div className={styles.recent}>
                                    {recentlyAdded.isLoading
                                        ? Array.from({ length: COMPACT_COUNT }, (_, i) => (
                                              <Skeleton borderRadius="5px" height={60} key={i} />
                                          ))
                                        : recentlyAdded.data?.items.map((album) => (
                                              <CompactAlbum album={album} key={album.id} />
                                          ))}
                                </div>
                            )}
                            <div className={styles.sectionHead}>
                                <h2 className={walnut.heading}>
                                    <Link
                                        className={styles.sectionLink}
                                        to={`${AppRoute.LIBRARY_ALBUMS}?sort=random`}
                                    >
                                        {t('page.home.randomAlbums')}
                                        <Icon
                                            className={styles.sectionChevron}
                                            icon="arrowRightS"
                                            size={22}
                                        />
                                    </Link>
                                </h2>
                                <button
                                    aria-label={t('common.refresh')}
                                    className={clsx(
                                        styles.refreshButton,
                                        randomAlbums.isFetching && styles.spinning,
                                    )}
                                    disabled={randomAlbums.isFetching}
                                    onClick={() => randomAlbums.refetch()}
                                    type="button"
                                >
                                    <Icon icon="refresh" size={20} />
                                </button>
                            </div>
                            {randomAlbums.isError ? (
                                <p className={walnut.empty}>{t('error.genericError')}</p>
                            ) : (
                                <div className={styles.recent}>
                                    {randomAlbums.isLoading
                                        ? Array.from({ length: COMPACT_COUNT }, (_, i) => (
                                              <Skeleton borderRadius="5px" height={60} key={i} />
                                          ))
                                        : randomAlbums.data?.items.map((album) => (
                                              <CompactAlbum album={album} key={album.id} />
                                          ))}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const HomeRouteWithBoundary = () => (
    <PageErrorBoundary>
        <HomeRoute />
    </PageErrorBoundary>
);

export default HomeRouteWithBoundary;
