import clsx from 'clsx';
import formatDuration from 'format-duration';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './album-track-row.module.css';

import { TrackUnderline } from '/@/renderer/features/albums/components/track-underline';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { isAllCaps, typeset } from '/@/renderer/utils/typeset';
import { Icon } from '/@/shared/components/icon/icon';
import { LibraryItem, RelatedArtist, Song } from '/@/shared/types/domain-types';

type AlbumArtists = Pick<RelatedArtist, 'id' | 'name'>[];

const getDistinctTrackArtist = (
    song: Song,
    albumArtistName?: string,
    albumArtists?: AlbumArtists,
): null | string => {
    const track = song.artistName?.trim() || '';
    const resolvedAlbumArtists = albumArtists?.length ? albumArtists : song.albumArtists;
    const albumArtistIds = new Set(
        resolvedAlbumArtists?.map((artist) => artist.id).filter(Boolean),
    );
    const albumArtistNames = new Set(
        resolvedAlbumArtists
            ?.map((artist) => artist.name?.trim().toLocaleLowerCase())
            .filter(Boolean),
    );
    const primaryAlbumArtist = (albumArtistName || song.albumArtistName)
        ?.trim()
        .toLocaleLowerCase();
    if (primaryAlbumArtist) albumArtistNames.add(primaryAlbumArtist);

    if (albumArtistIds.size === 0 && albumArtistNames.size === 0) return null;

    const trackLower = track.toLocaleLowerCase();

    // Check structured artists first so guests in song.artists show even if artistName only lists the primary artist
    if (song.artists?.length) {
        const hasOutsideArtist = song.artists.some((artist) => {
            const name = artist.name?.trim().toLocaleLowerCase();
            const idMatch = Boolean(artist.id && albumArtistIds.has(artist.id));
            const nameMatch = Boolean(name && albumArtistNames.has(name));
            return !idMatch && !nameMatch;
        });
        if (hasOutsideArtist) {
            if (track && !albumArtistNames.has(trackLower)) return track;
            return (
                song.artists
                    .map((artist) => artist.name)
                    .filter(Boolean)
                    .join(', ') ||
                track ||
                null
            );
        }
    }

    if (!track || albumArtistNames.has(trackLower)) return null;

    // Multi-artist albums: suppress separator-only differences (e.g. "A & B" vs "A, B") when all structured artists match
    if (
        (resolvedAlbumArtists?.length ?? 0) > 1 &&
        (song.artists?.length ?? 0) > 1 &&
        !/\b(?:feat\.?|ft\.?|featuring)\b/i.test(track)
    ) {
        return null;
    }

    return track;
};

interface AlbumTrackRowProps {
    // Compared with each track's artist to show guests and compilation artists
    albumArtistName?: string;
    albumArtists?: AlbumArtists;
    // Small, behind the title
    detail?: string;
    isCurrent: boolean;
    // True only for the current row while audio plays, so other rows skip re-renders
    isPlaying: boolean;
    // At the end of the row, to the page of what it plays
    linkTitle?: string;
    linkTo?: string;
    // Below the title, in place of the guests. Null for nothing.
    note?: null | string;
    // The one within a piece, in place of the track number. Null for none.
    numeral?: null | string;
    onPlay: (song: Song) => void;
    // Passed from the list so N rows share one pair of favorite mutations
    onToggleFavorite: (song: Song) => void;
    song: Song;
    // If the song has a better one than its own
    title?: string;
    year?: null | string;
}

export const AlbumTrackRow = memo(function AlbumTrackRow({
    albumArtistName,
    albumArtists,
    detail,
    isCurrent,
    isPlaying,
    linkTitle,
    linkTo,
    note,
    numeral,
    onPlay,
    onToggleFavorite,
    song,
    title,
    year,
}: AlbumTrackRowProps) {
    const { t } = useTranslation();
    const liked = song.userFavorite;
    const guest =
        note === undefined ? getDistinctTrackArtist(song, albumArtistName, albumArtists) : note;
    const name = title ?? song.name;

    return (
        <div
            className={styles.row}
            data-current={isCurrent || undefined}
            data-movement={numeral !== undefined || undefined}
            data-whole-title={title !== undefined || undefined}
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [song], type: LibraryItem.SONG },
                    event,
                });
            }}
        >
            <button
                aria-current={isCurrent || undefined}
                className={styles.play}
                onClick={() => onPlay(song)}
                type="button"
            >
                <span className={styles.number}>
                    <span className={styles.numeral}>
                        {numeral === undefined ? song.trackNumber : numeral}
                    </span>
                    <Icon
                        className={styles.glyph}
                        fill="inherit"
                        icon={isPlaying ? 'mediaPause' : 'mediaPlay'}
                        size={16}
                    />
                </span>
                <span className={styles.text}>
                    <span className={styles.line}>
                        <span className={styles.words}>
                            <span className={styles.title}>
                                <span
                                    className={styles.name}
                                    data-caps={isAllCaps(name) || undefined}
                                >
                                    {typeset(name)}
                                    {title === undefined && song.trackSubtitle && (
                                        <span className={styles.subtitle}>
                                            {typeset(song.trackSubtitle)}
                                        </span>
                                    )}
                                </span>
                                {isCurrent && (
                                    <TrackUnderline trackKey={`${song._serverId}:${song.id}`} />
                                )}
                            </span>
                            {detail && <span className={styles.detail}>{detail}</span>}
                        </span>
                        <time className={styles.duration}>{formatDuration(song.duration)}</time>
                    </span>
                    {guest && <span className={styles.guest}>{typeset(guest)}</span>}
                </span>
                {year && <span className={styles.year}>{year}</span>}
            </button>
            <button
                aria-label={t(liked ? 'action.removeFromFavorites' : 'action.addToFavorites')}
                aria-pressed={liked}
                className={clsx(styles.like, { [styles.liked]: liked })}
                onClick={() => onToggleFavorite(song)}
                type="button"
            >
                <Icon fill={liked ? 'primary' : undefined} icon="favorite" size={17} />
            </button>
            {linkTo && (
                <Link aria-label={linkTitle} className={styles.link} title={linkTitle} to={linkTo}>
                    <Icon icon="arrowRightS" size={18} />
                </Link>
            )}
        </div>
    );
});
