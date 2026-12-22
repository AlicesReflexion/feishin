import { useQuery } from '@tanstack/react-query';
import { ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import styles from './album-artist-detail-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { DetailActions } from '/@/renderer/features/shared/components/walnut/detail-actions';
import { DetailBackButton } from '/@/renderer/features/shared/components/walnut/detail-back-button';
import {
    plainBiography,
    WalnutBiography,
} from '/@/renderer/features/shared/components/walnut/walnut-biography';
import {
    artistPath,
    WalnutAlbumTile,
    WalnutTileSkeleton,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutExternalLinks } from '/@/renderer/features/shared/components/walnut/walnut-external-links';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useDetailCoverSize } from '/@/renderer/features/shared/hooks/use-detail-cover-size';
import { isVariousArtists } from '/@/renderer/features/shared/utils';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Album, AlbumArtist, LibraryItem } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

const SKELETONS = Array.from({ length: 5 }, (_, i) => <WalnutTileSkeleton key={i} />);

const releaseKey = (album: Album) => album.releaseDate || String(album.releaseYear ?? '');

const AlbumArtistDetailRoute = () => {
    const { t } = useTranslation();
    const { albumArtistId, artistId } = useParams() as {
        albumArtistId?: string;
        artistId?: string;
    };
    const routeId = (artistId || albumArtistId) as string;
    const serverId = useCurrentServerId() ?? '';
    const { addToQueueByFetch } = usePlayer();
    const coverSize = useDetailCoverSize(342);

    // The clicked artist card (router state) is placeholder data so the hero renders on the
    // first frame. On Subsonic detail and albums share one getArtist.view request in the controller.
    const item = useLocation().state?.item as AlbumArtist | undefined;

    const detailQuery = useQuery({
        ...artistsQueries.albumArtistDetail({ query: { id: routeId }, serverId }),
        placeholderData:
            item?._itemType === LibraryItem.ALBUM_ARTIST &&
            item.id === routeId &&
            item._serverId === serverId
                ? item
                : undefined,
    });
    const artist = detailQuery.data;
    const compilation = artist && isVariousArtists(artist.name);
    const albumsQuery = useQuery({
        ...artistsQueries.albumArtistAlbums({ id: routeId, serverId }),
        // Load in parallel on direct links. Compilations uses the same album query key.
        enabled: !!serverId && !compilation,
    });
    const infoQuery = useQuery({
        ...artistsQueries.albumArtistInfo({ query: { id: routeId, limit: 10 }, serverId }),
        enabled: !!artist && !compilation,
    });
    const albumItems = albumsQuery.data?.items;
    const albums = useMemo(
        () =>
            albumItems &&
            [...albumItems].sort((a, b) => releaseKey(b).localeCompare(releaseKey(a))),
        [albumItems],
    );
    const rawBiography = infoQuery.data?.biography || artist?.biography;
    const biography = useMemo(() => plainBiography(rawBiography), [rawBiography]);

    if (!artist) {
        if (detailQuery.isError) throw detailQuery.error;
        return <Spinner container />;
    }

    if (compilation) {
        return <Navigate replace state={{ item: artist }} to={AppRoute.LIBRARY_COMPILATIONS} />;
    }

    // Albums credited to someone else (compilations, features) go under "Appears on"
    const ownAlbums = albums?.filter(
        (album) =>
            album.albumArtists.length === 0 || album.albumArtists.some((a) => a.id === artist.id),
    );
    const appearsOn = albums?.filter((album) => !ownAlbums?.includes(album)) ?? [];
    const albumCount = ownAlbums?.length ?? artist.albumCount;
    const related = (infoQuery.data?.similarArtists ?? artist.similarArtists ?? []).filter(
        (similar) => similar.id !== artist.id,
    );

    let discography: ReactNode = <div className={styles.discography}>{SKELETONS}</div>;
    if (ownAlbums?.length) {
        discography = (
            <div className={styles.discography}>
                {ownAlbums.map((album) => (
                    <WalnutAlbumTile album={album} animate key={album.id} showYear />
                ))}
            </div>
        );
    } else if (ownAlbums) {
        discography = <p className={walnut.empty}>{t('page.albumArtistDetail.noAlbums')}</p>;
    } else if (albumsQuery.isError) {
        discography = (
            <div className={walnut.more}>
                <span className={walnut.error}>{t('error.genericError')}</span>
                <button
                    className={walnut.moreButton}
                    onClick={() => albumsQuery.refetch()}
                    type="button"
                >
                    {t('common.retry')}
                </button>
            </div>
        );
    }

    return (
        <AnimatedPage key={`album-artist-detail-${routeId}`}>
            <NativeScrollArea noHeader>
                <div className={walnut.page}>
                    <DetailBackButton
                        fallback={
                            artistId ? AppRoute.LIBRARY_ARTISTS : AppRoute.LIBRARY_ALBUM_ARTISTS
                        }
                        title={artist.name}
                    />
                    <div className={styles.intro}>
                        <div className={styles.coverColumn}>
                            <div className={styles.avatar}>
                                <ItemImage
                                    enableDebounce={false}
                                    enableViewport={false}
                                    fetchPriority="high"
                                    id={artist.imageId}
                                    itemType={LibraryItem.ALBUM_ARTIST}
                                    serverId={artist._serverId}
                                    size={coverSize}
                                    src={artist.imageUrl}
                                    thumbHash={artist.thumbHash}
                                />
                            </div>
                            <DetailActions
                                favoriteDisabled={detailQuery.isPlaceholderData}
                                item={artist}
                                onPlay={() =>
                                    addToQueueByFetch(
                                        artist._serverId,
                                        [routeId],
                                        LibraryItem.ALBUM_ARTIST,
                                        Play.NOW,
                                    )
                                }
                            />
                        </div>
                        <div className={styles.profileText}>
                            <div className={walnut.heroHead}>
                                <div>
                                    <h1
                                        className={walnut.title}
                                        data-compact={artist.name.length > 27 || undefined}
                                    >
                                        {artist.name}
                                    </h1>
                                    {albumCount != null && (
                                        <div className={styles.sub}>
                                            {t('entity.albumWithCount', { count: albumCount })}
                                        </div>
                                    )}
                                </div>
                                <WalnutExternalLinks
                                    artistName={artist.name}
                                    kind="artist"
                                    mbzId={artist.mbz}
                                />
                            </div>
                            {biography && (
                                <WalnutBiography className={styles.description} text={biography} />
                            )}
                        </div>
                    </div>
                    <h2 className={walnut.serifHeading}>{t('entity.album', { count: 2 })}</h2>
                    {discography}
                    {appearsOn.length > 0 && (
                        <>
                            <h2 className={walnut.serifHeading}>
                                {t('page.albumArtistDetail.appearsOn')}
                            </h2>
                            <div className={styles.discography}>
                                {appearsOn.map((album) => (
                                    <WalnutAlbumTile
                                        album={album}
                                        animate
                                        key={album.id}
                                        showYear
                                    />
                                ))}
                            </div>
                        </>
                    )}
                    {related.length > 0 && (
                        <div className={styles.kin}>
                            <h2 className={styles.kinLabel}>
                                {t('page.albumArtistDetail.relatedArtists')}
                            </h2>
                            {related.map((similar) => (
                                <Link
                                    className={styles.kinArtist}
                                    key={similar.id}
                                    to={artistPath(similar.id)}
                                >
                                    <span className={styles.kinAvatar}>
                                        <ItemImage
                                            id={similar.imageId}
                                            itemType={LibraryItem.ALBUM_ARTIST}
                                            serverId={artist._serverId}
                                            src={similar.imageUrl}
                                            type="table"
                                        />
                                    </span>
                                    {similar.name}
                                </Link>
                            ))}
                        </div>
                    )}
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const AlbumArtistDetailRouteWithBoundary = () => (
    <PageErrorBoundary>
        <AlbumArtistDetailRoute />
    </PageErrorBoundary>
);

export default AlbumArtistDetailRouteWithBoundary;
