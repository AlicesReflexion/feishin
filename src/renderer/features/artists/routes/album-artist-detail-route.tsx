import { useQuery } from '@tanstack/react-query';
import { ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import styles from './album-artist-detail-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { artistsQueries, isVariousArtists } from '/@/renderer/features/artists/api/artists-api';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    artistPath,
    WalnutAlbumTile,
    WalnutTileSkeleton,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutExternalLinks } from '/@/renderer/features/shared/components/walnut/walnut-external-links';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { Icon } from '/@/shared/components/icon/icon';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Album, AlbumArtist, LibraryItem, ServerType } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

const BIO_CLAMP_CHARS = 420;

const SKELETONS = Array.from({ length: 5 }, (_, i) => <WalnutTileSkeleton key={i} />);

// Biographies arrive as HTML (Last.fm via Navidrome / Subsonic, plain overviews on Jellyfin).
// DOMParser never runs scripts, and textContent drops every tag, so this renders as plain text.
// Last.fm appends a "Read more on Last.fm" link and a licence line, which read as noise here.
// Inline Last.fm links (other artist names) keep their text. Breaks survive via pre-line.
const plainBiography = (html?: null | string) => {
    if (!html) return '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('a[href*="last.fm"]').forEach((link) => {
        if (/read more|last\.fm/i.test(link.textContent ?? '')) link.remove();
    });
    doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    doc.querySelectorAll('p').forEach((p) => p.append('\n\n'));
    return (doc.body.textContent ?? '')
        .replace(/User-contributed text is available under[\s\S]*$/i, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*\n\s*/g, '\n\n')
        .trim();
};

const releaseKey = (album: Album) => album.releaseDate || String(album.releaseYear ?? '');

const Biography = ({ text }: { text: string }) => {
    const { t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    const long = text.length > BIO_CLAMP_CHARS;

    return (
        <div className={styles.biographyBlock}>
            <p className={styles.biography} data-clamped={(long && !expanded) || undefined}>
                {text}
            </p>
            {long && (
                <button
                    aria-expanded={expanded}
                    className={styles.readMore}
                    onClick={() => setExpanded((value) => !value)}
                    type="button"
                >
                    {t(
                        expanded
                            ? 'page.albumArtistDetail.showLess'
                            : 'page.albumArtistDetail.readMore',
                    )}
                </button>
            )}
        </div>
    );
};

const AlbumArtistDetailRoute = () => {
    const { t } = useTranslation();
    const { albumArtistId, artistId } = useParams() as {
        albumArtistId?: string;
        artistId?: string;
    };
    const routeId = (artistId || albumArtistId) as string;
    const serverId = useCurrentServerId() ?? '';
    const subsonic = useCurrentServer()?.type === ServerType.SUBSONIC;
    const { addToQueueByFetch } = usePlayer();
    const setFavorite = useSetFavorite();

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
        // Only Subsonic can share the in-flight artist request.
        enabled: !compilation && (subsonic || !!artist),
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

    const favorite = artist.userFavorite;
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
                    <WalnutAlbumTile album={album} key={album.id} showYear />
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
                    <div className={walnut.crumb}>
                        <Link to={AppRoute.LIBRARY_ALBUM_ARTISTS}>
                            <Icon icon="arrowLeftS" size={15} />
                            {t('entity.artist', { count: 2 })}
                        </Link>
                    </div>
                    <div className={styles.hero}>
                        <div className={styles.avatar}>
                            <ItemImage
                                enableDebounce={false}
                                enableViewport={false}
                                fetchPriority="high"
                                id={artist.imageId}
                                itemType={LibraryItem.ALBUM_ARTIST}
                                serverId={artist._serverId}
                                src={artist.imageUrl}
                                thumbHash={artist.thumbHash}
                                type="itemCard"
                            />
                        </div>
                        <div className={styles.profileText}>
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
                            <div className={styles.actions}>
                                <button
                                    className={walnut.primaryButton}
                                    onClick={() =>
                                        addToQueueByFetch(
                                            artist._serverId,
                                            [routeId],
                                            LibraryItem.ALBUM_ARTIST,
                                            Play.NOW,
                                        )
                                    }
                                    type="button"
                                >
                                    <Icon fill="inherit" icon="mediaPlay" size={18} />
                                    {t('page.albumArtistDetail.playArtist')}
                                </button>
                                <button
                                    aria-label={t(
                                        favorite
                                            ? 'action.removeFromFavorites'
                                            : 'action.addToFavorites',
                                    )}
                                    className={styles.round}
                                    data-liked={favorite || undefined}
                                    disabled={detailQuery.isPlaceholderData}
                                    onClick={() =>
                                        setFavorite(
                                            artist._serverId,
                                            [artist.id],
                                            LibraryItem.ALBUM_ARTIST,
                                            !favorite,
                                        )
                                    }
                                    type="button"
                                >
                                    <Icon
                                        fill={favorite ? 'primary' : undefined}
                                        icon="favorite"
                                        size={20}
                                    />
                                </button>
                                <button
                                    aria-label={t('player.more')}
                                    className={styles.round}
                                    onClick={(event) =>
                                        ContextMenuController.call({
                                            cmd: {
                                                items: [artist],
                                                type: LibraryItem.ALBUM_ARTIST,
                                            },
                                            event,
                                        })
                                    }
                                    type="button"
                                >
                                    <Icon icon="ellipsisHorizontal" size={20} />
                                </button>
                            </div>
                            <WalnutExternalLinks
                                artistName={artist.name}
                                kind="artist"
                                mbzId={artist.mbz}
                            />
                        </div>
                    </div>
                    {biography && <Biography text={biography} />}
                    <h2 className={walnut.heading}>{t('entity.album', { count: 2 })}</h2>
                    {discography}
                    {appearsOn.length > 0 && (
                        <>
                            <h2 className={walnut.heading}>
                                {t('page.albumArtistDetail.appearsOn')}
                            </h2>
                            <div className={styles.discography}>
                                {appearsOn.map((album) => (
                                    <WalnutAlbumTile album={album} key={album.id} showYear />
                                ))}
                            </div>
                        </>
                    )}
                    {related.length > 0 && (
                        <div className={styles.kin}>
                            <span className={styles.kinLabel}>
                                {t('page.albumArtistDetail.relatedArtists')}
                            </span>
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
