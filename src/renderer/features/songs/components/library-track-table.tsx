import clsx from 'clsx';
import formatDuration from 'format-duration';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { List, RowComponentProps } from 'react-window-v2';

import styles from './library-track-table.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import {
    albumPath,
    artistPath,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { usePlayerSong, usePlayerStatus } from '/@/renderer/store';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { LibraryItem, Song, SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { Play, PlayerStatus } from '/@/shared/types/types';

export const trackSorts = {
    album: { label: 'filter.album', sortBy: SongListSort.ALBUM, sortOrder: SortOrder.ASC },
    artist: { label: 'filter.artist', sortBy: SongListSort.ARTIST, sortOrder: SortOrder.ASC },
    recentlyAdded: {
        label: 'filter.recentlyAdded',
        sortBy: SongListSort.RECENTLY_ADDED,
        sortOrder: SortOrder.DESC,
    },
    title: { label: 'filter.title', sortBy: SongListSort.NAME, sortOrder: SortOrder.ASC },
} as const;

export type TrackSort = keyof typeof trackSorts;

interface SortProps {
    onSort: (sort: TrackSort) => void;
    sort: TrackSort;
}

export const useTrackSort = (fallback: TrackSort): SortProps => {
    const [params, setParams] = useSearchParams();
    const value = params.get('trackSort') as null | TrackSort;
    const sort = value && Object.hasOwn(trackSorts, value) ? value : fallback;
    const onSort = (next: TrackSort) => {
        const updated = new URLSearchParams(params);
        updated.set('trackSort', next);
        setParams(updated, { replace: true });
    };
    return { onSort, sort };
};

export const TrackSortMenu = ({ onSort, sort }: SortProps) => {
    const { t } = useTranslation();
    return (
        <DropdownMenu position="bottom-end">
            <DropdownMenu.Target>
                <button
                    aria-label={t('common.sort') + ' ' + t(trackSorts[sort].label)}
                    className={walnut.sort}
                    type="button"
                >
                    {t(trackSorts[sort].label)}
                    <Icon icon="arrowDownS" size={17} />
                </button>
            </DropdownMenu.Target>
            <DropdownMenu.Dropdown>
                {(Object.keys(trackSorts) as TrackSort[]).map((key) => (
                    <DropdownMenu.Item
                        isSelected={key === sort}
                        key={key}
                        onClick={() => onSort(key)}
                    >
                        {t(trackSorts[key].label)}
                    </DropdownMenu.Item>
                ))}
            </DropdownMenu.Dropdown>
        </DropdownMenu>
    );
};

interface TrackProps {
    addLabel: string;
    currentId?: string;
    onFavorite: (song: Song) => void;
    onPlay: (song: Song) => void;
    onQueue: (song: Song) => void;
    playing: boolean;
    queueLabel: string;
    removeLabel: string;
    tracks: Song[];
}

const Track = ({
    addLabel,
    ariaAttributes,
    currentId,
    index,
    onFavorite,
    onPlay,
    onQueue,
    playing,
    queueLabel,
    removeLabel,
    style,
    tracks,
}: RowComponentProps<TrackProps>) => {
    const song = tracks[index];
    const current = song.id === currentId;
    const artist = song.artists[0];
    return (
        <div
            {...ariaAttributes}
            className={clsx(styles.line, styles.row, { [styles.current]: current })}
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [song], type: LibraryItem.SONG },
                    event,
                });
            }}
            style={style}
        >
            <span className={styles.number}>
                {current && playing ? <Icon icon="audioLines" size={17} /> : index + 1}
            </span>
            <button className={styles.play} onClick={() => onPlay(song)} type="button">
                <span className={walnut.songCover}>
                    <ItemImage
                        enableDebounce
                        enableViewport={false}
                        id={song.imageId}
                        itemType={LibraryItem.SONG}
                        serverId={song._serverId}
                        src={song.imageUrl}
                        type="table"
                    />
                </span>
                <span className={walnut.songText}>
                    <span className={walnut.songTitle}>{song.name}</span>
                    <span className={styles.subtitle}>{song.artistName}</span>
                </span>
            </button>
            {artist?.id && song.artists.length === 1 ? (
                <Link className={styles.artist} to={artistPath(artist.id)}>
                    {song.artistName}
                </Link>
            ) : (
                <span className={styles.artist}>{song.artistName}</span>
            )}
            {song.albumId ? (
                <Link className={styles.album} to={albumPath(song.albumId)}>
                    {song.album}
                </Link>
            ) : (
                <span className={styles.album}>{song.album}</span>
            )}
            <span className={styles.year}>{song.releaseYear ?? song.year}</span>
            <button
                aria-label={song.userFavorite ? removeLabel : addLabel}
                aria-pressed={song.userFavorite}
                onClick={() => onFavorite(song)}
                type="button"
            >
                <Icon fill={song.userFavorite ? 'primary' : undefined} icon="favorite" size={17} />
            </button>
            <time>{formatDuration(song.duration)}</time>
            <button aria-label={queueLabel} onClick={() => onQueue(song)} type="button">
                <Icon icon="playlistAdd" size={19} />
            </button>
        </div>
    );
};

