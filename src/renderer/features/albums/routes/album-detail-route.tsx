import { useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import styles from './album-detail-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { JoinedArtists } from '/@/renderer/features/albums/components/joined-artists';
import { useAlbumDetailQuery } from '/@/renderer/features/albums/hooks/use-album-detail-query';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { WalnutSongRow } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutExternalLinks } from '/@/renderer/features/shared/components/walnut/walnut-external-links';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId, usePlayerSong, usePlayerStatus } from '/@/renderer/store';
import { formatDurationStringShort } from '/@/renderer/utils';
import { Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { LibraryItem, Song } from '/@/shared/types/domain-types';
import { Play, PlayerStatus } from '/@/shared/types/types';

const ARTIST_LINK_PROPS = {
    linkProps: { fw: 400, isMuted: true },
    rootTextProps: { fw: 400, isMuted: true, size: 'md' as const },
};

interface TrackListProps {
    songs: Song[];
}

// Record order; stable sort keeps the server order for untagged tracks
const sortTracks = (songs: Song[]) =>
    [...songs].sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber);

const TrackList = ({ songs: ordered }: TrackListProps) => {
    const { t } = useTranslation();
    const { addToQueueByData, mediaTogglePlayPause } = usePlayer();
    const setFavorite = useSetFavorite();
    const currentSong = usePlayerSong();
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;

    // Only multi-disc albums get disc headers
    const discs = useMemo(() => {
        const byDisc = new Map<number, Song[]>();
        ordered.forEach((song) => {
            byDisc.set(song.discNumber, [...(byDisc.get(song.discNumber) ?? []), song]);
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

const AlbumDetailRoute = () => {
    const { t } = useTranslation();
    const { albumId } = useParams() as { albumId: string };
    const serverId = useCurrentServerId();
    const { addToQueueByData, addToQueueByFetch } = usePlayer();
    const setFavorite = useSetFavorite();

    // Not suspense: the clicked list item is placeholder data so the hero shows immediately
    const detailQuery = useAlbumDetailQuery(albumId, serverId);
    const album = detailQuery.data;
    // Shared by Play and the track list so both queue the same order
    const albumSongs = album?.songs;
    const songs = useMemo(() => albumSongs && sortTracks(albumSongs), [albumSongs]);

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
            <NativeScrollArea noHeader>
                <div className={walnut.page}>
                    <div className={walnut.crumb}>
                        <Link to={AppRoute.LIBRARY_ALBUMS}>
                            <Icon icon="arrowLeftS" size={15} />
                            {t('page.albumList.title')}
                        </Link>
                    </div>
                    <div className={styles.intro}>
                        <div className={styles.cover}>
                            <ItemImage
                                enableDebounce={false}
                                enableViewport={false}
                                explicitStatus={album.explicitStatus}
                                fetchPriority="high"
                                id={album.imageId}
                                itemType={LibraryItem.ALBUM}
                                serverId={album._serverId}
                                src={album.imageUrl}
                                thumbHash={album.thumbHash}
                                type="itemCard"
                            />
                        </div>
                        <div className={styles.profileText}>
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
                                <button
                                    aria-label={t(
                                        favorite
                                            ? 'action.removeFromFavorites'
                                            : 'action.addToFavorites',
                                    )}
                                    aria-pressed={favorite}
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
                                            cmd: { items: [album], type: LibraryItem.ALBUM },
                                            event,
                                        })
                                    }
                                    type="button"
                                >
                                    <Icon icon="ellipsisHorizontal" size={20} />
                                </button>
                            </div>
                            <WalnutExternalLinks
                                albumArtist={album.albumArtistName}
                                albumName={album.name}
                                kind="album"
                                mbzId={album.mbzId}
                                mbzReleaseGroupId={album.mbzReleaseGroupId}
                            />
                        </div>
                    </div>
                    {songs ? (
                        <TrackList songs={songs} />
                    ) : (
                        <div className={styles.songlist}>
                            <Skeleton borderRadius="7px" count={8} height={30} />
                        </div>
                    )}
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const AlbumDetailRouteWithBoundary = () => (
    <PageErrorBoundary>
        <AlbumDetailRoute />
    </PageErrorBoundary>
);

export default AlbumDetailRouteWithBoundary;
