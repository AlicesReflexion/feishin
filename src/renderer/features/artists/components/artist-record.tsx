import { useQuery } from '@tanstack/react-query';
import {
    memo,
    MouseEvent,
    ReactNode,
    RefObject,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './artist-record.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { TrackUnderline } from '/@/renderer/features/albums/components/track-underline';
import { sortTracks } from '/@/renderer/features/albums/utils/sort-tracks';
import { isEp, recordYear } from '/@/renderer/features/artists/utils/discography';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { albumPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import { isAllCaps, typeset } from '/@/renderer/utils/typeset';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Album, LibraryItem, Song, SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

// Start loading track names this far before a record scrolls into view
const TRACKS_MARGIN = '0px 0px 600px';
// Records that a fast scroll or a half-typed search only passes by don't load theirs
const TRACKS_DELAY_MS = 150;

const openAlbumMenu = (album: Album) => (event: MouseEvent) => {
    event.preventDefault();
    ContextMenuController.call({ cmd: { items: [album], type: LibraryItem.ALBUM }, event });
};

interface ArtistRecordProps {
    album: Album;
    // Set only on the record that is playing, so the others skip re-renders
    currentSongId?: string;
    // Load the tracks right away, for the records a page opens on
    eager: boolean;
    scrollRef: RefObject<HTMLElement | null>;
}

export const ArtistRecord = memo(function ArtistRecord({
    album,
    currentSongId,
    eager,
    scrollRef,
}: ArtistRecordProps) {
    const { t } = useTranslation();
    const { addToQueueByData, mediaTogglePlayPause } = usePlayer();
    const ref = useRef<HTMLElement>(null);
    const [near, setNear] = useState(false);
    const load = near || eager;

    useEffect(() => {
        if (load) return;
        let timer: ReturnType<typeof setTimeout>;
        const observer = new IntersectionObserver(
            (entries) => {
                clearTimeout(timer);
                if (!entries.at(-1)!.isIntersecting) return;
                timer = setTimeout(() => {
                    setNear(true);
                }, TRACKS_DELAY_MS);
            },
            // Both, as the element that scrolls sits inside the scroll area
            {
                root: scrollRef.current,
                rootMargin: TRACKS_MARGIN,
                scrollMargin: TRACKS_MARGIN,
            } as IntersectionObserverInit,
        );
        observer.observe(ref.current!);
        return () => {
            clearTimeout(timer);
            observer.disconnect();
        };
    }, [load, scrollRef]);

    const tracksQuery = useQuery({
        ...songsQueries.list({
            query: {
                albumIds: [album.id],
                sortBy: SongListSort.ALBUM,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            },
            serverId: album._serverId,
        }),
        enabled: load,
        // Then offer it, instead of the default of retrying forever
        retry: 2,
        // The page is complete without track names
        throwOnError: false,
    });
    const items = tracksQuery.data?.items;
    const songs = useMemo(() => items && sortTracks(items), [items]);

    const play = (song: Song) => {
        if (song.id === currentSongId) return mediaTogglePlayPause();
        addToQueueByData(songs!, Play.NOW, song.id);
    };

    let tracks: ReactNode = null;
    if (songs?.length) {
        tracks = (
            <ol className={styles.tracks}>
                {songs.map((song) => (
                    <li key={song.id}>
                        <button
                            aria-current={song.id === currentSongId || undefined}
                            data-caps={isAllCaps(song.name) || undefined}
                            onClick={() => play(song)}
                            onContextMenu={(event) => {
                                event.preventDefault();
                                ContextMenuController.call({
                                    cmd: { items: [song], type: LibraryItem.SONG },
                                    event,
                                });
                            }}
                            type="button"
                        >
                            {typeset(song.name)}
                        </button>
                    </li>
                ))}
            </ol>
        );
    } else if (tracksQuery.isPending) {
        // Holds about the space the names will take
        tracks = (
            <div className={styles.placeholder}>
                {Array.from({ length: album.songCount ?? 0 }, (_, i) => (
                    <span key={i} />
                ))}
            </div>
        );
    } else if (album.songCount !== 0) {
        // Subsonic answers with no tracks when it fails
        tracks = (
            <p className={styles.tracks}>
                {album.songCount
                    ? t('entity.trackWithCount', { count: album.songCount })
                    : t('error.genericError')}
                {' · '}
                <button onClick={() => tracksQuery.refetch()} type="button">
                    {t('common.retry')}
                </button>
            </p>
        );
    }

    const year = recordYear(album);

    return (
        <article className={styles.record} data-current={!!currentSongId || undefined} ref={ref}>
            <Link
                aria-hidden
                className={styles.cover}
                onContextMenu={openAlbumMenu(album)}
                state={{ item: album }}
                tabIndex={-1}
                to={albumPath(album.id)}
            >
                <ItemImage
                    animatedImageId={album.animatedImageId}
                    explicitStatus={album.explicitStatus}
                    fetchPriority={eager ? 'high' : 'auto'}
                    id={album.imageId}
                    itemType={LibraryItem.ALBUM}
                    serverId={album._serverId}
                    src={album.imageUrl}
                    thumbHash={album.thumbHash}
                    type="itemCard"
                />
            </Link>
            <div className={styles.notes}>
                <header className={styles.head}>
                    <h3 className={styles.title}>
                        <Link
                            data-caps={isAllCaps(album.name) || undefined}
                            onContextMenu={openAlbumMenu(album)}
                            state={{ item: album }}
                            to={albumPath(album.id)}
                        >
                            {typeset(album.name)}
                        </Link>
                        {/* Keyed like the album page, so both show the same line */}
                        {currentSongId && (
                            <TrackUnderline trackKey={`${album._serverId}:${currentSongId}`} />
                        )}
                    </h3>
                    <span className={styles.year}>
                        {[year, isEp(album) && t('releaseType.primary.ep')]
                            .filter(Boolean)
                            .join(', ')}
                    </span>
                </header>
                {tracks}
            </div>
        </article>
    );
});

export const ArtistRecordSkeleton = () => (
    <div className={styles.record}>
        <Skeleton borderRadius="8px" containerClassName={styles.cover} />
        <Skeleton borderRadius="7px" height={26} width="40%" />
    </div>
);

// Live albums, demos and so on: found by name, without their tracks
export const ArtistRecordLine = memo(function ArtistRecordLine({ album }: { album: Album }) {
    return (
        <Link
            className={styles.line}
            onContextMenu={openAlbumMenu(album)}
            state={{ item: album }}
            to={albumPath(album.id)}
        >
            <span className={styles.lineCover}>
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
            <span className={styles.lineTitle}>{typeset(album.name)}</span>
            <span className={styles.year}>{recordYear(album)}</span>
        </Link>
    );
});
