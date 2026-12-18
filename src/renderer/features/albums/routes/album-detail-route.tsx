import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import styles from './album-detail-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { AlbumFiles } from '/@/renderer/features/albums/components/album-files';
import { JoinedArtists } from '/@/renderer/features/albums/components/joined-artists';
import { useAlbumDetailQuery } from '/@/renderer/features/albums/hooks/use-album-detail-query';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    plainBiography,
    WalnutBiography,
} from '/@/renderer/features/shared/components/walnut/walnut-biography';
import {
    artistPath,
    WalnutAlbumTile,
    WalnutSongRow,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutExternalLinks } from '/@/renderer/features/shared/components/walnut/walnut-external-links';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId, useImageRes, usePlayerSong, usePlayerStatus } from '/@/renderer/store';
import { formatDurationStringShort } from '/@/renderer/utils';
import { Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Album, LibraryItem, RelatedArtist, ServerType, Song } from '/@/shared/types/domain-types';
import { Play, PlayerStatus } from '/@/shared/types/types';

const DEFAULT_HEADER_IMAGE_RES = 300;
const DETAIL_COVER_WIDTH = 342;
const MORE_FROM_ARTIST_COUNT = 4;

const releaseKey = (album: Album) => album.releaseDate || String(album.releaseYear ?? '');

const ARTIST_LINK_PROPS = {
    linkProps: { fw: 400, isMuted: true },
    rootTextProps: { fw: 400, isMuted: true, size: 'md' as const },
};

interface TrackListProps {
    albumArtistName?: string;
    albumArtists?: Pick<RelatedArtist, 'id' | 'name'>[];
    songs: Song[];
}

// Record order; stable sort keeps the server order for untagged tracks
const sortTracks = (songs: Song[]) =>
    [...songs].sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber);

const TrackList = ({ albumArtistName, albumArtists, songs: ordered }: TrackListProps) => {
    const { t } = useTranslation();
    const { addToQueueByData, mediaTogglePlayPause } = usePlayer();
    const setFavorite = useSetFavorite();
    const currentSong = usePlayerSong();
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;

    // Only multi-disc albums get disc headers
    const discs = useMemo(() => {
        const byDisc = new Map<number, Song[]>();
        ordered.forEach((song) => {
            const list = byDisc.get(song.discNumber);
            if (list) list.push(song);
            else byDisc.set(song.discNumber, [song]);
        });
        return [...byDisc.values()];
    }, [ordered]);

    const isCurrent = (song: Song) =>
        song.id === currentSong?.id && song._serverId === currentSong?._serverId;

    // Refs keep the callbacks stable so memoized rows skip re-rendering
    const orderedRef = useRef(ordered);
    const isCurrentRef = useRef(isCurrent);
    orderedRef.current = ordered;
    isCurrentRef.current = isCurrent;

    const play = useCallback(
        (song: Song) => {
            if (isCurrentRef.current(song)) return mediaTogglePlayPause();
            addToQueueByData(orderedRef.current, Play.NOW, song.id);
        },
        [addToQueueByData, mediaTogglePlayPause],
    );

    const toggleFavorite = useCallback(
        (song: Song) =>
            setFavorite(song._serverId, [song.id], LibraryItem.SONG, !song.userFavorite),
        [setFavorite],
    );

    const rows = (discSongs: Song[]) =>
        discSongs.map((song) => (
            <WalnutSongRow
                albumArtistName={albumArtistName}
                albumArtists={albumArtists}
                isCurrent={isCurrent(song)}
                isPlaying={isCurrent(song) && isPlaying}
                key={song.id}
                onPlay={play}
                onToggleFavorite={toggleFavorite}
                song={song}
                variant="album"
            />
        ));

    return (
        <div className={styles.songlist}>
            {discs.length > 1
                ? discs.map((discSongs) => (
                      <section className={styles.disc} key={discSongs[0].discNumber}>
                          <h2 className={styles.discTitle}>
                              {t('common.disc')} {discSongs[0].discNumber}
                              {discSongs[0].discSubtitle && (
                                  <span className={styles.discSubtitle}>
                                      {discSongs[0].discSubtitle}
                                  </span>
                              )}
                          </h2>
                          {rows(discSongs)}
                      </section>
                  ))
                : rows(ordered)}
        </div>
    );
};