export const LibraryTrackTable = ({
    onMore,
    onSort,
    sort,
    tracks,
}: {
    onMore?: () => void;
    onSort?: SortProps['onSort'];
    sort?: TrackSort;
    tracks: Song[];
}) => {
    const { t } = useTranslation();
    const current = usePlayerSong();
    const playing = usePlayerStatus() === PlayerStatus.PLAYING;
    const { addToQueueByData, mediaTogglePlayPause } = usePlayer();
    const setFavorite = useSetFavorite();
    const currentId = current?._serverId === tracks[0]?._serverId ? current?.id : undefined;
    const rowProps = useMemo<TrackProps>(
        () => ({
            addLabel: t('action.addToFavorites'),
            currentId,
            onFavorite: (song) =>
                setFavorite(song._serverId, [song.id], LibraryItem.SONG, !song.userFavorite),
            onPlay: (song) =>
                song.id === currentId ? mediaTogglePlayPause() : addToQueueByData([song], Play.NOW),
            onQueue: (song) => addToQueueByData([song], Play.LAST),
            playing,
            queueLabel: t('page.trackList.addToQueue'),
            removeLabel: t('action.removeFromFavorites'),
            tracks,
        }),
        [currentId, playing, tracks, t, addToQueueByData, mediaTogglePlayPause, setFavorite],
    );
    const onRowsRendered = useCallback(
        ({ stopIndex }: { stopIndex: number }) => {
            if (stopIndex >= tracks.length - 20) onMore?.();
        },
        [tracks.length, onMore],
    );
    const column = (key: TrackSort) =>
        onSort ? (
            <button aria-pressed={sort === key} onClick={() => onSort(key)} type="button">
                {t(trackSorts[key].label)}
                {sort === key && (
                    <Icon
                        icon={trackSorts[key].sortOrder === SortOrder.ASC ? 'arrowUp' : 'arrowDown'}
                        size={14}
                    />
                )}
            </button>
        ) : (
            t(trackSorts[key].label)
        );

    return (
        <>
            <div className={clsx(styles.line, styles.labels)}>
                <span className={styles.number}>#</span>
                <span>{column('title')}</span>
                <span className={styles.artist}>{column('artist')}</span>
                <span className={styles.album}>{column('album')}</span>
                <span className={styles.year}>{t('common.year')}</span>
                <span />
                <Icon icon="duration" size={16} />
            </div>
            <List
                className={styles.list}
                onRowsRendered={onRowsRendered}
                rowComponent={Track}
                rowCount={tracks.length}
                rowHeight={64}
                rowProps={rowProps}
            />
        </>
    );
};
