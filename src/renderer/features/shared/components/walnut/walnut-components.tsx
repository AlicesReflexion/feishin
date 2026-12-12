import clsx from 'clsx';
import formatDuration from 'format-duration';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, Link } from 'react-router';

import styles from './walnut.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { AppRoute } from '/@/renderer/router/routes';
import { Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Album, AlbumArtist, LibraryItem, Song } from '/@/shared/types/domain-types';

export const albumPath = (albumId: string) =>
    generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId });

export const artistPath = (albumArtistId: string) =>
    generatePath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, { albumArtistId });

interface WalnutAlbumTileProps {
    album: Album;
    showYear?: boolean;
}

export const WalnutAlbumTile = memo(function WalnutAlbumTile({
    album,
    showYear,
}: WalnutAlbumTileProps) {
    return (
        <Link
            className={styles.tile}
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
            <span className={styles.cover}>
                <ItemImage
                    explicitStatus={album.explicitStatus}
                    id={album.imageId}
                    itemType={LibraryItem.ALBUM}
                    serverId={album._serverId}
                    src={album.imageUrl}
                    thumbHash={album.thumbHash}
                    type="itemCard"
                />
            </span>
            <span className={styles.tileTitle}>{album.name}</span>
            <span className={styles.tileSubtitle}>
                {showYear ? album.releaseYear : album.albumArtistName}
            </span>
        </Link>
    );
});

export const WalnutArtistTile = memo(function WalnutArtistTile({
    artist,
}: {
    artist: AlbumArtist;
}) {
    return (
        <Link
            className={styles.artist}
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [artist], type: LibraryItem.ALBUM_ARTIST },
                    event,
                });
            }}
            state={{ item: artist }}
            to={artistPath(artist.id)}
        >
            <span className={styles.avatar}>
                <ItemImage
                    id={artist.imageId}
                    itemType={LibraryItem.ALBUM_ARTIST}
                    serverId={artist._serverId}
                    src={artist.imageUrl}
                    type="itemCard"
                />
            </span>
            <span className={styles.artistName}>{artist.name}</span>
        </Link>
    );
});

// Same footprint as the real tiles so loading never shifts the layout
export const WalnutTileSkeleton = ({ round }: { round?: boolean }) => (
    <div>
        <Skeleton
            borderRadius={round ? '50%' : '8px'}
            containerClassName={round ? styles.avatar : styles.cover}
        />
        <span className={round ? styles.artistName : styles.tileTitle}>&nbsp;</span>
        {!round && <span className={styles.tileSubtitle}>&nbsp;</span>}
    </div>
);

interface WalnutSongRowProps {
    // Hide the heart of liked songs until hover/focus (the Favorites list is all liked songs)
    hoverHeart?: boolean;
    isCurrent?: boolean;
    // True only for the current row while audio plays, so other rows skip re-renders
    isPlaying?: boolean;
    onPlay: (song: Song) => void;
    // Passed from the list so N rows share one pair of favorite mutations
    onToggleFavorite: (song: Song) => void;
    song: Song;
    variant?: 'album' | 'full';
}

export const WalnutSongRow = memo(function WalnutSongRow({
    hoverHeart,
    isCurrent,
    isPlaying,
    onPlay,
    onToggleFavorite,
    song,
    variant = 'full',
}: WalnutSongRowProps) {
    const { t } = useTranslation();
    const liked = song.userFavorite;

    return (
        <div
            className={clsx(styles.songRow, {
                [styles.albumVariant]: variant === 'album',
                [styles.current]: isCurrent,
                [styles.hoverHeart]: hoverHeart,
            })}
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [song], type: LibraryItem.SONG },
                    event,
                });
            }}
        >
            <button className={styles.playSong} onClick={() => onPlay(song)} type="button">
                {variant === 'album' ? (
                    <span className={styles.trackNumber}>
                        {isPlaying ? <Icon icon="audioLines" size={17} /> : song.trackNumber}
                    </span>
                ) : (
                    <span className={styles.songCover}>
                        <ItemImage
                            id={song.imageId}
                            itemType={LibraryItem.SONG}
                            serverId={song._serverId}
                            src={song.imageUrl}
                            type="table"
                        />
                    </span>
                )}
                <span className={styles.songText}>
                    <span className={styles.songTitle}>
                        {song.name}
                        {variant === 'album' && song.trackSubtitle && (
                            <span className={styles.trackSubtitle}>{song.trackSubtitle}</span>
                        )}
                    </span>
                    {variant === 'full' && (
                        <span className={styles.songArtist}>{song.artistName}</span>
                    )}
                </span>
            </button>
            {variant === 'full' &&
                (song.album ? (
                    <Link className={styles.songAlbum} to={albumPath(song.albumId)}>
                        {song.album}
                    </Link>
                ) : (
                    <span className={styles.songAlbum} />
                ))}
            <time className={styles.duration}>{formatDuration(song.duration)}</time>
            <button
                aria-label={t(liked ? 'action.removeFromFavorites' : 'action.addToFavorites')}
                aria-pressed={liked}
                className={clsx(styles.like, { [styles.liked]: liked })}
                onClick={() => onToggleFavorite(song)}
                type="button"
            >
                <Icon fill={liked ? 'primary' : undefined} icon="favorite" size={17} />
            </button>
        </div>
    );
});