interface MoreFromArtistProps {
    albumId: string;
    artist: Pick<RelatedArtist, 'id' | 'name'>;
    serverId: string;
}

const MoreFromArtist = ({ albumId, artist, serverId }: MoreFromArtistProps) => {
    const { t } = useTranslation();
    const albumsQuery = useQuery(artistsQueries.albumArtistAlbums({ id: artist.id, serverId }));
    const albumItems = albumsQuery.data?.items;

    const moreAlbums = useMemo(() => {
        if (!albumItems?.length) return [];
        return albumItems
            .filter(
                (item) =>
                    item.id !== albumId &&
                    (item.albumArtists.length === 0 ||
                        item.albumArtists.some((a) => a.id === artist.id)),
            )
            .sort((a, b) => releaseKey(b).localeCompare(releaseKey(a)))
            .slice(0, MORE_FROM_ARTIST_COUNT);
    }, [albumId, albumItems, artist.id]);

    if (!moreAlbums.length) return null;

    return (
        <section className={styles.moreFrom}>
            <h2 className={`${walnut.heading} ${styles.moreHead}`}>
                <Link className={styles.moreLink} to={artistPath(artist.id)}>
                    {artist.name
                        ? t('page.albumDetail.moreFromGeneric', { item: artist.name })
                        : t('page.albumDetail.moreFromArtist')}
                    <Icon className={styles.moreChevron} icon="arrowRightS" size={22} />
                </Link>
            </h2>
            <div className={styles.moreGrid}>
                {moreAlbums.map((item) => (
                    <WalnutAlbumTile album={item} animate key={item.id} showYear />
                ))}
            </div>
        </section>
    );
};

