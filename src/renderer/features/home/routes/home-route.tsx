import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
    FastAverageColor,
    type FastAverageColorOptions,
    type FastAverageColorRgbaWithThreshold,
} from 'fast-average-color';
import { memo, type SyntheticEvent, useCallback, useState } from 'react';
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
    WalnutTileSkeleton,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer } from '/@/renderer/store';
import { HomeItem } from '/@/renderer/store/settings.store';
import { logger } from '/@/renderer/utils/logger';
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
import { decodeImageHashDataUrl } from '/@/shared/utils/image-hash';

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

const sampler = new FastAverageColor();
const coverColors = new WeakMap<Album, Promise<string | undefined>>();
const sampleOptions: FastAverageColorOptions = {
    algorithm: 'dominant',
    // Neutral backgrounds and borders otherwise win over the cover's accent.
    ignoredColor: [0, 51, 102, 153, 204, 255].map<FastAverageColorRgbaWithThreshold>((v) => [
        v,
        v,
        v,
        255,
        38,
    ]),
    silent: true,
};

async function readCoverColor(image: HTMLImageElement, album: Album) {
    const result = sampleArtwork(image);
    if (!result.error) return result.hex;

    sampler.destroy();
    // A cross-origin image can display without allowing canvas reads. Use the local
    // thumbnail or a CORS-enabled copy without changing how the visible cover loads.
    try {
        const copy = new Image();
        copy.crossOrigin = 'anonymous';
        copy.src = decodeImageHashDataUrl(album.thumbHash, album.blurHash) ?? image.currentSrc;
        await copy.decode();
        const retry = sampleArtwork(copy);
        return retry.error ? undefined : retry.hex;
    } catch {
        logger.debug('Home cover color unavailable', { serverType: album._serverType });
        return undefined;
    }
}

function sampleArtwork(image: HTMLImageElement) {
    const accent = sampler.getColor(image, sampleOptions);
    // If every pixel was neutral, keep the cover's actual gray.
    return accent.error || accent.value[3] ? accent : sampler.getColor(image, { silent: true });
}

const artworkKey = (album: Album) =>
    `${album._serverId}:${album.id}:${album.imageId ?? album.imageUrl}`;

const HomeAlbum = memo(function HomeAlbum({
    album,
    played = false,
}: {
    album: Album;
    played?: boolean;
}) {
    const [sample, setSample] = useState<string>();
    const color = album.dominantColor?.match(/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i)?.[0];
    const sampleCover = useCallback(
        ({ currentTarget }: SyntheticEvent<HTMLAnchorElement | HTMLImageElement>) => {
            const isImage = currentTarget instanceof HTMLImageElement;
            if (isImage && !played && !currentTarget.closest('a:is(:hover, :focus-visible)')) {
                return;
            }
            const image = isImage ? currentTarget : currentTarget.querySelector('img');
            if (!image?.naturalWidth) return;

            let pending = coverColors.get(album);
            if (!pending) {
                pending = readCoverColor(image, album);
                coverColors.set(album, pending);
            }
            void pending.then(setSample);
        },
        [album, played],
    );

    return (
        <Link
            className={played ? clsx(walnut.tile, styles.played) : styles.compact}
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [album], type: LibraryItem.ALBUM },
                    event,
                });
            }}
            onFocus={!played && !color ? sampleCover : undefined}
            onPointerEnter={!played && !color ? sampleCover : undefined}
            state={{ item: album }}
            style={{ ['--album-color' as string]: sample ?? color }}
            to={albumPath(album.id)}
        >
            <span className={played ? clsx(walnut.cover, styles.sleeve) : styles.compactCover}>
                <ItemImage
                    animatedImageId={played ? album.animatedImageId : undefined}
                    explicitStatus={album.explicitStatus}
                    id={album.imageId}
                    itemType={LibraryItem.ALBUM}
                    onLoad={played || !color ? sampleCover : undefined}
                    serverId={album._serverId}
                    src={album.imageUrl}
                    thumbHash={album.thumbHash}
                    type={played ? 'itemCard' : 'table'}
                />
            </span>
            <span className={played ? styles.caption : styles.compactText}>
                <span className={styles.albumTitle}>{album.name}</span>
                <span className={styles.albumArtist}>{album.albumArtistName}</span>
            </span>
        </Link>
    );
});

const HomeRoute = () => {
    const { t } = useTranslation();
    const [refreshKey, setRefreshKey] = useState(0);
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
                    <div className={clsx(walnut.pagehead, styles.playedHead)}>
                        <h1 className={walnut.title}>
                            {canSortRecentlyPlayed ? (
                                <Link
                                    className={styles.sectionLink}
                                    to={`${AppRoute.LIBRARY_ALBUMS}?sort=recentlyPlayed`}
                                >
                                    {t('page.home.recentlyPlayed')}
                                    <Icon
                                        className={styles.sectionChevron}
                                        icon="sectionArrow"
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
                                              <HomeAlbum
                                                  album={album}
                                                  key={artworkKey(album)}
                                                  played
                                              />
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
                                            icon="sectionArrow"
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
                                              <HomeAlbum album={album} key={artworkKey(album)} />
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
                                            icon="sectionArrow"
                                            size={22}
                                        />
                                    </Link>
                                </h2>
                                <button
                                    aria-busy={randomAlbums.isFetching}
                                    aria-label={t('common.refresh')}
                                    className={styles.refreshButton}
                                    disabled={randomAlbums.isFetching}
                                    onClick={() => {
                                        // Finish one turn per click, independent of request duration.
                                        setRefreshKey((key) => key + 1);
                                        void randomAlbums.refetch();
                                    }}
                                    type="button"
                                >
                                    <Icon
                                        className={refreshKey ? styles.refreshTurn : undefined}
                                        icon="sectionRefresh"
                                        key={refreshKey}
                                        size={20}
                                    />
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
                                              <HomeAlbum album={album} key={artworkKey(album)} />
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
