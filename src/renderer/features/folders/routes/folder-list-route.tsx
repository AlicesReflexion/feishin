import { useQuery } from '@tanstack/react-query';
import { Fragment, memo, ReactNode, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './folder-list-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { folderQueries } from '/@/renderer/features/folders/api/folder-api';
import { useFolderListFilters } from '/@/renderer/features/folders/hooks/use-folder-list-filters';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    albumPath,
    WalnutSongRow,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import {
    useCurrentServer,
    useCurrentServerId,
    usePlayerSong,
    usePlayerStatus,
} from '/@/renderer/store';
import { formatSizeString } from '/@/renderer/utils';
import { downloadAlbumFile } from '/@/renderer/utils/download-url';
import { logger } from '/@/renderer/utils/logger';
import { hasFeature } from '/@/shared/api/utils';
import { Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import {
    Folder,
    LibraryItem,
    ServerType,
    Song,
    SongListSort,
    SortOrder,
} from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';
import { Play, PlayerStatus } from '/@/shared/types/types';

interface FolderItemProps {
    folder: Folder;
    onOpen: (folder: Folder) => void;
}

const FolderItem = memo(function FolderItem({ folder, onOpen }: FolderItemProps) {
    return (
        <button
            className={styles.folderItem}
            onClick={() => onOpen(folder)}
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [folder], type: LibraryItem.FOLDER },
                    event,
                });
            }}
            type="button"
        >
            <span className={styles.folderArt}>
                {(folder.imageId || folder.imageUrl) && (
                    <span className={styles.peek}>
                        <ItemImage
                            id={folder.imageId}
                            itemType={LibraryItem.FOLDER}
                            serverId={folder._serverId}
                            src={folder.imageUrl}
                            type="table"
                        />
                    </span>
                )}
            </span>
            <span className={styles.folderName}>{folder.name}</span>
            <Icon className={styles.chevron} icon="arrowRightS" size={16} />
        </button>
    );
});

const TrackList = ({ songs, variant }: { songs: Song[]; variant: 'album' | 'full' }) => {
    const { addToQueueByData, mediaTogglePlayPause } = usePlayer();
    const setFavorite = useSetFavorite();
    const currentSong = usePlayerSong();
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;

    const isCurrent = (song: Song) =>
        song.id === currentSong?.id && song._serverId === currentSong?._serverId;

    // Refs keep the callbacks stable so memoized rows skip re-rendering
    const songsRef = useRef(songs);
    const isCurrentRef = useRef(isCurrent);
    songsRef.current = songs;
    isCurrentRef.current = isCurrent;

    const play = useCallback(
        (song: Song) => {
            if (isCurrentRef.current(song)) return mediaTogglePlayPause();
            addToQueueByData(songsRef.current, Play.NOW, song.id);
        },
        [addToQueueByData, mediaTogglePlayPause],
    );

    const toggleFavorite = useCallback(
        (song: Song) =>
            setFavorite(song._serverId, [song.id], LibraryItem.SONG, !song.userFavorite),
        [setFavorite],
    );

    return (
        <div className={styles.songlist}>
            {songs.map((song) => (
                <WalnutSongRow
                    isCurrent={isCurrent(song)}
                    isPlaying={isCurrent(song) && isPlaying}
                    key={song.id}
                    onPlay={play}
                    onToggleFavorite={toggleFavorite}
                    song={song}
                    variant={variant}
                />
            ))}
        </div>
    );
};

const AlbumFiles = ({ folderId, serverId }: { folderId: string; serverId: string }) => {
    const { t } = useTranslation();
    const files = useQuery(folderQueries.albumFiles({ query: { id: folderId }, serverId }));

    useEffect(() => {
        if (files.error)
            logger.error('Failed to load album files', { error: files.error, folderId });
    }, [files.error, folderId]);

    if (files.isError) {
        return (
            <div className={walnut.more}>
                <span className={walnut.error}>{t('error.genericError')}</span>
                <button className={walnut.moreButton} onClick={() => files.refetch()} type="button">
                    {t('common.retry')}
                </button>
            </div>
        );
    }

    if (!files.data?.length) return null;

    return (
        <ul className={styles.files}>
            {files.data.map((file) => (
                <li key={file.token}>
                    <button
                        className={styles.file}
                        onClick={() => downloadAlbumFile(serverId, file.token)}
                        type="button"
                    >
                        <Icon icon="download" size={16} />
                        <span className={styles.fileName}>{file.name}</span>
                        <span className={styles.fileSize}>{formatSizeString(file.size)}</span>
                    </button>
                </li>
            ))}
        </ul>
    );
};

const SKELETONS = Array.from({ length: 6 }, (_, i) => (
    <Skeleton containerClassName={styles.skeleton} height={60} key={i} />
));