const AlbumDetailRoute = () => {
    const { t } = useTranslation();
    const { albumId } = useParams() as { albumId: string };
    const previewTarget = useRef<HTMLDivElement>(null);
    const { header } = useImageRes();
    // Respect custom header settings (0 = native); bucket the default 300px to 100px DPR steps.
    const coverSize = useMemo(() => {
        if (header !== DEFAULT_HEADER_IMAGE_RES) return header;
        const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
        return Math.ceil((DETAIL_COVER_WIDTH * dpr) / 100) * 100;
    }, [header]);
    const serverId = useCurrentServerId();
    const { addToQueueByData, addToQueueByFetch } = usePlayer();
    const setFavorite = useSetFavorite();

    // Not suspense: the clicked list item is placeholder data so the hero shows immediately
    const detailQuery = useAlbumDetailQuery(albumId, serverId);
    const album = detailQuery.data;
    // Shared by Play and the track list so both queue the same order
    const albumSongs = album?.songs;
    const songs = useMemo(() => albumSongs && sortTracks(albumSongs), [albumSongs]);
    // Last.fm wiki via getAlbumInfo2; Jellyfin has no such endpoint
    const infoQuery = useQuery({
        ...albumQueries.info({ query: { id: albumId }, serverId }),
        enabled: !!album && album._serverType !== ServerType.JELLYFIN,
    });
    const notes = infoQuery.data?.notes;
    const description = useMemo(() => plainBiography(notes), [notes]);

    if (!album) {
        if (detailQuery.isError) throw detailQuery.error;
        return <Spinner container />;
    }

    const favorite = album.userFavorite;
    const meta = [
        album.releaseYear || null,
        album.songCount != null && t('entity.trackWithCount', { count: album.songCount }),
        album.duration ? formatDurationStringShort(album.duration) : null,
    ].filter(Boolean);

    const playAlbum = () => {
        if (songs?.length) {
            addToQueueByData(songs, Play.NOW);
        } else {
            addToQueueByFetch(album._serverId, [album.id], LibraryItem.ALBUM, Play.NOW);
        }
    };

    return (
        <AnimatedPage key={`album-detail-${albumId}`}>
            <div className={styles.layout} ref={previewTarget}>
                <NativeScrollArea noHeader style={{ flex: 1, height: '100%', minWidth: 0 }}>
                    <div className={walnut.page}>
                        <div className={walnut.crumb}>
                            <Link to={AppRoute.LIBRARY_ALBUMS}>
                                <Icon icon="arrowLeftS" size={15} />
                                {t('page.albumList.title')}
                            </Link>
                        </div>
                        <div className={styles.intro}>
                            <div className={styles.coverColumn}>
                                <div className={styles.cover}>
                                    <ItemImage
                                        animatedImageId={album.animatedImageId}
                                        enableDebounce={false}
                                        enableViewport={false}
                                        explicitStatus={album.explicitStatus}
                                        fetchPriority="high"
                                        id={album.imageId}
                                        itemType={LibraryItem.ALBUM}
                                        serverId={album._serverId}
                                        size={coverSize}
                                        src={album.imageUrl}
                                        thumbHash={album.thumbHash}
                                    />
                                </div>
                                <div className={styles.actions}>
                                    <button
                                        className={walnut.primaryButton}
                                        onClick={playAlbum}
                                        type="button"
                                    >
                                        <Icon fill="inherit" icon="mediaPlay" size={18} />
                                        {t('player.play')}
                                    </button>
                                    <div className={styles.secondaryActions}>
                                        <button
                                            aria-label={t(
                                                favorite
                                                    ? 'action.removeFromFavorites'
                                                    : 'action.addToFavorites',
                                            )}
                                            className={styles.round}
                                            data-liked={favorite || undefined}
                                            onClick={() =>
                                                setFavorite(
                                                    album._serverId,
                                                    [album.id],
                                                    LibraryItem.ALBUM,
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
                                                        items: [album],
                                                        type: LibraryItem.ALBUM,
                                                    },
                                                    event,
                                                })
                                            }
                                            type="button"
                                        >
                                            <Icon icon="ellipsisHorizontal" size={20} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div className={styles.profileText}>
                                <div className={walnut.heroHead}>
                                    <div>
                                        <h1
                                            className={walnut.title}
                                            data-compact={album.name.length > 27 || undefined}
                                        >
                                            {album.name}
                                        </h1>
                                        <div className={styles.sub}>
                                            <JoinedArtists
                                                artistName={album.albumArtistName}
                                                artists={album.albumArtists}
                                                {...ARTIST_LINK_PROPS}
                                            />
                                            {meta.map((part) => (
                                                <span key={String(part)}>
                                                    <span aria-hidden="true" className={styles.dot}>
                                                        ·
                                                    </span>
                                                    {part}
                                                </span>
                                            ))}
                                            {songs?.length ? (
                                                <AlbumFiles
                                                    previewTarget={previewTarget}
                                                    serverId={album._serverId}
                                                    songs={songs}
                                                />
                                            ) : null}
                                        </div>
                                    </div>
                                    <WalnutExternalLinks
                                        albumArtist={album.albumArtistName}
                                        albumName={album.name}
                                        kind="album"
                                        mbzId={album.mbzId}
                                        mbzReleaseGroupId={album.mbzReleaseGroupId}
                                    />
                                </div>
                                {description && (
                                    <WalnutBiography
                                        className={styles.description}
                                        text={description}
                                    />
                                )}
                            </div>
                        </div>
                        {songs ? (
                            <TrackList
                                albumArtistName={album.albumArtistName}
                                albumArtists={album.albumArtists}
                                songs={songs}
                            />
                        ) : (
                            <div className={styles.songlist}>
                                <Skeleton borderRadius="7px" count={8} height={30} />
                            </div>
                        )}
                        {album.albumArtists[0]?.id && (
                            <MoreFromArtist
                                albumId={album.id}
                                artist={album.albumArtists[0]}
                                serverId={album._serverId}
                            />
                        )}
                    </div>
                </NativeScrollArea>
            </div>
        </AnimatedPage>
    );
};

const AlbumDetailRouteWithBoundary = () => (
    <PageErrorBoundary>
        <AlbumDetailRoute />
    </PageErrorBoundary>
);

export default AlbumDetailRouteWithBoundary;