const FolderListRoute = () => {
    const { t } = useTranslation();
    const server = useCurrentServer();
    const serverId = useCurrentServerId() ?? '';
    const { currentFolderId, folderPath, navigateToFolder, navigateToPathIndex, setFolderPath } =
        useFolderListFilters();

    const folderQuery = useQuery({
        ...folderQueries.folder({
            query: { id: currentFolderId, sortBy: SongListSort.NAME, sortOrder: SortOrder.ASC },
            serverId,
        }),
        staleTime: 1000 * 60,
    });

    // Rows are memoized, so open through a ref rather than the per-render navigateToFolder
    const navigateRef = useRef(navigateToFolder);
    navigateRef.current = navigateToFolder;
    const openFolder = useCallback(
        (folder: Folder) => navigateRef.current(folder.id, folder.name),
        [],
    );

    const folders = folderQuery.data?.children?.folders ?? [];
    const folderSongs = folderQuery.data?.children?.songs ?? [];
    const albumIds = new Set(folderSongs.map((song) => song.albumId));
    const singleAlbumId = albumIds.size === 1 ? folderSongs[0].albumId : undefined;
    // One album plays in record order like Album Detail; mixed folders keep server order
    const songs = singleAlbumId
        ? [...folderSongs].sort(
              (a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber,
          )
        : folderSongs;
    // Subsonic falls back to each track's artist when albumArtist is absent, hiding guests in album mode
    const distinctArtists = new Set(
        songs.map((song) => song.artistName?.trim().toLocaleLowerCase()).filter(Boolean),
    );
    const hasMissingSubsonicAlbumArtist =
        songs[0]?._serverType === ServerType.SUBSONIC &&
        distinctArtists.size > 1 &&
        songs.every(
            (song) =>
                song.artistName?.trim().toLocaleLowerCase() ===
                song.albumArtistName?.trim().toLocaleLowerCase(),
        );
    const trackVariant = singleAlbumId && !hasMissingSubsonicAlbumArtist ? 'album' : 'full';
    const showFiles =
        currentFolderId !== '0' &&
        songs.length > 0 &&
        hasFeature(server, ServerFeature.ALBUM_FILES);

    let content: ReactNode = <div className={styles.folderGrid}>{SKELETONS}</div>;
    if (folderQuery.isError && !folderQuery.data) {
        content = (
            <div className={walnut.more}>
                <span className={walnut.error}>{t('error.genericError')}</span>
                <button
                    className={walnut.moreButton}
                    onClick={() => folderQuery.refetch()}
                    type="button"
                >
                    {t('common.retry')}
                </button>
            </div>
        );
    } else if (folderQuery.data && !folders.length && !songs.length) {
        content = <p className={walnut.empty}>{t('page.folderList.empty')}</p>;
    } else if (folderQuery.data) {
        content = (
            <>
                {folders.length > 0 && (
                    <div className={styles.folderGrid}>
                        {folders.map((folder) => (
                            <FolderItem folder={folder} key={folder.id} onOpen={openFolder} />
                        ))}
                    </div>
                )}
                {songs.length > 0 && <TrackList songs={songs} variant={trackVariant} />}
                {singleAlbumId && (
                    <Link className={styles.openAlbum} to={albumPath(singleAlbumId)}>
                        {t('page.folderList.openAlbum')}
                        <Icon icon="arrowRightS" size={15} />
                    </Link>
                )}
                {showFiles && <AlbumFiles folderId={currentFolderId} serverId={serverId} />}
            </>
        );
    }

    const root = t('page.folderList.root');

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader>
                <div className={walnut.page}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.title}>{t('page.folderList.title')}</h1>
                    </div>
                    <nav aria-label={t('page.folderList.title')} className={styles.crumb}>
                        {folderPath.length ? (
                            <button onClick={() => setFolderPath([])} type="button">
                                {root}
                            </button>
                        ) : (
                            <span className={styles.here}>{root}</span>
                        )}
                        {folderPath.map((item, index) => (
                            <Fragment key={`${index}:${item.id}`}>
                                <Icon icon="arrowRightS" size={15} />
                                {index < folderPath.length - 1 ? (
                                    <button
                                        onClick={() => navigateToPathIndex(index)}
                                        type="button"
                                    >
                                        {item.name}
                                    </button>
                                ) : (
                                    <span aria-current="page" className={styles.here}>
                                        {item.name}
                                    </span>
                                )}
                            </Fragment>
                        ))}
                    </nav>
                    {content}
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const FolderListRouteWithBoundary = () => (
    <PageErrorBoundary>
        <FolderListRoute />
    </PageErrorBoundary>
);

export default FolderListRouteWithBoundary;
